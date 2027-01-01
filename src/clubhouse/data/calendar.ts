import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { eventDaySpan, getValidTimezone } from '@/lib/calendar/timezone';
import { classIdFromDescription, isClassEvent, stripClassTag } from '@/lib/calendar/class-events';
import { describeRecurrenceRule, parseRecurrenceRule } from '@/lib/golf/recurrence';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { planWindow, readPlanWindows } from '@/lib/golf/practice-plan-time';
import { spanDaysInWindow, type ChCalPlan } from '../screens/calendar/model';
import type { ChClassTerms } from '../screens/calendar/free-check';
import { chLogServer } from '../lib/track-server';
import type { MarkEntries } from '../lib/marks-cookie';
import { whenPhrase } from '@/lib/calendar/change-mark';
import { buildChangeMarks, type ChMovedAway } from '../screens/calendar/change-view';
import { classYearLabel, fullName } from './season';
import { parseAvailability } from './availability';
import { loadAttendanceCounts } from './attendance-counts';
import { windowBeside } from './practice-home-time';
import { loadRoundRefs } from './calendar-rounds';
import { calendarTripRows, tripFits, tripsInWindowFilter, type ChTripEvent } from './calendar-trips';
import { PROSPECT_STEP_COLUMNS, prospectStepRows } from './calendar-prospects';
import { HOME_TRIP_COLUMNS, type ChHomeTripRow } from './home-trips';
import {
  addDays,
  expandBusyDates,
  hhmmToHour,
  monthCells,
  playerSeesMeeting,
  type ChCalEvent,
  type ChCalPerson,
  type ChCalType,
  type ChCalView,
  type ChRsvp,
  homeView,
} from '../screens/calendar/model';

export interface ChCalendarData {
  role: 'coach' | 'player';
  teamId: string;
  viewerPlayerId: string | null;
  teamName: string | null;
  timezone: string;
  /** Short zone name for copy, for example "Eastern time". */
  zoneLabel: string;
  today: string;
  nowHour: number;
  /** The moment the server read this, for what closes at a time of its own (a reply deadline) before the browser's clock runs (CAL-C57). */
  nowMs?: number;
  view: ChCalView;
  anchor: string;
  range: { from: string; to: string };
  events: ChCalEvent[];
  people: ChCalPerson[];
  eventsError: boolean;
  /** A coach's team has never scheduled anything (CH-6309); false for a player or when the count didn't load. */
  firstRun: boolean;
  rsvpError: boolean;
  classesError: boolean;
  /** Coach only: the terms each player has classes saved for. A player with none is not "free", they are unknown (CAL-C08). */
  classTerms?: ChClassTerms;
  settingsError: boolean;
  /** The roster didn't load: `people` is unknown, not an empty team (C-21). */
  membersError?: boolean;
  /** Coach only: their own blocked time failed to load (shown as a notice, never as "free"). */
  busyError: boolean;
  /** The team's trips didn't load: a trip with no event of its own is missing from `events`, so the page says so (CH-6214). */
  tripsError?: boolean;
  /**
   * `?event=<id>` named an event this viewer can't open: deleted, another team's, or a meeting they aren't invited to. The
   * window was placed on the event's own day, so it would be in `events` if it were theirs; the page says so instead of
   * landing on the week with no word (calendar audit F25). False when the events read failed or a date was also given.
   */
  eventUnavailable?: boolean;
  /** P-5: the tournament tables answered, so the editor offers the tournament section and rounds carry refs. */
  tournamentsEnabled?: boolean;
  /** P-5: the round refs failed to load: tournament events show their stored titles and can't be moved */
  roundRefsFailed?: boolean;
  /** The practices' plans didn't read (a missing table is not this): each practice carries `planFailed` (GAP-S-28). */
  plansError?: boolean;
  /** Which change marks this device has seen (`s`) or cleared (`g`), from the `ch_marks` cookie, newest first (P-14). */
  marks?: MarkEntries;
  /** Events that left a day of the window for another (live marks only): a quiet row on the old day, linking to the new one. */
  movedAway?: ChMovedAway[];
}

