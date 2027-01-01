import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { CLASS_EVENT_TYPE, classIdFromDescription } from '@/lib/calendar/class-events';
import { heldTable } from '@/lib/supabase/held-table';
import { chLogServer } from '../lib/track-server';
import { loadInvitedCounts, loadOwnRows } from './attendance-counts';
import { playerSeesMeeting } from '../screens/calendar/model';
import { homeClock } from './home';
import { loadTeamBreaks } from './class-day';
import { readTeamTerms } from './class-day-read';
import { AWAY_TYPES, tripsFrom, type ChAhead } from './classes-week';
import { tripsInWindowFilter } from './calendar-trips';
import { HOME_TRIP_COLUMNS, type ChHomeTripRow } from './home-trips';
import { addDays, classesOffCalendar, inOwnTerm, termNamer, termOn, toChClasses, toTeamEvent, weekDates, zonedParts, type ChClassesPage, type ChClassRow, type ChEventRow, type ChTeamEvent, type ChTerm } from './classes-shape';
import { isoDay } from '../lib/dates';

export type * from './classes-shape';

/**
 * Classes (Clubhouse P012; design/handoff/Player - Classes.html, classes.jsx
 * `ClassesPage`). One server read for the player's own classes, and one for
 * the team's events this week, so a class that meets over practice or a trip
 * can say so.
 *
 * `classes.error`: the classes didn't load, and the page says so; it is never
 * shown as "no classes". `week.error`: the events didn't load, and only the
 * overlap parts say so; a class is never called clear of practice on a failed
 * read.
 */

const CLASS_COLUMNS = 'id, class_name, instructor, days, start_time, end_time, building, room, credits, color, notes, semester, created_at';
const EVENT_COLUMNS = 'id, title, event_type, start_time, end_time, all_day, status, location, description';

const log = (what: string, err: unknown) => chLogServer('classes', what, err, 'calendar');

/**
 * The meetings this player doesn't see, as their Calendar decides it (data/calendar.ts, playerSeesMeeting): Decision B
 * (owner, wave 7), a meeting is theirs only when they are on its invite list (their own attendance row, read before and
 * after migration 20261017102000), so no class is said to meet over a teammate's 1:1 and its title is never on this
 * page. When their own rows didn't load, D2-8 decides (a meeting nobody is invited to is the coach's own); when that
 * failed too, every meeting is left out (fail closed). Each failed read is logged.
 */
async function hiddenMeetings(supabase: Awaited<ReturnType<typeof createClient>>, rows: ChEventRow[], playerId: string): Promise<Set<string>> {
  const ids = rows.filter((r) => r.event_type === 'meeting').map((r) => r.id);
  if (!ids.length) return new Set();
  const own = await loadOwnRows(supabase, ids, playerId, (err) => log('ownInvites', err));
  const invited = own ? null : await loadInvitedCounts(supabase, ids, (err) => log('meetingInvites', err));
  return new Set(ids.filter((id) => !playerSeesMeeting(own ? own.has(id) : null, invited?.get(id) ?? null)));
}

/** A read that comes back this full may have been cut short, so a class missing from it proves nothing. */
const MEETINGS_READ = 1000;

/**
 * The classes with a meeting on the calendar this term, by the tag each meeting carries: a player's own, which is all the
 * read policy lets them see. Null when it can't be told. This is how a sync that failed on an earlier visit is found
 * again: nothing else records it.
 */
async function classesOnCalendar(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string, term: ChTerm): Promise<Set<string> | null> {
  const { data, error } = await supabase
    .from('golf_events')
    .select('description')
    .eq('team_id', teamId)
    .eq('event_type', CLASS_EVENT_TYPE)
    .gte('start_time', `${term.start}T00:00:00Z`)
    .lt('start_time', `${addDays(term.end, 2)}T00:00:00Z`)
    .limit(MEETINGS_READ);
  if (error) {
    log('classMeetings', error);
    return null;
  }
  const rows = data ?? [];
  if (rows.length >= MEETINGS_READ) return null;
  return new Set(rows.map((r) => classIdFromDescription(r.description)).filter((id): id is string => id != null));
}

/** Finals come after the last day of classes, and a trip can run into them. */
const EXAM_DAYS = 21;
/** How far past this week the events are read: next up, open time and a weekend's look at next week all need practice as well as trips. */
const AHEAD_DAYS = 14;

/**
 * The team's trips from this week's Monday to the end of exams: its events of the away types, and the trips Team Hub holds. A trip linked to an
 * event outside that list (another type, or other dates) has that event read by its id, so a trip is only left out when its event is
 * cancelled or not the player's to see. A failed read of any says so, since a list with one missing would read as the whole term.
 */
