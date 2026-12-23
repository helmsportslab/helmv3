/**
 * Reading a team's term dates and breaks, and putting its classes back in step with them. Which days a class meets is
 * `class-calendar.ts`; this is the part that talks to the database.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { heldTable } from '@/lib/supabase/held-table';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { CLASS_EVENT_TYPE, classIdFromDescription } from '@/lib/calendar/class-events';
import { DEFAULT_TIMEZONE } from '@/lib/calendar/timezone';
import { buildDateTimeString, classWindow, meetingDates, NO_TEAM_DATES, normalizeTimeOfDay, offsetMinutesFor, weekdayOf, type TeamClassDates } from './class-calendar';

type Client = SupabaseClient<Database>;

/** The tables are not there yet (their migration is held): the team has no dates, which is not a failed read. */
const NOT_APPLIED = new Set(['42P01', 'PGRST205']);

/** The team's saved terms and breaks. `error` means they could not be read, which is not "there are none": the caller must not write from it. */
export async function readTeamClassDates(client: Client, teamIds: readonly string[]): Promise<{ dates: TeamClassDates; error: string | null }> {
  if (teamIds.length === 0) return { dates: NO_TEAM_DATES, error: null };
  const [terms, breaks] = await Promise.all([
    heldTable(client, 'golf_team_terms').select('label, classes_start, classes_end, time_zone').in('team_id', [...teamIds]).order('classes_start', { ascending: false }),
    heldTable(client, 'golf_class_exceptions').select('starts_on, ends_on').in('team_id', [...teamIds]).is('player_id', null).eq('kind', 'off'),
  ]);
  const failed = [terms.error, breaks.error].find((e) => e && !NOT_APPLIED.has(String(e.code)));
  if (failed) return { dates: NO_TEAM_DATES, error: failed.message ?? 'read failed' };
  const termRows = (terms.error ? [] : (terms.data ?? [])) as unknown as Array<{ label: string; classes_start: string; classes_end: string; time_zone: string | null }>;
  const breakRows = (breaks.error ? [] : (breaks.data ?? [])) as unknown as Array<{ starts_on: string; ends_on: string }>;
  return {
    dates: {
      terms: termRows.map((t) => ({ label: t.label, start: t.classes_start, end: t.classes_end, timeZone: t.time_zone ?? null })),
      breaks: breakRows.map((b) => ({ startsOn: b.starts_on, endsOn: b.ends_on })),
    },
    error: null,
  };
}

const instant = (date: string, time: string, timeZone: string) => buildDateTimeString(date, time, offsetMinutesFor(date, time, timeZone) ?? 0);
const dayIn = (timestamp: string | Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp));

type EventRow = Database['public']['Tables']['golf_events']['Row'];
type ClassEvent = Pick<EventRow, 'id' | 'title' | 'start_time' | 'end_time' | 'location' | 'description'>;
type ClassRow = Pick<Database['public']['Tables']['golf_player_classes']['Row'], 'id' | 'semester' | 'days' | 'start_time' | 'end_time'>;

const BATCH = 100;
function* batches<T>(list: readonly T[]) {
  for (let i = 0; i < list.length; i += BATCH) yield list.slice(i, i + BATCH);
}

/**
 * Put a team's classes back in step with its term and breaks, from today on. Run after a coach saves either.
 *
 * Meetings before today are the record and are never touched. Only a class that already has meetings on this team's calendar is
 * rebuilt, and a day put back copies that class's own title, place and description, so nothing a player typed changes. A meeting
 * whose time still holds is left alone. `admin` is the service role: players' class rows are written by it alone, so the caller must
 * have proven that a coach of this team made the change. Adds first and takes off last, as the class sync does. `dryRun` counts
 * the changes and writes nothing.
 */
