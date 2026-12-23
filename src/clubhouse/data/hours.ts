import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { loadCalendar, zoned } from './calendar';
import { loadAttendanceCounts } from './attendance-counts';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { addDays } from '../screens/calendar/model';
import { classYearLabel, fullName } from './season';
import { hoursWeek, type ChHoursAdjustment, type ChHoursEventIn, type ChHoursMark, type ChHoursPerson } from '../screens/calendar/hours/model';
import { seasonDecides, suggestSeasons, type ChHoursSettings } from '../screens/calendar/hours/rules';
import { loadHoursSettings, type ChHoursSettingsFrom } from './hours-settings';
import { adjustmentFromRow, hoursTables, isHoursStoreMissing, type HoursAdjustmentRow } from '@/lib/golf/practice-hours';

/**
 * Launch readiness F-03: the Calendar's Practice hours page. The week is drafted from what the calendar loads
 * (`loadCalendar`, so the log and the calendar can never disagree about an event), the attendance marks on those events,
 * and, once the held migration 20261115232000 is applied, the team's limits and the coach's adjustments. Without it the
 * week is drafted on the defaults: the division on Settings, Team, else Division I, in season.
 *
 * A player gets their own row only: the calendar already leaves out a meeting they are not on and every teammate's reply,
 * and the marks read returns their own rows.
 */

type MarkRow = { event_id: string; player_id: string; attendance_status: string | null; checked_in: boolean | null; checked_in_at: string | null };
type ReadResult<T> = { data: T[] | null; error: { message: string; code?: string | null } | null };

/**
 * Every row of a per-event read: the ids in chunks (the URL), each chunk paged (PostgREST's 1,000-row cap). It used to read
 * the first 200 events once, unpaged, so a long week or a full roster dropped marks with no error (calendar audit F15). A
 * failed chunk fails the whole read, so a half-read week never shows as "no marks".
 */
async function readByEvents<T>(ids: string[], run: (chunk: string[], from: number, to: number) => PromiseLike<ReadResult<T>>): Promise<ReadResult<T>> {
  const parts = await Promise.all(chunkIds(ids).map((chunk) => fetchAllRowsResult<T>((from, to) => run(chunk, from, to))));
  const failed = parts.find((p) => p.error);
  if (failed) return { data: null, error: failed.error };
  return { data: parts.flatMap((p) => p.data ?? []), error: null };
}

export interface ChHoursData {
  role: 'coach' | 'player';
  teamId: string;
  teamName: string | null;
  timezone: string;
  today: string;
  /** The team's clock now, as a decimal hour, to tell hours done from hours planned (CAL-C54). */
  nowHour: number;
  /** The team's week shown, seven dates from the day it starts. */
  days: string[];
  settings: ChHoursSettings;
  /** The hours an untimed practice or meeting counts; null counts none. */
  untimedHours: number | null;
  /** Where the limits came from: the team's saved settings, the division on Settings, Team, or the default (Division I). */
  settingsFrom: ChHoursSettingsFrom;
  /** The hours tables aren't there yet (held migration): limits and changes can't be saved, and the page says so. */
  storeMissing: boolean;
  /**
   * The team's saved limits didn't load (not a missing table): the week is read against the defaults, and limits can't be
   * saved, so a save never overwrites the stored seasons and custom limits with the defaults (CH-6285).
   */
  settingsError: boolean;
  /** Season dates to offer a coach whose team has none, from its tournaments (CAL-C53); null when there is nothing to offer. */
  seasonIdea: ReturnType<typeof suggestSeasons>;
  events: ChHoursEventIn[];
  /** The active roster, plus anyone off it now who attendance has at one of the week's events (CAL-C22). */
  people: ChHoursPerson[];
  marks: Record<string, Record<string, ChHoursMark>>;
  adjustments: Record<string, ChHoursAdjustment>;
  eventsError: boolean;
  membersError: boolean;
  /** Attendance marks or adjustments didn't load: the week is drafted from invitations alone, and the page says so. */
  partial: boolean;
}

/** The attendance mark as attendance.ts records it (`attendance_status`, else the legacy check-in columns). */
function markOf(row: { attendance_status: string | null; checked_in: boolean | null; checked_in_at: string | null }): ChHoursMark | null {
  if (row.attendance_status === 'present' || row.attendance_status === 'late' || row.attendance_status === 'no_show') return row.attendance_status;
  if (row.checked_in === true) return 'present';
  if (row.checked_in_at !== null) return 'no_show';
  return null;
}

