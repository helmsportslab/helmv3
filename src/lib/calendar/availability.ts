/**
 * Availability Calculation Utilities
 *
 * Inspired by Google Calendar's freebusy API, these utilities calculate
 * busy/free time periods for users by combining:
 * - Team events (golf_events)
 * - Player-specific events (where they've RSVP'd)
 * - Academic classes (golf_player_classes - recurring schedule)
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { GolfEvent, GolfPlayerClass } from '@/lib/types/golf';
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows';
import { classIdFromDescription, isClassEvent } from '@/lib/calendar/class-events';
import { hideUninvitedMeetings, isMeetingEvent } from '@/lib/calendar/meeting-visibility';
import { loadInvitedMeetingIds } from '@/lib/calendar/meeting-invites';
import { classWindow, inBreak, NO_TEAM_DATES, type TeamClassDates } from '@/lib/golf/class-calendar';
import { readTeamClassDates } from '@/lib/golf/class-calendar-rebuild';
import { todayIsoInZone, wallClockInZone } from '@/lib/golf/timezone';
import { parseRecurrenceRule, type RecurrenceRule } from '@/lib/golf/recurrence';
import { DEFAULT_TIMEZONE, getValidTimezone, eventDaySpan, zonedMidnight } from '@/lib/calendar/timezone';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

// ============================================================================
// TYPES
// ============================================================================

export interface BusyPeriod {
  start: Date;
  end: Date;
  type: 'event' | 'class' | 'blocked';
  title?: string;
  eventId?: string;
  ownerId?: string; // user_id of who owns this time block
  ownerType?: 'coach' | 'player';
}

export interface TimeSlot {
  start: Date;
  end: Date;
}

interface WorkingHours {
  start: number; // hour (0-23)
  end: number;   // hour (0-23)
}

type TeamEventRow = Pick<
  GolfEvent,
  'id' | 'title' | 'start_time' | 'end_time' | 'created_by' | 'description' | 'all_day' | 'event_type'
>;

type AttendanceEventRow = Pick<
  GolfEvent,
  'id' | 'title' | 'start_time' | 'end_time' | 'all_day' | 'event_type' | 'description'
>;

interface AttendanceWithEvent {
  // PostgREST types to-one embeds as an array on untyped clients — normalize
  // with firstEventOrNull at the point of use.
  event: AttendanceEventRow | AttendanceEventRow[] | null;
}

function firstEventOrNull(
  value: AttendanceEventRow | AttendanceEventRow[] | null
): AttendanceEventRow | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

/**
 * The instant range a `golf_events` row actually occupies.
 *
 * A TIMED event is its own interval, unchanged: `[start_time, end_time]`, with
 * a null end treated as instantaneous, exactly as before.
 *
 * An ALL-DAY event is not an instant range at all. It is stored as UTC midnight
 * on its first day with `end_time` at UTC midnight on its INCLUSIVE last day —
 * `golf.ts:2302` writes the coach's End Date field verbatim, and the editor
 * renders it back as "Sep 3 → Sep 6". Read literally, that made a single-day
 * all-day event a ZERO-LENGTH busy period (the whole day free — 30 such rows in
 * production) and left a multi-day tournament free on its final round (14 rows,
 * all tournaments). This expands it to the team's real local days:
 * `[midnight(first), midnight(last + 1))`.
 *
 * The zone matters and is not cosmetic. Blocking `[00:00Z, 00:00Z next day)`
 * for an Eastern team would leave every evening after 8pm ET bookable on a day
 * the team is away at a tournament.
 */
function eventBusyInterval(
  event: { start_time: string | null; end_time?: string | null; all_day?: boolean | null },
  timeZone: string | null | undefined,
): { start: Date; end: Date } | null {
  if (!event.start_time) return null;

  if (!event.all_day) {
    const start = new Date(event.start_time);
    if (Number.isNaN(start.getTime())) return null;
    const end = new Date(event.end_time || event.start_time);
    return { start, end: Number.isNaN(end.getTime()) || end < start ? start : end };
  }

  // `getValidTimezone` rather than passing the zone through: `classTimeZone` is
  // still null when the user is on no team, and `wallClockInZone` reads null as
  // "use the runtime zone" — UTC on Vercel, which is the shift this whole file
  // exists to keep out. DEFAULT_TIMEZONE is what every other reader falls back
  // to, including both iCal feeds and the calendar page.
  const zone = getValidTimezone(timeZone);
  const span = eventDaySpan(
    { start_time: event.start_time, end_time: event.end_time ?? null, all_day: true },
    zone,
  );
  if (!span) return null;
  return {
    start: wallClockInZone(span.first, '00:00', zone),
    end: wallClockInZone(addDaysLocal(span.last, 1), '00:00', zone),
  };
}