type ClassRow = { id: string; player_id: string; instructor: string | null; days: string[] | null; semester: string | null; building: string | null; room: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A plan table or player read that isn't there yet leaves the Plan row out; any other failed read is `plansError` (GAP-S-28). */
const planRead = (error: { code?: string }): 'absent' | null => (['42P01', 'PGRST205', '42883', 'PGRST202'].includes(error.code ?? '') ? 'absent' : null);

async function readEventPlans(sb: Awaited<ReturnType<typeof createClient>>, teamId: string, coach: boolean, bounds: { from: string; to: string }): Promise<Map<string, ChCalPlan> | 'absent' | null> {
  const db = practiceTables(sb);
  const out = new Map<string, ChCalPlan>();
  if (coach) {
    const { data, error } = await db.from('golf_practice_plans').select('id, event_id, status, version, published_version').eq('team_id', teamId).not('event_id', 'is', null);
    if (error) return planRead(error);
    for (const p of (data ?? []) as Array<{ id: string; event_id: string; status: string; version: number; published_version: number | null }>) {
      out.set(p.event_id, { id: p.id, state: p.status !== 'published' ? 'draft' : p.published_version != null && p.version !== p.published_version ? 'edited' : 'published' });
    }
    return out;
  }
  // A player reads live versions only, through golf_practice_plan_player_live: players can't select the versions table (20261201090100).
  // The bounds are the events read's own, so the function's 200-plan cap counts the practices shown, not the team's newest plans:
  // without it a team with over 200 live plans lost the Plan rows of an older month (Codex review of PR #2710).
  const live = (args: Record<string, unknown>) => practiceRpc(sb, 'golf_practice_plan_player_live', args);
  let res = await live({ p_team_id: teamId, p_from: bounds.from, p_to: bounds.to });
  // The window arrives with migration 20261203090000. Until it is applied and PostgREST has reloaded, only the team-only
  // signature exists and the windowed call is "function not found" (PGRST202): read the team's newest 200, as before the window.
  if (res.error?.code === 'PGRST202') res = await live({ p_team_id: teamId });
  const { data, error } = res;
  if (error) return planRead(error);
  for (const v of (Array.isArray(data) ? data : []) as Array<{ plan_id: string; event_id: string | null }>) if (v.event_id) out.set(v.event_id, { id: v.plan_id, state: 'published' });
  return out;
}

type AttendanceRow = { id: string; event_id: string; player_id: string; status: string | null; notified_at: string | null };

/**
 * The RSVP rows of these events, by `event_id` (an index read). Chunked for the URL, each chunk paged; any failed chunk
 * fails the whole read, so a half-read list never shows as "no one replied".
 */
async function readAttendance(sb: Awaited<ReturnType<typeof createClient>>, eventIds: string[]): Promise<{ data: AttendanceRow[] | null; error: { message: string; code?: string | null } | null }> {
  if (!eventIds.length) return { data: [], error: null };
  const chunks = await Promise.all(
    chunkIds(eventIds).map((chunk) =>
      fetchAllRowsResult<AttendanceRow>((from, to) =>
        sb.from('golf_event_attendance').select('id, event_id, player_id, status, notified_at').in('event_id', chunk).order('id', { ascending: true }).range(from, to),
      ),
    ),
  );
  const failed = chunks.find((c) => c.error);
  if (failed) return { data: null, error: failed.error };
  return { data: chunks.flatMap((c) => c.data ?? []), error: null };
}

const TYPES: ReadonlySet<string> = new Set(['practice', 'qualifier', 'tournament', 'meeting', 'travel', 'class', 'other']);

export function parseView(v: string | undefined): ChCalView {
  return v === 'day' || v === 'month' || v === 'agenda' ? v : 'week';
}

/** The view from the address, or the role's home view when the address names no view, date or event. */
export function viewFromAddress(role: 'coach' | 'player', q: { view?: string; date?: string; event?: string }): ChCalView {
  return q.view || q.date || q.event ? parseView(q.view) : homeView(role);
}
/** A new event's type from the URL: one a coach can create, else none (the editor's default). */
export function parseNewType(v: string | undefined): ChCalType | undefined {
  return v === 'practice' || v === 'qualifier' || v === 'tournament' || v === 'meeting' || v === 'travel' || v === 'other' ? v : undefined;
}
/** A real calendar date from the URL, else `fallback`. 2026-02-30 is not one (Date.parse alone would roll it to 2 March). */
export function parseDate(v: string | undefined, fallback: string): string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return fallback;
  const t = Date.parse(`${v}T12:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v ? fallback : v;
}

/** Map the RSVP column (which still carries legacy values) onto four replies. */
export function rsvpOf(status: string | null | undefined): ChRsvp {
  switch (status) {
    case 'accepted':
    case 'attending':
      return 'accepted';
    case 'tentative':
    case 'maybe':
      return 'maybe';
    case 'declined':
    case 'not_attending':
    case 'excused':
    case 'unexcused':
      return 'declined';
    default:
      return 'pending';
  }
}

/** Wall-clock date and decimal hour of an instant in a zone. */
export function zoned(iso: string, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const p: Record<string, string> = {};
  for (const x of parts) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: (Number(p.hour) % 24) + Number(p.minute) / 60 };
}

function zoneLabel(timeZone: string): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'long' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  // "Eastern Daylight Time" -> "Eastern time"; the season changes, the zone doesn't.
  const m = name.match(/^(.*?)\s+(Standard|Daylight|Summer)\s+Time$/);
  return m ? `${m[1]} time` : name;
}

/**
 * The loaded window: the anchor's month grid with 42 days either side, so the grids of the month before and the month after are
 * both inside it and Prev and Next in month view, and a week or day step in either direction, are answered from what is loaded
 * (CONTRACT 60302). It was the grid padded 14 days back and 42 forward: month view read again on every tap in both directions
 * (12 of 12 steps), and week view going back every third step, each one a route push and a dimmed page.
 */
export function windowFor(anchor: string): { from: string; to: string } {
  const cells = monthCells(anchor);
  return { from: addDays(cells[0]!.date, -42), to: addDays(cells[cells.length - 1]!.date, 42) };
}

const DAY_NAMES: Record<string, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };
function classPattern(days: string[] | null): string | null {
  if (!days?.length) return null;
  return days.map((d) => DAY_NAMES[d] ?? d.slice(0, 3)).join(', ');
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function loadCalendar(input: {
  role: 'coach' | 'player';
  teamId: string;
  viewerPlayerId: string | null;
  /** The coach's own id, for their blocked time and for "By you" on a change mark. */
  coachId?: string | null;
  /** The device's seen and cleared change marks (phone-hint.ts `marksHint`). */
  marks?: MarkEntries;
  view: ChCalView;
  date?: string;
  /**
   * `?event=<id>`: the calendar opens on that event's own day, so an event weeks out is in the loaded window and opens
   * (CAL-03). A date beside it is kept while the event is on that day (a later day of a trip); an event moved since the
   * link was made opens where it is now.
   */
  event?: string;
}): Promise<ChCalendarData> {
  const supabase = await createClient();

  // A deep link's event: only its day is read, from the same team-scoped table the window reads, so it shows nothing the
  // window wouldn't. It starts with the first wave (C2), since it needs nothing from it; its day is placed in the zone after.
  const targetRead =
    input.event && UUID.test(input.event)
      ? supabase.from('golf_events').select('start_time, end_time, all_day').eq('id', input.event).eq('team_id', input.teamId).maybeSingle()
      : null;
  const [settingsRes, teamRes, membersRes] = await Promise.all([
    supabase.from('golf_team_settings').select('timezone').eq('team_id', input.teamId).maybeSingle(),
    supabase.from('golf_teams').select('name').eq('id', input.teamId).maybeSingle(),
    // Paged, not capped at 200: a roster past it lost its tail from the invitee list with no error (calendar audit F15).
    fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_team_members')
        // A coach also sees who is injured or away beside a name; a player's page never carries it (availability, v1).
        // `is_test`: a QA account is never offered as an invitee (prod audit 2026-11-15, PV-41), as Ask's roster leaves it out.
        .select(input.role === 'coach' ? 'availability, player:golf_players(id, first_name, last_name, graduation_year, is_test)' : 'joined_at, player:golf_players(id, first_name, last_name, graduation_year, is_test)')
        .eq('team_id', input.teamId)
        .eq('status', 'active')
        .order('id', { ascending: true })
        .range(from, to),
    ),
  ]);
  if (settingsRes.error) chLogServer('calendar', 'teamSettings', settingsRes.error, 'calendar');
  if (teamRes.error) chLogServer('calendar', 'team', teamRes.error, 'teams');
  if (membersRes.error) chLogServer('calendar', 'members', membersRes.error, 'teams');

  const timezone = getValidTimezone(settingsRes.data?.timezone ?? null);
  const readAt = new Date();
  const nowZ = zoned(readAt.toISOString(), timezone);
  const today = nowZ.date;
  let day = input.date;
  let targetReadFailed = false;
  if (targetRead) {
    const { data: target, error } = await targetRead;
    if (error) chLogServer('calendar', 'deepLinkEvent', error, 'calendar');
    targetReadFailed = !!error;
    if (target?.start_time) {
      const span = target.all_day ? eventDaySpan({ start_time: target.start_time, end_time: target.end_time, all_day: true }, timezone) : null;
      const first = span ? ymd(span.first) : target.all_day ? target.start_time.slice(0, 10) : zoned(target.start_time, timezone).date;
      const last = span ? ymd(span.last) : first;
      const asked = parseDate(input.date, first);
      day = asked >= first && asked <= last ? asked : first;
    }
  }
  const anchor = parseDate(day, today);
  const range = windowFor(anchor);

  type PlayerRow = { id: string; first_name: string | null; last_name: string | null; graduation_year: number | null; is_test?: boolean | null };
  // When this player joined, for `notInvited`: an event made before then had no way to list them.
  const joinedAt =
    input.role === 'player' ? ((membersRes.data ?? []) as unknown as { joined_at?: string | null; player: PlayerRow | null }[]).find((m) => m.player?.id === input.viewerPlayerId)?.joined_at ?? null : null;
  const people: ChCalPerson[] = (membersRes.data ?? [])
    .map((m) => m as unknown as { availability?: string | null; player: PlayerRow | null })
    .filter((m): m is { availability?: string | null; player: PlayerRow } => !!m.player && m.player.is_test !== true)
    .map((m) => ({
      id: m.player.id,
      name: fullName(m.player),
      year: classYearLabel(m.player.graduation_year, undefined, timezone),
      ...(input.role === 'coach' ? { availability: parseAvailability(m.availability) } : {}),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Pad the instant bounds by a day on each side; rows are bucketed by their zoned date below.
  const fromIso = `${addDays(range.from, -1)}T00:00:00Z`;
  const toIso = `${addDays(range.to, 2)}T00:00:00Z`;
  // Every event that OVERLAPS the window: it starts before the window ends, and ends on or after its start (or, with no
  // end, starts inside it). A tournament that began the day before the window still holds the window's first days; a
  // read by start alone left it out (as Fairway's still does, page.tsx).
  const overlapsWindow = `end_time.gte.${fromIso},start_time.gte.${fromIso}`;

  // Practice's plan on each practice: needs only the team, so it is read beside the events, not after them. Off, or the
  // tables not there yet, it's simply absent.
  const plansRead = readEventPlans(supabase, input.teamId, input.role === 'coach', { from: fromIso, to: toIso }).catch(() => null);
  // The team's trips (N13P-24): Team Hub can plan one with no calendar event, and the calendar read only events. A trip that is on
  // the calendar as an event is drawn once, as that event (calendar-trips.ts).
  const tripsRead = supabase
    .from('golf_travel_itineraries')
    .select(HOME_TRIP_COLUMNS)
    .eq('team_id', input.teamId)
    .eq('is_test', false)
    .lte('departure_date', range.to)
    .or(tripsInWindowFilter(range.from))
    .order('departure_date', { ascending: true })
    .limit(100);
  // Prospects' dated next steps (REC-C3): the coach's calendar only. A player's page never sends this read.
  const stepsRead =
    input.role === 'coach'
      ? supabase
          .from('golf_recruits')
          .select(PROSPECT_STEP_COLUMNS)
          .eq('team_id', input.teamId)
          .gte('next_step_date', range.from)
          .lte('next_step_date', range.to)
          .order('next_step_date', { ascending: true })
          .order('id', { ascending: true })
          .limit(500)
      : null;
  const [eventsRes, classesRes, busyRes, everRes, tripsRes, stepsRes] = await Promise.all([
    fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_events')
        .select('id, title, event_type, start_time, end_time, location, course_id, description, status, all_day, recurrence_rule, parent_event_id, requires_rsvp, rsvp_deadline, created_at, updated_at, cancellation_reason, cancelled_at, change:metadata->change')
        .eq('team_id', input.teamId)
        .lt('start_time', toIso)
        .or(overlapsWindow)
        .order('start_time', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    ),
    // RLS scopes this: a coach reads every rostered player's classes, a player only their own.
    fetchAllRowsResult((from, to) =>
      supabase.from('golf_player_classes').select('id, player_id, instructor, days, semester, building, room').eq('team_id', input.teamId).order('id', { ascending: true }).range(from, to),
    ),
    // The coach's own blocked time is read with the events, not after them. Only a coach's, and only their own
    // (`coach_id`): a player never reads any (60802).
    input.role === 'coach' && input.coachId
      ? // Ordered and paged: an unordered `.limit(500)` kept an arbitrary 500 of a long history, so a block in the window
        // could be the one left out (calendar audit F15).
        fetchAllRowsResult((from, to) =>
          supabase
            .from('golf_coach_blocked_time')
            .select('id, title, reason, description, start_date, end_date, start_time, end_time, all_day, recurrence_rule')
            .eq('coach_id', input.coachId!)
            .lte('start_date', range.to)
            .order('start_date', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        )
      : null,
    // CH-6309: has this team ever scheduled anything? A count, no rows; a coach's question only. Class meetings synced
    // from players' schedules are not the coach scheduling anything, so they do not end the first-run state (audit L7).
    input.role === 'coach' ? supabase.from('golf_events').select('id', { count: 'exact', head: true }).eq('team_id', input.teamId).neq('event_type', 'class') : null,
    tripsRead,
    stepsRead,
  ]);
  // A failed trip read is reported and draws no trip; the events still show, and the page says trips are missing (CH-6214).
  if (tripsRes.error) chLogServer('calendar', 'trips', tripsRes.error, 'calendar');
  // A failed read leaves the layer out; Recruiting still holds the dates.
  if (stepsRes?.error) chLogServer('calendar', 'prospectSteps', stepsRes.error, 'calendar');
  if (everRes?.error) chLogServer('calendar', 'eventCount', everRes.error, 'calendar');
  const firstRun = !!everRes && !everRes.error && everRes.count === 0;
  if (eventsRes.error) chLogServer('calendar', 'events', eventsRes.error, 'calendar');
  if (classesRes.error) chLogServer('calendar', 'classes', classesRes.error, 'calendar');

  const classById = new Map<string, ClassRow>((classesRes.data ?? []).map((c) => [c.id, c]));
  const rows = eventsRes.data ?? [];
  // A class event names its class in its description, and its owner is that class's player. The team read above misses a
  // class filed under another team id (1,446 "Test Copy" class events on staging), which then drew as a block with no
  // owner. Read those classes by id; RLS returns only the ones this viewer may read (calendar audit F9).
  const unreadClassIds = [
    ...new Set(rows.filter((r) => isClassEvent(r)).map((r) => classIdFromDescription(r.description)).filter((id): id is string => !!id && !classById.has(id))),
  ];
  let classesByIdFailed = false;
  for (const chunk of chunkIds(unreadClassIds)) {
    const { data, error } = await supabase.from('golf_player_classes').select('id, player_id, instructor, days, semester, building, room').in('id', chunk);
    if (error) {
      classesByIdFailed = true;
      chLogServer('calendar', 'classesById', error, 'calendar');
    }
    for (const c of (data ?? []) as ClassRow[]) classById.set(c.id, c);
  }
  const classesRead = !classesRes.error && !classesByIdFailed;
  // Whose classes are saved, and for which terms, so the editor never calls a player free it knows nothing about (CAL-C08).
  const classTerms: ChClassTerms = {};
  if (input.role === 'coach') {
    for (const c of classById.values()) {
      const terms = (classTerms[c.player_id] ??= []);
      if (!terms.includes(c.semester)) terms.push(c.semester);
    }
  }
  const ids = rows.filter((r) => !isClassEvent(r)).map((r) => r.id);

  const rsvp = new Map<string, Record<string, ChRsvp>>();
  const invited = new Map<string, string[]>();
  /** Rows the coach's invitation wrote (`notified_at`, sendEventInvitations); a player's own reply to an open event has none. */
  const coachInvited = new Map<string, number>();
  let rsvpError = false;
  const shown = new Set(ids);
  // A player's attendance read returns only their own rows once migration 20261017102000 is applied, so the counts are
  // read beside the rows: they tell a player that an event asking for replies invites no one, so the whole team may reply
  // (production allows it: golf_event_attendance_insert_self), and, only when the rows failed, whether a meeting invites
  // anyone at all (D2-8, below). They are also the only way a player's page knows an event has a list they are not on
  // (`notInvited`), so every team event is asked about. Until that function exists (`missing`) the rows answer, as before.
  const meetingIds = input.role === 'player' ? ids : [];
  // RSVPs by the shown events' ids, beside the plans and the meeting counts. Read through the event instead
  // (golf_events!inner filtered by team and window), Postgres walked every attendance row on every team in id order and
  // ran RLS on each: 836ms mean on production for about 20 rows. By event_id it is an index read (about 10ms).
  // Chunked (chunkIds) for the URL length and paged (fetchAllRowsResult): 200 events x a full roster passes PostgREST's
  // 1,000-row cap.
  const [attendanceRes, planAnswer, meetingCounts, planTimes] = await Promise.all([
    readAttendance(supabase, ids),
    plansRead,
    meetingIds.length ? loadAttendanceCounts(supabase, meetingIds) : null,
    // PRAC-C9: the own times of the shown practices' plans. A failed read leaves the calendar's time alone and is reported.
    plansRead.then((p) => (p instanceof Map ? readPlanWindows(supabase, ids.filter((id) => p.has(id))) : null)),
  ]);
  if (planTimes?.error) chLogServer('calendar', 'planTimes', planTimes.error, 'calendar');
  const { data: attendance, error: attendanceError } = attendanceRes;
  const plans = planAnswer === 'absent' ? null : planAnswer;
  // The plans didn't read: each practice says so where its plan shows (CH-6290), never "no plan".
  const plansError = planAnswer === null;
  if (plansError) chLogServer('calendar', 'eventPlans', 'plan read failed', 'calendar');
  if (meetingCounts?.kind === 'error') chLogServer('calendar', 'meetingInvites', meetingCounts.error, 'calendar');
  if (attendanceError) {
    chLogServer('calendar', 'attendance', attendanceError, 'calendar');
    rsvpError = true;
  } else {
    // DF-C-06: a player who has left the team (or a QA account) keeps their attendance rows, so "N of M going" and the
    // invitee list counted them. Only today's roster counts; who the coach invited at all (`coachInvited`) still reads
    // every row, since it decides whether the event is an invite list, not who is on it.
    const onRoster = membersRes.error ? null : new Set(people.map((p) => p.id));
    for (const a of attendance ?? []) {
      if (!shown.has(a.event_id)) continue;
      if (a.notified_at) coachInvited.set(a.event_id, (coachInvited.get(a.event_id) ?? 0) + 1);
      if (onRoster && !onRoster.has(a.player_id) && a.player_id !== input.viewerPlayerId) continue;
      const r = rsvp.get(a.event_id) ?? {};
      r[a.player_id] = rsvpOf(a.status);
      rsvp.set(a.event_id, r);
      invited.set(a.event_id, [...(invited.get(a.event_id) ?? []), a.player_id]);
    }
  }

  /** How many a meeting invites, for D2-8; null when that couldn't be read (never hides a meeting). */
  const invitedCount = (id: string): number | null => {
    if (meetingCounts?.kind === 'ok') return meetingCounts.byEvent.get(id)?.invited ?? 0;
    if (meetingCounts?.kind === 'error' || rsvpError) return null;
    return invited.get(id)?.length ?? 0;
  };
  /**
   * Did the coach invite no one to this event? Then it is the team's, and any player may reply. A player's own reply
   * (no `notified_at`) doesn't make it an invite list: from the rows, and from the count function's `coach_invited`.
   * Never open when it couldn't be read.
   */
  const openToTeam = (id: string): boolean => {
    if (meetingCounts?.kind === 'ok') return (meetingCounts.byEvent.get(id)?.coachInvited ?? 0) === 0;
    if (meetingCounts?.kind === 'error' || rsvpError) return false;
    return (coachInvited.get(id) ?? 0) === 0;
  };
  /**
   * Did the coach invite a list that leaves this player out? Said only when it is certain: both reads answered, and the
   * event was made after they joined (inviting everyone writes a list too, and a later arrival isn't on it).
   */
  const leftOffList = (r: { id: string; created_at: string | null }): boolean => {
    if (input.role !== 'player' || !input.viewerPlayerId || rsvpError || meetingCounts?.kind === 'error') return false;
    if (openToTeam(r.id) || invited.get(r.id)?.includes(input.viewerPlayerId)) return false;
    return !!joinedAt && !!r.created_at && Date.parse(joinedAt) <= Date.parse(r.created_at);
  };

  // P-14: the change marks that are still live, read against each event as it is now. A mark that is there but unreadable is
  // reported once (CH-6023) and shows as a bare "Changed" badge.
  const nowMs = Date.now();
  const { marks: changeMarks, unreadable, movedAway } = buildChangeMarks(
    rows.map((r) => ({ ...r, change: r.change as unknown })),
    { timeZone: timezone, nowMs, coachId: input.role === 'coach' ? (input.coachId ?? null) : null, range },
  );
  if (unreadable.length) chLogServer('calendar', 'changeMark', new Error(`CH-6023: ${unreadable.length} change mark(s) could not be read (first: ${unreadable[0]})`), 'calendar');

  const events: ChCalEvent[] = [];
  // The days each event is drawn on, for the trip linked to it (CAL-C14). One this viewer isn't shown, or a cancelled one, holds its
  // trip off the calendar.
  const tripEvents = new Map<string, ChTripEvent>(rows.map((r) => [r.id, { days: null }]));
  /** A practice's plan; one that runs at its own time says when (PRAC-C9). */
  const planOf = (r: (typeof rows)[number]): ChCalPlan | undefined => {
    const plan = plans?.get(r.id);
    if (!plan || plan.state === 'none') return plan;
    const { plan: runs, differs } = planWindow(r, planTimes?.byEvent.get(r.id));
    return differs ? { ...plan, runs: windowBeside(runs, r, timezone) } : plan;
  };
  for (const r of rows) {
    const cls = isClassEvent(r);
    let owner: string | null = null;
    let klass: ClassRow | undefined;
    if (cls) {
      const classId = classIdFromDescription(r.description);
      klass = classId ? classById.get(classId) : undefined;
      owner = klass?.player_id ?? null;
      // A player sees only their own classes, and an unresolved owner is never shown to a player. A coach no longer sees a
      // block with no owner either, once the classes were read: it is a class of no one on this roster (audit F9). A failed
      // read keeps them, so the page's own "classes couldn't load" is not also a calendar with its classes gone.
      if (input.role === 'player' && (!owner || owner !== input.viewerPlayerId)) continue;
      if (!owner && classesRead) continue;
    }
    const type: ChCalType = cls ? 'class' : TYPES.has(r.event_type) ? (r.event_type as ChCalType) : 'other';
    const cancelled = r.status === 'cancelled';
    let recurring: string | null = null;
    if (r.recurrence_rule) {
      try {
        const rule = parseRecurrenceRule(r.recurrence_rule);
        recurring = rule ? describeRecurrenceRule(rule) : null;
      } catch {
        // A stored rule the parser can't read: the row just says nothing about repeating.
        recurring = null;
      }
    }
    // A player's browser gets only their own place on the invite list and their own reply: the screen never shows a
    // teammate's, so the payload doesn't carry them either (60803). A coach gets the whole list.
    const invitees = invited.get(r.id) ?? [];
    const replies = rsvp.get(r.id) ?? {};
    const me = input.role === 'player' ? input.viewerPlayerId : null;
    // Decision B (owner, wave 7): a player sees a meeting only when they are on its invite list, their own row in the
    // attendance read (which returns it before and after migration 20261017102000), so a 1:1 or a captains' meeting
    // never shows its title or room to the rest of the team. Only when that read failed does D2-8 decide (a meeting
    // nobody is invited to is the coach's own); when the count failed too, no meeting is shown (fail closed).
    if (input.role === 'player' && r.event_type === 'meeting' && !playerSeesMeeting(rsvpError ? null : !!me && invitees.includes(me), invitedCount(r.id))) continue;
    const base = {
      ...(type === 'practice' && plans ? { plan: planOf(r) ?? (input.role === 'coach' ? ({ state: 'none' } as const) : undefined) } : {}),
      ...(type === 'practice' && plansError ? { planFailed: true as const } : {}),
      id: r.id,
      type,
      title: r.title,
      location: cls && klass ? [klass.building, klass.room].filter(Boolean).join(' ') || r.location : r.location,
      notes: stripClassTag(r.description),
      recurring,
      people: input.role === 'coach' ? invitees : me && invitees.includes(me) ? [me] : [],
      rsvp: input.role === 'coach' ? replies : me && replies[me] ? { [me]: replies[me] } : {},
      // Owner, 2026-10-08: replies are off unless the coach turned them on; null (older rows) reads as off.
      rsvpRequired: !cls && r.requires_rsvp === true,
      rsvpDeadline: cls ? null : (r.rsvp_deadline ?? null),
      openReply: !cls && r.requires_rsvp === true && input.role === 'player' && openToTeam(r.id),
      ...(!cls && leftOffList(r) ? { notInvited: true as const } : {}),
      owner,
      busyOnly: false,
      instructor: klass?.instructor ?? null,
      pattern: klass ? [classPattern(klass.days), klass.semester].filter(Boolean).join(' · ') || null : null,
      canEdit: input.role === 'coach' && !cls,
      cancelled,
      seriesId: r.parent_event_id ?? (r.recurrence_rule ? r.id : null),
      startIso: r.start_time,
      // P-4: the row's updated_at, an opaque concurrency token a move sends back untouched.
      version: r.updated_at ?? null,
      // P-5 WP-P5: the library course the event is at, when one was chosen.
      courseId: cls ? null : (r.course_id ?? null),
      change: cls ? null : (changeMarks.get(r.id) ?? null),
      cancelNote:
        !cls && cancelled && !changeMarks.get(r.id) && r.cancelled_at
          ? { line: `Cancelled ${whenPhrase(r.cancelled_at, new Date(nowMs).toISOString(), timezone)}`, reason: r.cancellation_reason?.trim() || null }
          : null,
    };
    const drawnOn = (from: string, to: string) => {
      if (!cls && !cancelled) tripEvents.set(r.id, { days: { from, to }, ...(base.notInvited ? { leftOff: true } : {}) });
    };
    if (r.all_day) {
      // All-day rows are stored as UTC-midnight dates: read the date part, never zone it. A row written as the team's own
      // local day edges (start 04:00Z, end 03:59Z the day after its last day) is read by eventDaySpan, the canonical
      // helper, so it does not draw a trailing extra day (audit F8). For the app's own rows it gives the same two dates.
      const span = eventDaySpan({ start_time: r.start_time, end_time: r.end_time, all_day: true }, timezone);
      const s = span ? ymd(span.first) : r.start_time.slice(0, 10);
      const e = span ? ymd(span.last) : (r.end_time ?? r.start_time).slice(0, 10);
      drawnOn(s, e);
      for (const d of spanDaysInWindow(s, e, range)) events.push({ ...base, date: d, start: null, end: null, allDay: true, span: s === e ? null : { from: s, to: e } });
      continue;
    }
    const a = zoned(r.start_time, timezone);
    const b = r.end_time ? zoned(r.end_time, timezone) : { date: a.date, hour: a.hour + 1 };
    // A timed event that runs past midnight (a tournament from Friday 7 AM to Sunday 4:30 PM, an overnight trip) is on
    // every day it covers, as production's calendar places it (eventDaySpan): its start to midnight, then whole days,
    // then midnight to its end. One that ends at midnight exactly holds nothing of the next day.
    const last = b.date > a.date && b.hour === 0 ? addDays(b.date, -1) : b.date;
    drawnOn(a.date, last);
    if (last > a.date) {
      const end = b.date === last ? b.hour : 24;
      const span = { from: a.date, to: last, start: a.hour, end };
      for (const d of spanDaysInWindow(a.date, last, range)) events.push({ ...base, date: d, start: d === a.date ? a.hour : 0, end: d === last ? end : 24, allDay: false, span });
      continue;
    }
    const end = b.date === a.date ? Math.max(b.hour, a.hour + 0.25) : 24;
    if (a.date < range.from || a.date > range.to) continue;
    events.push({ ...base, date: a.date, start: a.hour, end, ...(r.end_time ? {} : { noEnd: true as const }), allDay: false, span: null });
  }

  // Trips with no event on the calendar, and the travel days outside a trip's event, as all-day Travel rows (N13P-24). Not while the events failed: a trip alone would read as
  // the team's whole calendar.
  if (!eventsRes.error && !tripsRes.error) {
    const me = input.viewerPlayerId;
    const onTrip = (eventId: string) => input.role === 'coach' || (!!me && !!invited.get(eventId)?.includes(me));
    const trips = (tripsRes.data ?? []) as ChHomeTripRow[];
    events.push(...calendarTripRows(trips, tripEvents, range, onTrip, input.role === 'coach' ? tripFits(trips, events) : undefined));
  }

  if (stepsRes && !stepsRes.error && !eventsRes.error) events.push(...prospectStepRows(stepsRes.data ?? [], range));

  // The coach's own blocked time. Only the coach sees it; it's labelled as theirs.
  let busyError = false;
  if (busyRes) {
    const { data: blocks, error } = busyRes;
    if (error) {
      chLogServer('calendar', 'blockedTime', error, 'calendar');
      busyError = true;
    }
    for (const b of blocks ?? []) {
      let rule: ReturnType<typeof parseRecurrenceRule>;
      try {
        rule = parseRecurrenceRule(b.recurrence_rule);
      } catch {
        // A stored rule the parser can't read: the block is drawn on its own dates only.
        rule = null;
      }
      if (!rule && b.end_date < range.from) continue;
      const start = hhmmToHour(b.start_time);
      const end = hhmmToHour(b.end_time);
      const allDay = !!b.all_day || start == null || end == null || end <= start;
      for (const d of expandBusyDates(b, rule, range.from, range.to)) {
        events.push({
          id: b.id,
          type: 'busy',
          title: b.title?.trim() || b.reason?.trim() || 'Busy',
          date: d,
          start: allDay ? null : start,
          end: allDay ? null : end,
          allDay,
          location: null,
          notes: b.description,
          recurring: rule ? describeRecurrenceRule(rule) : null,
          people: [],
          rsvp: {},
          rsvpRequired: false,
          owner: null,
          busyOnly: false,
          instructor: null,
          pattern: null,
          canEdit: true,
          cancelled: false,
          seriesId: null,
          startIso: `${b.start_date}T12:00:00Z`,
          span: null,
          busy: { from: b.start_date, to: b.end_date, rule: b.recurrence_rule },
        });
      }
    }
  }

  // P-5: round refs for the tournament events.
  const tourIds = [...new Set(events.filter((e) => e.type === 'tournament').map((e) => e.id))];
  const { refs, failed, missing, error } = await loadRoundRefs(supabase, tourIds, input.role);
  // The tournament tables aren't there (a database without the migrations): the calendar is today's, with no section.
  const tournamentsEnabled = !missing;
  const roundRefsFailed = failed;
  if (failed) chLogServer('calendar', 'roundRefs', error, 'calendar');
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.type !== 'tournament') continue;
    const ref = refs.get(e.id);
    if (ref) events[i] = { ...e, round: ref };
    else if (failed) events[i] = { ...e, roundRefFailed: true };
  }

  return {
    role: input.role,
    teamId: input.teamId,
    busyError,
    tripsError: !!tripsRes.error,
    tournamentsEnabled,
    roundRefsFailed,
    viewerPlayerId: input.viewerPlayerId,
    teamName: teamRes.data?.name ?? null,
    timezone,
    zoneLabel: zoneLabel(timezone),
    today,
    nowHour: nowZ.hour,
    nowMs: readAt.getTime(),
    view: input.view,
    anchor,
    range,
    events,
    people: input.role === 'coach' ? people : people.filter((p) => p.id === input.viewerPlayerId),
    eventsError: !!eventsRes.error,
    firstRun,
    rsvpError,
    classesError: !!classesRes.error,
    classTerms,
    plansError,
    settingsError: !!settingsRes.error,
    membersError: !!membersRes.error,
    marks: input.marks ?? [],
    // Only for rows the viewer is shown (a meeting a player is not on is dropped from `events` above).
    movedAway: movedAway.filter((m) => events.some((e) => e.id === m.id)),
    // Only when the event's own read answered: a failed read left the window on today, where a real event may simply not be.
    eventUnavailable: !!targetRead && !targetReadFailed && !eventsRes.error && !events.some((e) => e.id === input.event),
  };
}