export { loadHoursSettings, type ChHoursSettingsRead } from './hours-settings';

type FormerRow = { id: string; first_name: string | null; last_name: string | null; graduation_year: number | null; is_test: boolean | null };

/**
 * The people a week's attendance has who aren't on the active roster now (CAL-C22): without them a past week drops their
 * hours the day they leave. The roster keeps no leave date, so a mark is the only proof they were there. Someone whose
 * name this coach can't read any more is still a row, "Former player", so the week's hours are never quietly short.
 */
async function loadFormer(sb: Awaited<ReturnType<typeof createClient>>, teamId: string, ids: string[], timezone: string): Promise<{ people: ChHoursPerson[]; error: { message: string } | null }> {
  if (!ids.length) return { people: [], error: null };
  const [players, members] = await Promise.all([
    sb.from('golf_players').select('id, first_name, last_name, graduation_year, is_test').in('id', ids),
    sb.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('status', 'inactive').in('player_id', ids),
  ]);
  const error = players.error ?? members.error;
  if (error) return { people: [], error };
  const byId = new Map(((players.data ?? []) as FormerRow[]).map((p) => [p.id, p]));
  const inactive = new Set((members.data ?? []).map((m) => m.player_id));
  const people = ids
    .filter((id) => !byId.get(id)?.is_test)
    .map((id): ChHoursPerson => {
      const p = byId.get(id);
      return { id, name: p ? fullName(p) : 'Former player', year: p ? classYearLabel(p.graduation_year, undefined, timezone) : null, former: inactive.has(id) ? 'inactive' : 'left' };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { people, error: null };
}

/**
 * The tournaments of the season a week falls in (1 August to 31 July), as season dates to offer. Only a suggestion, so a
 * failed read offers none and the coach writes their own.
 */
async function loadSeasonIdea(sb: Awaited<ReturnType<typeof createClient>>, teamId: string, day: string, timezone: string, weekStartsOn: number): Promise<ReturnType<typeof suggestSeasons>> {
  const year = Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) >= 8 ? 0 : 1);
  const res = await fetchAllRowsResult<{ start_time: string; end_time: string | null; all_day: boolean | null }>((from, to) =>
    sb
      .from('golf_events')
      .select('start_time, end_time, all_day')
      .eq('team_id', teamId)
      .eq('event_type', 'tournament')
      .neq('status', 'cancelled')
      .gte('start_time', `${year}-08-01`)
      .lt('start_time', `${year + 1}-08-01`)
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (res.error) {
    chLogServer('hours', 'season', res.error, 'calendar');
    return null;
  }
  const dayOf = (iso: string, allDay: boolean | null) => (allDay ? iso.slice(0, 10) : zoned(iso, timezone).date);
  return suggestSeasons(
    (res.data ?? []).map((e) => ({ from: dayOf(e.start_time, e.all_day), to: dayOf(e.end_time ?? e.start_time, e.all_day) })),
    weekStartsOn,
  );
}

export async function loadHours(input: {
  role: 'coach' | 'player';
  teamId: string;
  viewerPlayerId: string | null;
  coachId?: string | null;
  date?: string;
}): Promise<ChHoursData> {
  const sb = await createClient();
  const db = hoursTables(sb);

  const [cal, read] = await Promise.all([
    loadCalendar({
      role: input.role,
      teamId: input.teamId,
      viewerPlayerId: input.viewerPlayerId,
      coachId: input.coachId ?? null,
      view: 'week',
      date: input.date,
    }),
    loadHoursSettings(sb, input.teamId),
  ]);
  const { settings, untimedHours, settingsFrom, settingsError } = read;
  let storeMissing = read.storeMissing;

  const days = hoursWeek(cal.anchor, settings.weekStartsOn);
  // The day after the week too: a practice round there the day before a tournament that starts on it counts its figure.
  const window = new Set([...days, addDays(days[6]!, 1)]);
  const shown = cal.events.filter((e) => window.has(e.date) && e.type !== 'class' && e.type !== 'busy');
  const ids = [...new Set(shown.map((e) => e.id))];

  const [marksRes, counts, adjRes, seasonIdea] = await Promise.all([
    ids.length
      ? readByEvents<MarkRow>(ids, (chunk, from, to) =>
          sb.from('golf_event_attendance').select('event_id, player_id, attendance_status, checked_in, checked_in_at').in('event_id', chunk).order('id', { ascending: true }).range(from, to),
        )
      : Promise.resolve({ data: [] as MarkRow[], error: null }),
    ids.length ? loadAttendanceCounts(sb, ids) : Promise.resolve(null),
    ids.length && !storeMissing
      ? readByEvents<HoursAdjustmentRow>(ids, (chunk, from, to) =>
          db.from('golf_hours_adjustments').select('event_id, counted, hours, note').eq('team_id', input.teamId).in('event_id', chunk).order('event_id', { ascending: true }).range(from, to),
        )
      : Promise.resolve({ data: [] as HoursAdjustmentRow[], error: null }),
    input.role === 'coach' && !storeMissing && !settingsError && seasonDecides(settings) ? loadSeasonIdea(sb, input.teamId, days[0]!, cal.timezone, settings.weekStartsOn) : null,
  ]);

  let partial = false;
  const marks: Record<string, Record<string, ChHoursMark>> = {};
  if (marksRes.error) {
    chLogServer('hours', 'marks', marksRes.error, 'calendar');
    partial = true;
  } else {
    for (const r of marksRes.data ?? []) {
      const m = markOf(r);
      if (!m) continue;
      if (input.role === 'player' && r.player_id !== input.viewerPlayerId) continue;
      (marks[r.event_id] ??= {})[r.player_id] = m;
    }
  }
  // Marked there and off the roster now: a coach's page only, and never on a guess when the roster itself didn't load.
  const listed = new Set(cal.people.map((p) => p.id));
  const weekIds = new Set(shown.filter((e) => days.includes(e.date)).map((e) => e.id));
  const gone =
    input.role === 'coach' && !cal.membersError
      ? [...new Set(Object.entries(marks).flatMap(([eventId, by]) => (weekIds.has(eventId) ? Object.keys(by).filter((id) => by[id] !== 'no_show' && !listed.has(id)) : [])))]
      : [];
  const former = await loadFormer(sb, input.teamId, gone, cal.timezone);
  if (former.error) {
    chLogServer('hours', 'former', former.error, 'calendar');
    partial = true;
  }
  if (counts?.kind === 'error') chLogServer('hours', 'counts', counts.error, 'calendar');

  const adjustments: Record<string, ChHoursAdjustment> = {};
  if (adjRes.error) {
    if (isHoursStoreMissing(adjRes.error.code)) storeMissing = true;
    else {
      chLogServer('hours', 'adjustments', adjRes.error, 'calendar');
      partial = true;
    }
  } else {
    for (const r of (adjRes.data ?? []) as HoursAdjustmentRow[]) adjustments[r.event_id] = adjustmentFromRow(r);
  }

  // Did the coach invite players by name? The count function says so for anyone (a player's read holds only their own
  // row); without it, a coach's list is the attendance rows the calendar read, and a player's is whether they are on it.
  const invitedList = (e: (typeof shown)[number]): boolean => {
    if (counts?.kind === 'ok') return (counts.byEvent.get(e.id)?.coachInvited ?? 0) > 0;
    return e.people.length > 0;
  };
  const events: ChHoursEventIn[] = shown.map((e) => ({
    id: e.id,
    type: e.type,
    title: e.title,
    date: e.date,
    start: e.start,
    // No stored end: the calendar draws an hour, and that hour is no one's practice time.
    end: e.noEnd ? null : e.end,
    allDay: e.allDay,
    location: e.location,
    people: e.people,
    rsvp: e.rsvp,
    cancelled: e.cancelled,
    span: e.span,
    invitedList: invitedList(e),
  }));

  return {
    role: input.role,
    teamId: input.teamId,
    teamName: cal.teamName,
    timezone: cal.timezone,
    today: cal.today,
    nowHour: cal.nowHour,
    days,
    settings,
    untimedHours,
    settingsFrom,
    storeMissing,
    settingsError,
    seasonIdea,
    events,
    people: [...cal.people, ...former.people],
    marks,
    adjustments,
    eventsError: cal.eventsError,
    membersError: !!cal.membersError,
    partial,
  };
}