async function loadAhead(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string, term: ChTerm, since: string, tz: string): Promise<ChAhead> {
  const fromIso = `${addDays(since, -1)}T00:00:00Z`;
  const last = addDays(term.end, EXAM_DAYS);
  const [events, trips] = await Promise.all([
    supabase
      .from('golf_events')
      .select(EVENT_COLUMNS)
      .eq('team_id', teamId)
      .in('event_type', AWAY_TYPES)
      .or(`end_time.gte.${fromIso},start_time.gte.${fromIso}`)
      .lt('start_time', `${addDays(last, 2)}T00:00:00Z`)
      .order('start_time', { ascending: true })
      .limit(200),
    supabase.from('golf_travel_itineraries').select(HOME_TRIP_COLUMNS).eq('team_id', teamId).eq('is_test', false).lte('departure_date', last).or(tripsInWindowFilter(since)).order('departure_date', { ascending: true }).limit(100),
  ]);
  if (events.error) log('ahead', events.error);
  if (trips.error) log('trips', trips.error);
  if (events.error || trips.error) return { trips: [], error: true };
  const rows = (events.data ?? []) as ChEventRow[];
  const list = (trips.data ?? []) as ChHomeTripRow[];
  const have = new Set(rows.map((r) => r.id));
  const missing = [...new Set(list.map((t) => t.event_id).filter((id): id is string => id != null && !have.has(id)))];
  if (missing.length) {
    const linked = await supabase.from('golf_events').select(EVENT_COLUMNS).eq('team_id', teamId).in('id', missing);
    if (linked.error) {
      log('tripEvents', linked.error);
      return { trips: [], error: true };
    }
    rows.push(...((linked.data ?? []) as ChEventRow[]));
  }
  const shaped = rows.map((r) => toTeamEvent(r, tz)).filter((e): e is ChTeamEvent => e != null);
  return { trips: tripsFrom(shaped, list, since), error: false };
}

export async function loadClasses(input: { playerId: string; teamId: string }): Promise<ChClassesPage> {
  const supabase = await createClient();
  const now = new Date();
  const clock = await homeClock(supabase, input.teamId, now);
  const todayIso = isoDay(now, clock.tz);
  const dates = weekDates(todayIso);
  // A trip that left a few days before Monday still touches the week; rows are placed by their zoned date below.
  const fromIso = `${addDays(dates[0]!, -3)}T00:00:00Z`;
  const through = addDays(dates[6]!, AHEAD_DAYS);
  const toIso = `${addDays(through, 2)}T00:00:00Z`;

  // P-10: the rows carry `status_enabled`. If the column is not there yet (the migration is held) the read
  // is repeated without it, so the page never loses its classes to a column that has not arrived.
  const readClasses = async (columns: string) => heldTable(supabase, 'golf_player_classes').select(columns).eq('player_id', input.playerId).order('created_at', { ascending: true }).order('id', { ascending: true }).limit(500);
  const readClassesAware = async () => {
    const first = await readClasses(`${CLASS_COLUMNS}, status_enabled`);
    return first.error?.code === '42703' ? readClasses(CLASS_COLUMNS) : first;
  };
  const [classesRes, eventsRes, savedTerms, breaks] = await Promise.all([
    readClassesAware(),
    supabase
      .from('golf_events')
      .select(EVENT_COLUMNS)
      .eq('team_id', input.teamId)
      .neq('event_type', 'class')
      .gte('start_time', fromIso)
      .lt('start_time', toIso)
      .order('start_time', { ascending: true })
      .limit(500),
    readTeamTerms(supabase, input.teamId),
    // From this week's Monday: a break that ended earlier in the week still explains its days.
    loadTeamBreaks(supabase, input.teamId, dates[0]!),
  ]);
  if (classesRes.error) log('classes', classesRes.error);
  if (eventsRes.error) log('events', eventsRes.error);
  if (savedTerms.kind === 'error') log('teamTerms', savedTerms.error);

  const rows = eventsRes.error ? [] : ((eventsRes.data ?? []) as ChEventRow[]);
  const hidden = await hiddenMeetings(supabase, rows, input.playerId);
  const events = rows.filter((r) => !hidden.has(r.id)).map((r) => toTeamEvent(r, clock.tz)).filter((e): e is ChTeamEvent => e != null);

  const read = classesRes.error ? [] : toChClasses((classesRes.data ?? []) as ChClassRow[]);
  const teamTerms = (savedTerms.kind === 'ok' ? savedTerms.value : []).map((t) => ({ label: t.label, start: t.classesStart, end: t.classesEnd, timeZone: t.timeZone }));
  const term = termOn(todayIso, read.map((c) => c.semester), teamTerms, breaks ?? []);
  if (!term) throw new Error('Clubhouse: no academic term for ' + todayIso);
  // Two names for the coach's one term are one term on the page.
  const name = termNamer(term, teamTerms);
  const list = read.map((c) => inOwnTerm(c, name));

  // Not asked when no class could be missing.
  const could = classesOffCalendar(list, new Set(), term, todayIso).length > 0;
  const [placed, ahead] = await Promise.all([could ? classesOnCalendar(supabase, input.teamId, term) : new Set<string>(), loadAhead(supabase, input.teamId, term, dates[0]!, clock.tz)]);

  return {
    clock: { tz: clock.tz, day: todayIso, minute: zonedParts(now.toISOString(), clock.tz).minutes },
    todayIso,
    term,
    teamTerms,
    datesError: savedTerms.kind === 'error' || breaks == null,
    classes: { list, error: !!classesRes.error },
    ...(placed && { offCalendar: classesOffCalendar(list, placed, term, todayIso) }),
    week: { dates, events, error: !!eventsRes.error, through },
    ahead,
  };
}