/** Next calendar day, on a Date whose LOCAL fields carry the day (as `eventDaySpan` returns). */
function addDaysLocal(day: Date, days: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

/**
 * Does this interval intersect the caller's window?
 *
 * Needed because the fetch floor above deliberately reaches back further than
 * the window to catch all-day rows. Without it that widening would surface a
 * timed event that genuinely ended yesterday as a live conflict.
 */
function overlapsWindow(
  interval: { start: Date; end: Date },
  timeMin: Date,
  timeMax: Date,
): boolean {
  // `<=` on both sides so a zero-length interval touching the window still
  // counts — that is how a null-end_time row has always behaved here.
  return interval.start <= timeMax && interval.end >= timeMin;
}

interface CoachBlockedTimeRow {
  id: string;
  title: string | null;
  start_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  all_day?: boolean | null;
  is_recurring?: boolean | null;
  recurrence_rule?: string | null;
}

interface AcademicExclusionRow {
  start_date: string;
  end_date: string;
}

// ============================================================================
// CORE FUNCTIONS
// ============================================================================

/**
 * Get all busy periods for a user within a time range
 * Combines: golf_events (where they're creator OR attendee with accepted status)
 *           golf_player_classes (their academic schedule)
 */
export interface BusyPeriodsResult {
  periods: BusyPeriod[];
  /**
   * At least one read that feeds these periods FAILED, so the list is
   * incomplete. Callers that present "free"/"no conflicts" as a finding must
   * not do so when this is true — an empty list from a failed read looks
   * exactly like an open calendar.
   */
  partial: boolean;
}

/**
 * Busy periods only. Kept for callers that render the periods themselves and
 * therefore cannot state an absence as a fact; use
 * `getUserBusyPeriodsWithStatus` where "nothing found" is shown to a user.
 */
export async function getUserBusyPeriods(
  userId: string,
  timeMin: Date,
  timeMax: Date,
  supabase: SupabaseClient
): Promise<BusyPeriod[]> {
  const { periods } = await getUserBusyPeriodsWithStatus(userId, timeMin, timeMax, supabase);
  return periods;
}

export async function getUserBusyPeriodsWithStatus(
  userId: string,
  timeMin: Date,
  timeMax: Date,
  supabase: SupabaseClient
): Promise<BusyPeriodsResult> {
  const busyPeriods: BusyPeriod[] = [];
  // Event windows compare REAL UTC timestamps (audit finding #7): the old
  // date-only collapse (`.lte('start_time', 'YYYY-MM-DD')` = midnight UTC)
  // excluded every TIMED event on the window's last day — the most common
  // conflict source, an existing timed practice, never registered as busy.
  const minIso = timeMin.toISOString();
  const maxIso = timeMax.toISOString();
  // golf_coach_blocked_time stores DATE columns — date strings stay correct there.
  const dateMin = timeMin.toISOString().split('T')[0];
  const dateMax = timeMax.toISOString().split('T')[0];

  // Set when the identity reads below fail; folded into `partial` at its
  // declaration so the incomplete answer can never be reported as complete.
  let identityPartial = false;

  // 1. Get player/coach profile in parallel (optimization: query both at once)
  const [playerResult, coachResult] = await Promise.all([
    supabase
      .from('golf_players')
      .select('id, user_id')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('golf_coaches')
      .select('id, organization_id, user_id')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  const player = playerResult.data;
  const coach = coachResult.data;
  const isCoach = !!coach;

  // These two are the hole the `partial` flag below was built to close, left
  // open at the very first step. Only `.data` was taken, so a failed identity
  // read produced player = null AND coach = null: neither team branch runs,
  // teamIds stays empty, the team-events query is skipped by the
  // `teamIds.length > 0` gate, and the function returns no busy periods at all
  // — while reporting `partial: false`, i.e. "this is the complete answer".
  // The conflict checker then says everyone is free and a coach schedules a
  // practice on top of an existing one.
  //
  // A nonempty requested auth identity with no player or coach row is also
  // incomplete: the caller asked for a schedule, but there is no profile from
  // which to resolve teams, classes, or blocked time. Only an explicitly empty
  // userId is treated as an intentionally absent identity.
  const identityError = playerResult.error ?? coachResult.error;
  const identityMissing = Boolean(userId.trim()) && (!player && !coach);
  const identityIncomplete = Boolean(userId.trim()) &&
    (identityMissing || (player !== null && !player.user_id) || (coach !== null && !coach.user_id));
  if (identityError || identityIncomplete) {
    identityPartial = true;
    if (identityError) {
      await logServerError(
        `[availability] identity read failed for user ${userId}; busy periods will be reported as incomplete rather than free: ${describeError(identityError)}`,
        { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
        'warning',
      );
    }
  }

  // Resolve every team this user belongs to. Multi-team coaches and
  // multi-team players both need cross-team conflict surfacing — a coach who
  // runs two squads expects events on team B to count when scheduling on team
  // A, and a dual-roster player can have busy time on either team.
  //
  // `partial` tracks whether any read below FAILED, as opposed to legitimately
  // finding nothing. It matters because this function's only output is a list
  // of busy periods, and a short list is indistinguishable from a free
  // calendar: a failed team read yields `teamIds = []`, the team-events query
  // is then skipped entirely by the `teamIds.length > 0` gate, and the coach
  // is told the whole squad is free. RLS returning an empty set is NOT this
  // case — that comes back with `error === null` and is a real answer.
  let partial = identityPartial;
  let teamIds: string[] = [];
  // IANA zone the players' class wall-clock times are written in. Read here
  // because `expandRecurringClass` builds Date objects from `HH:MM` strings and
  // the runtime zone on Vercel is UTC — see setTimeOnDate.
  //
  // SOURCE: `golf_team_settings.timezone`, resolved once below for BOTH the
  // coach and player branches. It used to read `golf_teams.timezone` here, and
  // that column has NO WRITER anywhere in the codebase — it is `NOT NULL
  // DEFAULT 'America/New_York'` and no insert path ever sets it, so this
  // function was effectively hardcoded to Eastern while the calendar page, both
  // iCal feeds, the dashboard and the reminder cron all correctly honoured the
  // coach's Settings choice (`golf_team_settings`, written by
  // FairwaySettingsGeneral). A team outside Eastern got a correct calendar and
  // an hour-wrong "find a common time".
  let classTimeZone: string | null = null;
  if (coach?.organization_id) {
    const { data: teams, error: teamsError } = await supabase
      .from('golf_teams')
      .select('id')
      .eq('organization_id', coach.organization_id);
    if (teamsError) {
      partial = true;
      await logServerError(
        `[availability] team read failed for org ${coach.organization_id}; busy periods will be incomplete: ${describeError(teamsError)}`,
        { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
        'warning',
      );
    }
    teamIds = (teams ?? []).map((t) => t.id);
  } else if (player) {
    const { data: memberships, error: membershipsError } = await supabase
      .from('golf_team_members')
      .select('team_id')
      .eq('player_id', player.id)
      .eq('status', 'active');
    if (membershipsError) {
      partial = true;
      await logServerError(
        `[availability] membership read failed for player ${player.id}; busy periods will be incomplete: ${describeError(membershipsError)}`,
        { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
        'warning',
      );
    }
    teamIds = (memberships ?? [])
      .map((m) => m.team_id)
      .filter((id): id is string => Boolean(id));

  }

  // ── Class-block timezone, resolved ONCE for both branches ─────────────────
  //
  // This lived in two places (a column on the coach's team query, and a second
  // read in the player branch). Two copies of one rule is how they drift, so
  // there is now one.
  //
  // DETERMINISM: a coach's org — and a player's memberships — can span several
  // teams. This used to `.find()` the first non-null zone with no ORDER BY, so
  // a multi-team org (Shenandoah has two) got whatever order Postgres happened
  // to return. `.order('team_id')` makes the LOWEST team_id win: an arbitrary
  // rule, but a STABLE one, which is the property that was missing. It only
  // matters once an org actually spans zones; until then every candidate is
  // identical and the choice is unobservable.
  //
  // FALLBACK: `getValidTimezone` yields DEFAULT_TIMEZONE when no row carries a
  // zone — which is the common case, not an edge one: 5 of the 10 production
  // teams have no `golf_team_settings` row at all. That matches every other
  // reader (calendar page, both iCal feeds, dashboard, reminder cron). It is
  // also why `classTimeZone` is no longer nullable: `wallClockInZone` treats
  // null as "use the runtime zone", and on Vercel that is UTC — which would
  // block a 09:05 class at 05:05 Eastern, the exact bug this plumbing exists
  // to prevent.
  if (teamIds.length > 0) {
    classTimeZone = await resolveTeamTimeZone(
      teamIds,
      supabase,
      'calendar.getUserBusyPeriods',
    );
  }

  // 2. Fetch all busy periods in parallel (major performance improvement).
  // Overlap semantics: an event is busy inside [timeMin, timeMax] when it
  // starts before the window closes AND either starts inside the window or
  // ends after it opens (covers events that span the window start; null
  // end_time rows are treated as instantaneous). Soft-cancelled events keep
  // their rows but are never busy. Paginated via fetchAllRows — PostgREST
  // hard-caps responses at 1000 rows regardless of .limit().
  //
  // FETCH FLOOR. The `end_time.gte` term reaches a day further back than the
  // window, because an ALL-DAY event's `end_time` is UTC midnight on its
  // INCLUSIVE last day, not the moment it finishes. Filtered at `minIso` the
  // Transylvania Invite (Sep 3 → Sep 6) stopped being fetched at all once the
  // window opened after Sep 6 00:00Z, so a coach scheduling 9am ET on the final
  // round was told there was no conflict. A whole extra day, plus the widest
  // real UTC offset, covers every zone's rendering of that last day.
  //
  // The widened floor pulls in some rows that genuinely ended before the
  // window; `overlapsWindow` below drops them, so this cannot manufacture a
  // false conflict.
  const fetchFloorIso = new Date(timeMin.getTime() - 39 * 60 * 60 * 1000).toISOString();
  const teamEventsPromise: Promise<TeamEventRow[]> = teamIds.length > 0
    ? fetchAllRows<TeamEventRow>((from, to) =>
        supabase
          .from('golf_events')
          .select('id, title, start_time, end_time, created_by, description, all_day, event_type')
          .in('team_id', teamIds)
          .neq('status', 'cancelled')
          .lte('start_time', maxIso)
          .or(`start_time.gte.${minIso},end_time.gte.${fetchFloorIso}`)
          .order('id', { ascending: true })
          .range(from, to)
      )
    : Promise.resolve([]);

  // Audit finding #24: this used to fetch the player's LIFETIME accepted-RSVP
  // history unwindowed (1000-cap-prone, multiplied by per-tap fan-outs).
  // !inner makes the embedded-event filters drop non-matching parent rows.
  const attendancesPromise: Promise<AttendanceWithEvent[]> = player
    ? fetchAllRows<AttendanceWithEvent>((from, to) =>
        supabase
          .from('golf_event_attendance')
          .select(`
            event_id,
            event:golf_events!inner(id, title, start_time, end_time, all_day, event_type, description)
          `)
          .eq('player_id', player.id)
          .eq('status', 'accepted')
          .neq('event.status', 'cancelled')
          .lte('event.start_time', maxIso)
          .or(`start_time.gte.${minIso},end_time.gte.${fetchFloorIso}`, { referencedTable: 'event' })
          .order('id', { ascending: true })
          .range(from, to)
      )
    : Promise.resolve([]);

  const classesPromise = player
    ? supabase
        .from('golf_player_classes')
        .select('id, class_name, days, start_time, end_time, semester')
        .eq('player_id', player.id)
    : Promise.resolve({ data: [] as GolfPlayerClass[] });

  const blockedTimesPromise = coach
    ? supabase
        .from('golf_coach_blocked_time')
        .select('id, title, start_date, end_date, start_time, end_time, all_day, is_recurring, recurrence_rule')
        .eq('coach_id', coach.id)
    : Promise.resolve({ data: [] as CoachBlockedTimeRow[] });

  const academicExclusionsPromise = player
    ? supabase
        .from('golf_academic_exclusions')
        .select('start_date, end_date')
        .eq('player_id', player.id)
        .lte('start_date', dateMax)
        .gte('end_date', dateMin)
    : Promise.resolve({ data: [] as AcademicExclusionRow[] });

  const [teamEvents, attendanceRows, classesResult, blockedTimesResult, academicExclusionsResult] = await Promise.all([
    teamEventsPromise,
    attendancesPromise,
    classesPromise,
    blockedTimesPromise,
    academicExclusionsPromise,
  ]);

  // A class meeting is a PERSONAL commitment that happens to live on the team
  // calendar: syncClassToCalendar writes one golf_events row per occurrence so
  // classes appear on the calendar's "All" lens, but nothing on the row says
  // whose class it is. Sweeping golf_events by team therefore made one player's
  // schedule everybody's busy time — a coach filtering the calendar to their own
  // avatar saw the entire roster's classes (coach report, 2026-08-05). Split the
  // sweep and keep only the occurrences THIS user owns.
  const classEventsByClassId = new Map<string, TeamEventRow[]>();
  const realTeamEvents: TeamEventRow[] = [];
  for (const event of teamEvents) {
    const classId = classIdFromDescription(event.description);
    if (!classId) {
      realTeamEvents.push(event);
      continue;
    }
    const forClass = classEventsByClassId.get(classId);
    if (forClass) forClass.push(event);
    else classEventsByClassId.set(classId, [event]);
  }

  // Ownership is resolved positively, never by absence: a tag that doesn't
  // resolve to one of THIS player's classes (deleted class, another player's,
  // or a row the caller can't read) stays OUT. Fail-closed is right here — an
  // orphaned occurrence must not block anyone's calendar. A coach has no player
  // row at all, so no class occurrence is ever theirs.
  const ownedClassIds = new Set<string>();
  if (player && classEventsByClassId.size > 0) {
    const { data: ownedClasses, error: ownedClassesError } = await supabase
      .from('golf_player_classes')
      .select('id')
      .eq('player_id', player.id)
      .in('id', Array.from(classEventsByClassId.keys()));
    if (ownedClassesError) {
      // Fail-closed stays fail-closed (an unowned occurrence must not block
      // anyone), but a failed read drops this player's OWN class time, so the
      // result is incomplete rather than simply strict.
      partial = true;
      await logServerError(
        `[availability] owned-class read failed for player ${player.id}; class busy time will be missing: ${describeError(ownedClassesError)}`,
        { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
        'warning',
      );
    }
    for (const row of (ownedClasses ?? []) as { id: string }[]) ownedClassIds.add(row.id);
  }

  const academicExclusionsError = 'error' in academicExclusionsResult
    ? academicExclusionsResult.error
    : null;
  if (academicExclusionsError) {
    partial = true;
    await logServerError(
      `[availability] academic-exclusion read failed; class busy time may be incomplete: ${describeError(academicExclusionsError)}`,
      { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
      'warning',
    );
  }
  const academicExclusions = (academicExclusionsResult.data ?? []) as AcademicExclusionRow[];
  const isClassDateExcluded = (date: Date): boolean => {
    const dateKey = todayIsoInZone(getValidTimezone(classTimeZone), date);
    return academicExclusions.some((exclusion) =>
      dateKey >= exclusion.start_date && dateKey <= exclusion.end_date,
    );
  };

  // A meeting is busy time only for the players invited to it (their own
  // attendance row; meeting-visibility.ts), and its title must not reach a
  // player who is not: this list feeds the player's own busy overlay and the
  // conflict inbox. A failed invite read drops the meetings and marks the
  // result partial, so no one is told they are free on a read that failed.
  // A coach's own busy time (no player row) is unchanged.
  let subjectTeamEvents = realTeamEvents;
  const meetingIds = realTeamEvents.filter(isMeetingEvent).map((event) => event.id);
  if (player && meetingIds.length > 0) {
    const invited = await loadInvitedMeetingIds(supabase, player.id, meetingIds, {
      action: 'calendar.getUserBusyPeriods.meetingInvites',
    });
    if (!invited) partial = true;
    subjectTeamEvents = hideUninvitedMeetings(realTeamEvents, invited);
  }

  // Process team events
  for (const event of subjectTeamEvents) {
    const interval = eventBusyInterval(event, classTimeZone);
    if (!interval || !overlapsWindow(interval, timeMin, timeMax)) continue;

    busyPeriods.push({
      start: interval.start,
      end: interval.end,
      type: 'event',
      title: event.title,
      eventId: event.id,
      ownerId: event.created_by || undefined,
      ownerType: isCoach ? 'coach' : 'player',
    });
  }

  // Process this player's OWN class occurrences. Typed 'class', not 'event' —
  // the availability overlay labels and colors busy blocks off `type`.
  for (const classId of ownedClassIds) {
    for (const event of classEventsByClassId.get(classId) ?? []) {
      // Route through eventBusyInterval like the other three push sites, rather
      // than reading end_time as a raw instant.
      //
      // For a TIMED event the raw form is correct, and every class occurrence is
      // timed today (measured 2026-08-19: 0 of 1,589 class events have
      // all_day). So this changes no current behaviour. It closes a latent
      // divergence: golf_events.end_time on an all-day event is the INCLUSIVE
      // last day at UTC midnight, so the raw form would end the block a day
      // early -- and for an Eastern team would also leave every evening after
      // 8pm bookable on a day the player is in class.
      //
      // Worth closing rather than noting, because this repo has already shipped
      // that exact off-by-one across six surfaces. The other three loops here
      // were fixed; this one was missed because it is the only push site that
      // does not go through the helper.
      const interval = eventBusyInterval(event, classTimeZone);
      if (!interval || !overlapsWindow(interval, timeMin, timeMax)) continue;
      if (isClassDateExcluded(interval.start)) continue;

      busyPeriods.push({
        start: interval.start,
        end: interval.end,
        type: 'class',
        title: event.title,
        eventId: event.id,
        ownerId: player!.user_id,
        ownerType: 'player',
      });
    }
  }

  // Process RSVP'd events (dedupe by event_id)
  const existingEventIds = new Set(busyPeriods.map(p => p.eventId).filter(Boolean));
  for (const attendance of attendanceRows) {
    const event = firstEventOrNull(attendance.event);
    if (!event || existingEventIds.has(event.id)) continue;
    // A class occurrence is its OWNER's commitment and is contributed above,
    // typed 'class', only when this player owns it. An attendance row on a
    // class row is not a commitment at all (respondToEvent refuses them; older
    // rows may exist) — and pushing it here would relabel someone else's class
    // as a plain 'event' with its real title, which is exactly how a class
    // name reached a viewer with no class-detail access. Skip, never relabel.
    if (isClassEvent(event)) continue;

    const interval = eventBusyInterval(event, classTimeZone);
    if (!interval || !overlapsWindow(interval, timeMin, timeMax)) continue;

    busyPeriods.push({
      start: interval.start,
      end: interval.end,
      type: 'event',
      title: event.title,
      eventId: event.id,
      ownerId: player!.user_id,
      ownerType: 'player',
    });
  }

  // Process academic classes that were never synced onto the calendar. A synced
  // class already contributed its real occurrences above; expanding it again
  // here would double-count it into one merged block with a doubled-up title.
  const classesError = 'error' in classesResult ? classesResult.error : null;
  if (classesError) {
    partial = true;
    await logServerError(
      `[availability] class read failed; unsynced class time will be missing: ${describeError(classesError)}`,
      { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
      'warning',
    );
  }
  const unsynced = ((classesResult.data ?? []) as GolfPlayerClass[]).filter((cls) => !classEventsByClassId.has(cls.id));
  if (unsynced.length > 0) {
    // The same term dates and breaks the synced classes were written with (CAL-C04).
    const team = await readTeamClassDates(supabase, teamIds);
    if (team.error) {
      partial = true;
      await logServerError(
        `[availability] team term read failed; unsynced class time may be shown on a break: ${team.error}`,
        { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
        'warning',
      );
    }
    for (const cls of unsynced) {
      const classInstances = expandRecurringClass(cls, timeMin, timeMax, classTimeZone, team.dates);
      busyPeriods.push(...classInstances.filter((instance) => !isClassDateExcluded(instance.start)));
    }
  }

  // Process coach blocked time
  const blockedTimesError = 'error' in blockedTimesResult ? blockedTimesResult.error : null;
  if (blockedTimesError) {
    partial = true;
    await logServerError(
      `[availability] blocked-time read failed; the coach's own blocked time will be missing: ${describeError(blockedTimesError)}`,
      { action: 'calendar.getUserBusyPeriods', featureArea: 'calendar' },
      'warning',
    );
  }
  if (blockedTimesResult.data) {
    for (const blocked of blockedTimesResult.data as CoachBlockedTimeRow[]) {
      const occurrences = expandBlockedTime(
        blocked,
        timeMin,
        timeMax,
        classTimeZone,
        coach!.user_id,
      );
      busyPeriods.push(...occurrences);
    }
  }

  // Sort only. Preserve each source interval and event id so conflict details
  // can identify every overlapping commitment and exclude the edited event
  // without accidentally removing a merged neighbour.
  busyPeriods.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { periods: busyPeriods, partial };
}

/**
 * The IANA zone a team's wall-clock intent is written in.
 *
 * ONE rule, two callers with different team sets: `getUserBusyPeriods` resolves
 * a single user's teams, `checkEventConflicts` resolves every attendee's. The
 * rule itself must not diverge, which is why it lives here and takes `teamIds`
 * rather than deriving them.
 *
 * DETERMINISM: `.order('team_id')` makes the LOWEST team_id win when an org
 * spans several teams — arbitrary, but STABLE, which is the property that was
 * missing when this was a `.find()` over unordered rows.
 *
 * FALLBACK: `getValidTimezone` yields DEFAULT_TIMEZONE when no row carries a
 * zone — the common case, not an edge one: 5 of the 10 production teams have no
 * `golf_team_settings` row at all. Never null. `wallClockInZone` reads null as
 * "use the runtime zone", and on Vercel that is UTC — the exact bug this
 * plumbing exists to prevent.
 *
 * A failed read is LOGGED, not fatal, and never marks a result `partial`: an
 * unknown zone SHIFTS times, it does not drop them, and suppressing an
 * otherwise-correct answer would hide real conflicts.
 */
export async function resolveTeamTimeZone(
  teamIds: string[],
  supabase: SupabaseClient,
  action: string,
): Promise<string> {
  if (teamIds.length === 0) return DEFAULT_TIMEZONE;

  const { data: tzRows, error: tzError } = await supabase
    .from('golf_team_settings')
    .select('team_id, timezone')
    .in('team_id', teamIds)
    .order('team_id', { ascending: true });
  if (tzError) {
    await logServerError(
      `[availability] team settings timezone read failed; falling back to ${DEFAULT_TIMEZONE}: ${describeError(tzError)}`,
      { action, featureArea: 'calendar' },
      'warning',
    );
  }
  return getValidTimezone(
    (tzRows ?? [])
      .map((t) => (t as { timezone?: string | null }).timezone)
      .find((tz): tz is string => Boolean(tz)) ?? null,
  );
}

/**
 * Find common free time slots between multiple users
 * Used for "Find a Time" feature when scheduling events
 *
 * `timeZone` is REQUIRED, deliberately. An optional zone means a caller that
 * forgets it silently gets the runtime zone back — which on Vercel is UTC, and
 * is precisely how the 03:00 suggestions survived unnoticed. Make the compiler
 * ask the question.
 */
export async function findCommonAvailability(
  userIds: string[],
  dateRange: { start: Date; end: Date },
  duration: number, // in minutes
  workingHours: WorkingHours, // e.g., { start: 7, end: 19 }
  supabase: SupabaseClient,
  timeZone: string
): Promise<TimeSlot[]> {
  if (userIds.length === 0) return [];

  // 1. Get busy periods for all users
  const busyResults = await Promise.all(
    userIds.map(id => getUserBusyPeriodsWithStatus(id, dateRange.start, dateRange.end, supabase))
  );

  // An empty list from a failed read is indistinguishable from a genuinely
  // open calendar. Suggestions must be fail-closed rather than presenting a
  // slot that was never checked for every participant.
  if (busyResults.some((result) => result.partial)) return [];

  // 2. Merge all busy periods from all users
  const mergedBusy = mergeOverlappingPeriods(busyResults.flatMap((result) => result.periods));

  // 3. Generate all possible time slots within working hours
  const slots = generateTimeSlots(dateRange, duration, workingHours, timeZone);

  // 4. Filter out slots that overlap with any busy period
  return slots.filter(slot => !overlapsWithAny(slot, mergedBusy));
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Parse event date and time into a Date object
 * Handles cases where time might be null (all-day events)
 */
function parseEventDateTime(
  date: string,
  time: string | null,
  timeZone: string | null | undefined,
): Date {
  return wallClockInZone(new Date(`${date}T00:00:00`), time || '00:00', timeZone);
}

const MAX_BLOCKED_RECURRENCE_DAYS = 50_000;

function utcNoon(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

function utcDateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function addUtcMonths(date: Date, months: number): Date {
  const targetMonth = date.getUTCMonth() + months;
  const targetYear = date.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, normalizedMonth, Math.min(date.getUTCDate(), lastDay), 12));
}

function occurrenceDatesInWindow(
  startDate: string,
  rule: RecurrenceRule,
  minimumDate: string,
  maximumDate: string,
): string[] {
  const start = utcNoon(startDate);
  const minimum = utcNoon(minimumDate);
  const maximum = utcNoon(maximumDate);
  const until = rule.until ? utcNoon(rule.until) : null;
  if (!Number.isFinite(+start) || !Number.isFinite(+minimum) || !Number.isFinite(+maximum)) return [];

  const dates: string[] = [];
  let generated = 0;
  const collect = (candidate: Date): boolean => {
    if (candidate > maximum || (until && candidate > until)) return false;
    generated += 1;
    if (rule.count !== undefined && generated > rule.count) return false;
    if (candidate >= minimum) dates.push(utcDateKey(candidate));
    return rule.count === undefined || generated < rule.count;
  };

  const weekdays = rule.weekdays && rule.weekdays.length > 0 && rule.frequency !== 'monthly'
    ? new Set(rule.weekdays.filter((day) => day >= 0 && day <= 6))
    : null;

  if (weekdays && weekdays.size > 0) {
    const anchor = new Date(start);
    anchor.setUTCDate(anchor.getUTCDate() - anchor.getUTCDay());
    const intervalWeeks = rule.frequency === 'biweekly'
      ? 2
      : rule.frequency === 'weekly' ? Math.max(1, rule.interval ?? 1) : 1;
    const current = new Date(start);
    for (let walked = 0; current <= maximum; walked += 1) {
      if (walked > MAX_BLOCKED_RECURRENCE_DAYS) {
        throw new Error('Blocked-time recurrence is too old to verify safely.');
      }
      if (until && current > until) break;
      const weeksSinceAnchor = Math.floor((current.getTime() - anchor.getTime()) / (7 * 86_400_000));
      if (weekdays.has(current.getUTCDay()) && weeksSinceAnchor % intervalWeeks === 0 && !collect(current)) break;
      current.setUTCDate(current.getUTCDate() + 1);
    }
    return dates;
  }

  let current = new Date(start);
  for (let iterations = 0; current <= maximum; iterations += 1) {
    if (iterations > MAX_BLOCKED_RECURRENCE_DAYS) {
      throw new Error('Blocked-time recurrence is too old to verify safely.');
    }
    if (!collect(current)) break;
    switch (rule.frequency) {
      case 'daily':
        current.setUTCDate(current.getUTCDate() + Math.max(1, rule.interval ?? 1));
        break;
      case 'weekly':
        current.setUTCDate(current.getUTCDate() + 7 * Math.max(1, rule.interval ?? 1));
        break;
      case 'biweekly':
        current.setUTCDate(current.getUTCDate() + 14);
        break;
      case 'monthly':
        current = addUtcMonths(current, Math.max(1, rule.interval ?? 1));
        break;
    }
  }
  return dates;
}

function expandBlockedTime(
  blocked: CoachBlockedTimeRow,
  timeMin: Date,
  timeMax: Date,
  timeZone: string | null | undefined,
  ownerId: string,
): BusyPeriod[] {
  const startDate = blocked.start_date;
  const endDate = blocked.end_date || startDate;
  const start = utcNoon(startDate);
  const end = utcNoon(endDate);
  const durationDays = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86_400_000));
  // `recurrence_rule` is the source of truth. Earlier write paths persisted
  // the rule while leaving the redundant is_recurring flag at its false
  // default, so trusting only that flag made those blocked periods disappear.
  const rule = parseRecurrenceRule(blocked.recurrence_rule);
  const zone = getValidTimezone(timeZone);
  // Begin early enough to retain a multi-day block which starts before the
  // requested window and still overlaps it. End on the requested local day.
  const firstRelevant = utcNoon(todayIsoInZone(zone, timeMin));
  firstRelevant.setUTCDate(firstRelevant.getUTCDate() - durationDays - 1);
  const occurrenceDates = rule
    ? occurrenceDatesInWindow(startDate, rule, utcDateKey(firstRelevant), todayIsoInZone(zone, timeMax))
    : [startDate];
  const periods: BusyPeriod[] = [];

  for (const occurrenceDate of occurrenceDates) {
    const allDay = Boolean(blocked.all_day || !blocked.start_time);
    const occurrenceEndDate = utcNoon(occurrenceDate);
    occurrenceEndDate.setUTCDate(occurrenceEndDate.getUTCDate() + durationDays + (allDay ? 1 : 0));
    const occurrenceEndKey = utcDateKey(occurrenceEndDate);
    const periodStart = parseEventDateTime(occurrenceDate, allDay ? null : blocked.start_time, zone);
    const periodEnd = allDay
      ? parseEventDateTime(occurrenceEndKey, null, zone)
      : parseEventDateTime(occurrenceEndKey, blocked.end_time || blocked.start_time, zone);

    if (periodStart < timeMax && periodEnd > timeMin) {
      periods.push({
        start: periodStart,
        end: periodEnd,
        type: 'blocked',
        title: blocked.title || 'Blocked',
        eventId: blocked.id,
        ownerId,
        ownerType: 'coach',
      });
    }
  }

  return periods;
}

/**
 * Meeting-day code → weekday index (0 = Sunday). golf_player_classes.days holds
 * the SHORT codes the class UI writes ('M', 'T', 'W', 'Th', 'F', 'Sa', 'Su') —
 * matching getDayOfWeek in calendar-sync, where 'T' is Tuesday and 'Th' is
 * Thursday. Full names are accepted too because older/imported rows used them.
 * A bare 'S' is ambiguous (Saturday or Sunday) and is deliberately unmapped.
 */
const DAY_CODE_TO_INDEX: Record<string, number> = {
  su: 0, sun: 0, sunday: 0,
  m: 1, mo: 1, mon: 1, monday: 1,
  t: 2, tu: 2, tue: 2, tues: 2, tuesday: 2,
  w: 3, we: 3, wed: 3, wednesday: 3,
  th: 4, thu: 4, thur: 4, thurs: 4, r: 4, thursday: 4,
  f: 5, fr: 5, fri: 5, friday: 5,
  sa: 6, sat: 6, saturday: 6,
};

/** The walk's own calendar day: it steps in the runtime's zone, as its `getDay` does. */
const calendarDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function weekdayIndex(dayCode: string): number | null {
  return DAY_CODE_TO_INDEX[dayCode.trim().toLowerCase()] ?? null;
}

/**
 * Expand a recurring class schedule into individual busy periods.
 *
 * ONLY used for a class with no synced calendar occurrences — a synced class
 * already contributed its real rows. Clamped to the class's own term where one
 * is readable, so a weekly rule does not mark a player busy every Monday
 * forever including over the summer. Where the term is NOT readable it still
 * expands across the caller's query window — see the note at the clamp below
 * for why refusing was worse than guessing here.
 */
function expandRecurringClass(
  cls: GolfPlayerClass,
  timeMin: Date,
  timeMax: Date,
  /** IANA zone the class's wall-clock times are written in — the team's.
   *  Null falls back to the runtime zone, which is right in a browser and
   *  wrong (UTC) on Vercel; see setTimeOnDate. */
  timeZone: string | null,
  /** The team's saved terms and breaks; without any, the usual window for the class's semester. */
  teamDates: TeamClassDates = NO_TEAM_DATES,
): BusyPeriod[] {
  const periods: BusyPeriod[] = [];

  if (!cls.days || cls.days.length === 0 || !cls.start_time || !cls.end_time) {
    return periods;
  }

  const daysOfWeek = new Set(
    cls.days.map(weekdayIndex).filter((d): d is number => d !== null)
  );
  if (daysOfWeek.size === 0) return periods;

  // A readable term clamps the walk. An unreadable one does NOT abort it.
  //
  // This used to `return periods` when the semester could not be read, on
  // the reasoning that expanding without a term is a guess. The measurement
  // that reasoning was missing: ALL 43 golf_player_classes rows in production
  // have `semester = NULL`, so the early return fired every single time and
  // class-conflict detection was dead platform-wide — "find a time" happily
  // scheduled a coach on top of every player's lecture, silently.
  //
  // Expanding is not unbounded: `timeMin`/`timeMax` are the caller's own query
  // window (a week, a month), so the worst case is a class that ended last term
  // still reading as busy — a visible, correctable wrong answer. Refusing to
  // expand is an invisible one, and on a scheduling surface a missed conflict
  // is the more expensive of the two. Rows written from now on carry a real
  // semester (both save paths persist it), so this fallback shrinks over time.
  const term = classWindow(cls.semester, teamDates);
  const termStart = term ? new Date(`${term.start}T00:00:00`) : timeMin;
  const termEnd = term ? new Date(`${term.end}T23:59:59`) : timeMax;
  const current = new Date(Math.max(timeMin.getTime(), termStart.getTime()));
  const until = new Date(Math.min(timeMax.getTime(), termEnd.getTime()));

  while (current <= until) {
    if (daysOfWeek.has(current.getDay()) && !inBreak(calendarDay(current), teamDates.breaks)) {
      const start = setTimeOnDate(current, cls.start_time, timeZone);
      const end = setTimeOnDate(current, cls.end_time, timeZone);
      // The walk starts on a partial first day, so a meeting can fall before
      // the window opens — keep only occurrences that actually overlap it.
      if (end > timeMin && start < timeMax) {
        periods.push({
          start,
          end,
          type: 'class',
          title: cls.class_name,
          ownerId: undefined,
        });
      }
    }

    current.setDate(current.getDate() + 1);
  }

  return periods;
}

/**
 * Set a specific time on a date
 * @param date - Base date
 * @param time - Time string in HH:MM format
 */
function setTimeOnDate(date: Date, time: string, timeZone?: string | null): Date {
  // Delegates to the shared zone helper. `setHours` alone resolves in the
  // RUNTIME's zone, which on Vercel is UTC — a 09:05 class became a busy block
  // at 09:05 UTC (05:05 America/New_York, four hours early), so "find a time"
  // reported the real class hour as free and let a coach book practice over it.
  return wallClockInZone(date, time, timeZone);
}

/**
 * Merge overlapping busy periods
 * Simplifies the schedule by combining adjacent/overlapping blocks
 */
function mergeOverlappingPeriods(periods: BusyPeriod[]): BusyPeriod[] {
  if (periods.length === 0) return [];

  // Sort by start time
  const sorted = [...periods].sort((a, b) => a.start.getTime() - b.start.getTime());

  const first = sorted[0]!;
  const merged: BusyPeriod[] = [{ ...first }];

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i]!;
    const last = merged[merged.length - 1]!;

    if (current.start <= last.end) {
      // Overlapping - extend the last period
      last.end = new Date(Math.max(last.end.getTime(), current.end.getTime()));
      // Combine titles if different
      if (current.title && last.title !== current.title) {
        last.title = `${last.title} / ${current.title}`;
      }
    } else {
      // Non-overlapping - add as new period
      merged.push({ ...current });
    }
  }

  return merged;
}

/**
 * Generate all possible time slots within a date range and working hours
 * @param dateRange - Start and end dates
 * @param duration - Slot duration in minutes
 * @param workingHours - Valid hours (e.g., 7 AM to 7 PM)
 */
function generateTimeSlots(
  dateRange: { start: Date; end: Date },
  duration: number,
  workingHours: WorkingHours,
  /** IANA zone `workingHours` is expressed in — the team's. */
  timeZone: string
): TimeSlot[] {
  const slots: TimeSlot[] = [];

  const currentDate = new Date(dateRange.start);
  currentDate.setHours(0, 0, 0, 0);

  while (currentDate <= dateRange.end) {
    // Generate slots for this day within working hours
    for (let hour = workingHours.start; hour < workingHours.end; hour++) {
      // Only add if the slot ENDS within working hours. Compared as minutes
      // rather than by reading `slotEnd.getHours()`: the old check answered in
      // the runtime zone, and a slot running to midnight read as hour 0, which
      // is <= 19 and so was wrongly kept.
      if (hour * 60 + duration > workingHours.end * 60) continue;

      // "07:00" means 07:00 to the COACH. `setHours` meant 07:00 to whatever
      // machine happened to run this — UTC on Vercel, so the working day was
      // offered as 03:00-15:00 Eastern.
      const slotStart = wallClockInZone(
        currentDate,
        `${String(hour).padStart(2, '0')}:00`,
        timeZone
      );
      const slotEnd = new Date(slotStart.getTime() + duration * 60_000);

      slots.push({ start: slotStart, end: slotEnd });
    }

    // Move to next day
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return slots;
}

/**
 * Check if a time slot overlaps with any busy period
 */
function overlapsWithAny(slot: TimeSlot, busyPeriods: BusyPeriod[]): boolean {
  return busyPeriods.some(period => periodsOverlap(slot, period));
}

/**
 * Check if two time periods overlap
 */
export function periodsOverlap(
  a: { start: Date; end: Date },
  b: { start: Date; end: Date }
): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * The Sunday-to-Saturday window around `date`, read in `timeZone`.
 *
 * `getStartOfWeek`/`getEndOfWeek` below answer in the RUNTIME's calendar, which
 * on Vercel is UTC. `checkEventConflicts` resolves the attendees' team zone and
 * then called them directly, so the zone it had just looked up governed the
 * hour-of-day inside `generateTimeSlots` and nothing else — the WEEK being
 * searched was still the server's.
 *
 * That is not a few hours of drift. An Eastern coach proposing Saturday 21:00
 * is proposing at 01:00 UTC on Sunday, so the UTC weekday is 0 and the window
 * snapped forward a full week:
 *
 *     expected  2026-08-09 .. 2026-08-15   (the coach's week)
 *     received  2026-08-16 .. 2026-08-22   (the week that has not started)
 *
 * The rest of that Saturday and the six days before it were never considered.
 *
 * `zonedMidnight` is the existing answer: it returns a locally-CONSTRUCTED Date
 * whose runtime getters reproduce the target zone's calendar triple, so
 * `getDay()` below becomes the team's weekday. Everything downstream —
 * `generateTimeSlots`'s day cursor, `wallClockInZone`'s date key — already reads
 * through local getters, so the corrected triple carries through on any runtime
 * rather than only on a UTC one.
 */
export function getWeekWindowInZone(
  date: Date,
  timeZone: string | null | undefined,
): { start: Date; end: Date } {
  const anchor = zonedMidnight(date.toISOString(), timeZone);
  return { start: getStartOfWeek(anchor), end: getEndOfWeek(anchor) };
}

/**
 * Get start of week (Sunday) for a given date.
 *
 * READS THE RUNTIME'S CALENDAR. Feed it a zone-anchored Date — see
 * `getWeekWindowInZone` above, which is what any zone-sensitive caller wants.
 */
export function getStartOfWeek(date: Date): Date {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() - day);
  result.setHours(0, 0, 0, 0);
  return result;
}

/**
 * Get end of week (Saturday) for a given date.
 *
 * Same runtime-calendar caveat as `getStartOfWeek`.
 */
export function getEndOfWeek(date: Date): Date {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() + (6 - day));
  result.setHours(23, 59, 59, 999);
  return result;
}