export async function rebuildTeamClassMeetings(admin: Client, teamId: string, { now = new Date(), dryRun = false }: { now?: Date; dryRun?: boolean } = {}): Promise<{ added: number; moved: number; removed: number }> {
  const { dates, error } = await readTeamClassDates(admin, [teamId]);
  if (error) throw new Error(`team dates: ${error}`);
  const { data: settings } = await admin.from('golf_team_settings').select('timezone').eq('team_id', teamId).maybeSingle();
  const zone = dates.terms.find((t) => t.timeZone)?.timeZone ?? settings?.timezone ?? DEFAULT_TIMEZONE;
  const today = dayIn(now, zone);

  // Far enough back to find every class of the term, whose coming meetings may all be inside a break.
  const since = new Date(now.getTime() - 200 * 86_400_000).toISOString();
  const { data: eventRows, error: eventsError } = await fetchAllRowsResult(
    (from, to) => admin.from('golf_events').select('id, title, start_time, end_time, location, description').eq('team_id', teamId).eq('event_type', CLASS_EVENT_TYPE).gte('start_time', since).order('id', { ascending: true }).range(from, to),
    undefined,
    { table: 'golf_events', action: 'rebuildTeamClassMeetings', feature: 'academics_classes', sport: 'golf' },
  );
  if (eventsError) throw new Error(`class meetings: ${eventsError.message}`);
  const byClass = new Map<string, ClassEvent[]>();
  for (const e of (eventRows ?? []) as ClassEvent[]) {
    const id = classIdFromDescription(e.description);
    if (id) byClass.set(id, [...(byClass.get(id) ?? []), e]);
  }

  const classes: ClassRow[] = [];
  for (const ids of batches([...byClass.keys()])) {
    const { data, error: classesError } = await admin.from('golf_player_classes').select('id, semester, days, start_time, end_time').in('id', ids);
    if (classesError) throw new Error(`classes: ${classesError.message}`);
    classes.push(...(data ?? []));
  }

  const add: Database['public']['Tables']['golf_events']['Insert'][] = [];
  const move: Array<Pick<ClassEvent, 'id' | 'start_time' | 'end_time'>> = [];
  const remove: string[] = [];
  for (const c of classes) {
    const window = classWindow(c.semester, dates);
    const from = normalizeTimeOfDay(c.start_time);
    const until = normalizeTimeOfDay(c.end_time);
    // A class with no readable term or time is left as it is: there is nothing to rebuild it from.
    if (!window || !from || !until || !c.days?.length) continue;
    const meetings = meetingDates(new Set(c.days.map(weekdayOf)), window, dates.breaks);
    if (!meetings) continue;
    const events = byClass.get(c.id)!;
    const like = events.reduce((a, b) => (b.start_time > a.start_time ? b : a));
    const wanted = new Set(meetings.filter((d) => d >= today));
    for (const e of events) {
      const day = dayIn(e.start_time, zone);
      if (day < today) continue;
      if (!wanted.delete(day)) {
        remove.push(e.id);
        continue;
      }
      const start = instant(day, from, zone);
      const end = instant(day, until, zone);
      if (Date.parse(start) !== Date.parse(e.start_time) || Date.parse(end) !== Date.parse(e.end_time ?? '')) move.push({ id: e.id, start_time: start, end_time: end });
    }
    for (const day of wanted) {
      add.push({ team_id: teamId, title: like.title, event_type: CLASS_EVENT_TYPE, start_time: instant(day, from, zone), end_time: instant(day, until, zone), all_day: false, location: like.location, description: like.description, status: 'confirmed' });
    }
  }

  const counts = { added: add.length, moved: move.length, removed: remove.length };
  if (dryRun) return counts;
  for (const rows of batches(add)) {
    const { error: addError } = await admin.from('golf_events').insert(rows);
    if (addError) throw new Error(`add: ${addError.message}`);
  }
  for (const rows of batches(move)) {
    const results = await Promise.all(rows.map(({ id, start_time, end_time }) => admin.from('golf_events').update({ start_time, end_time }).eq('id', id).eq('team_id', teamId)));
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(`move: ${failed.error.message}`);
  }
  for (const ids of batches(remove)) {
    const { error: removeError } = await admin.from('golf_events').delete().eq('team_id', teamId).in('id', ids);
    if (removeError) throw new Error(`remove: ${removeError.message}`);
  }
  return counts;
}
