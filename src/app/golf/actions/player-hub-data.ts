'use server';

/**
 * ============================================================================
 * getPlayerHubSummaryData — extracted for the WAVE W2 nav consolidation.
 * ----------------------------------------------------------------------------
 * Previously this query set lived inline in dashboard/hub/page.tsx (the
 * standalone player "Hub" front door). The Target IA (PRODUCTION_READINESS_
 * MISSION_2026-07-09.md) merges the Hub INTO the Dashboard — the player gets
 * ONE home instead of two — so the same triage data (tasks / RSVP events /
 * announcements / upcoming trips; the top CoachHelm signal was dropped on
 * 15 Nov 2026, DF-P-02, since nothing drew it and reading it recorded it) is now fetched
 * by the Dashboard route and rendered as a section there. /dashboard/hub
 * itself becomes a server-redirect to /golf/dashboard (see that route).
 *
 * The query logic below is VERBATIM from the former hub/page.tsx — only the
 * shape of the return value changed (one object instead of a page render).
 * ========================================================================== */

import { createClient } from '@/lib/supabase/server';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import { getPlayerHubAnnouncements } from '@/app/golf/actions/player-notifications';
import type { TripData, PlayerTask, EventInvite } from '@/lib/golf/player-hub-types';
import type { GolfAnnouncementMeta } from '@/lib/types/golf';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { isGolfTaskOverdueInZone } from '@/lib/golf/task-overdue';
import { parsePlayerHubEvents } from '@/lib/golf/player-hub-events';
import { seasonStartDate } from '@/lib/coachhelm/v3/chat/season-rule';
import { filterMeetingsForPlayer } from '@/lib/calendar/meeting-invites';

/**
 * The team's trips this player isn't on, by name, place and dates: all the hub shows of them (team-hub-29). Their own are
 * worth showing without these, so a failed read is logged and answers null, and the caller leaves them out. Until
 * 20261223080200 is applied the function isn't there and the player's trips read still answers every trip.
 */
async function teamTripsElsewhere(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string, playerId: string): Promise<TripData[] | null> {
  type Brief = Pick<TripData, 'id' | 'return_date'> & { event_id: string | null; event_name: string | null; destination: string | null; departure_date: string | null };
  // Not in the generated types until the migration is applied.
  const call = supabase as unknown as { rpc: (name: string, args: { p_team_id: string }) => PromiseLike<{ data: Brief[] | null; error: { code?: string } | null }> };
  const { data, error } = await call.rpc('golf_team_trips_in_brief', { p_team_id: teamId });
  if (error) {
    if (error.code !== 'PGRST202' && error.code !== '42883') {
      await logServerError(
        `[getPlayerHubSummaryData] the team's other trips failed to load; the player sees their own: ${describeError(error)}`,
        { action: 'playerHub.summary', featureArea: 'player_hub', playerId, teamId },
        'warning',
      );
    }
    return null;
  }
  return (Array.isArray(data) ? data : []).map((t) => ({
    id: t.id,
    event_id: t.event_id,
    event_name: t.event_name || '',
    destination: t.destination || '',
    transportation_type: 'bus',
    departure_date: t.departure_date || '',
    departure_time: null,
    departure_location: null,
    return_date: t.return_date,
    return_time: null,
    hotel_name: null,
    hotel_address: null,
    hotel_phone: null,
    hotel_confirmation: null,
    uniform_requirements: null,
    gear_list: null,
    room_assignments: null,
    notes: null,
    flight_info: null,
    elsewhere: true,
  }));
}

/** Matches `dashboard-data.ts:292` — the team zone used when none is stored. */
const DEFAULT_TEAM_TIME_ZONE = 'America/New_York';

export interface PlayerHubSummaryData {
  /**
   * Which of the three reads failed (GAP-H-03, 15 Nov 2026). Each fails on its own, its list left empty, so a failed travel
   * read never blanks the replies or the tasks. A caller draws a failed leg as "didn't load", never as an empty list.
   */
  failed: { events: boolean; travel: boolean; tasks: boolean };
  trips: TripData[];
  tasks: PlayerTask[];
  events: EventInvite[];
  announcements: GolfAnnouncementMeta[];
  announcementsLoadError: boolean;
}

/** Whether a task expects the player to submit a file (see hub/page.tsx history). */
function taskRequiresUpload(taskType: string | null, category: string | null): boolean {
  const haystack = `${taskType ?? ''} ${category ?? ''}`.toLowerCase();
  return /upload|submission|submit|video|film|recording|photo/.test(haystack);
}

/**
 * Fetch the player's triage data (tasks / RSVP events / announcements /
 * upcoming trips) for a resolved team + player. Returns honest
 * empty arrays on a genuinely-empty team, never fabricated data; a real
 * DB/network failure of the events, travel or tasks read is reported in
 * `failed`, one leg at a time (GAP-H-03), so the hub says which part didn't
 * load and keeps the others. It throws only when it cannot run at all.
 */
async function getPlayerHubSummaryDataImpl(
  teamId: string,
  playerId: string,
): Promise<PlayerHubSummaryData> {
  const supabase = await createClient();

  // Both ids are caller-supplied and, until now, nothing here checked either —
  // this `'use server'` export had no auth of any kind. The real caller
  // (dashboard/page.tsx) passes server-resolved values, but the browser can
  // POST this action with any pair of uuids.
  //
  // Every read below runs on the RLS-scoped client, so today RLS is what keeps
  // another team's travel itineraries and announcements out of the response.
  // That is exactly the assumption that failed on 2026-08-19 in
  // goals_coach_create — a policy authored twice and never applied in prod — so
  // it does not get to be the only thing standing here either.
  //
  // Allowed: the player asking about themselves, or a coach who staffs the team.
  // Refusal THROWS rather than returning an empty hub, deliberately. This
  // shape has no error field, so a denied caller returning `{trips: [], ...}`
  // would be indistinguishable from a real player on a genuinely quiet team —
  // the same "honest empty vs. silent failure" confusion
  // player-hub-read-failure.test.ts already guards elsewhere in this file.
  // Throwing matches this function's documented contract above and surfaces
  // through the route's error boundary. Both real callers pass server-resolved
  // ids, so a throw here means a bug or an attack, never normal traffic.
  const session = await getGolfSessionProfile();
  if (!session) {
    throw new Error('Unauthorized: no golf session');
  }

  const viewerIsPlayer = session.player?.id === playerId;
  let authorized = viewerIsPlayer;

  if (!authorized && session.coach) {
    authorized = await validateCoachTeamAccess(
      supabase,
      session.coach.id,
      teamId,
      session.coach.organization_id,
    );
  }

  if (!authorized) {
    throw new Error('Unauthorized: not this player, and not a coach of this team');
  }

  const eventSince = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  // This season's trips, and never less than four months of them, so a new season doesn't empty the list.
  const lastFourMonths = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const seasonStart = seasonStartDate(new Date(), 'UTC');
  const tripsSince = seasonStart < lastFourMonths ? seasonStart : lastFourMonths;

  // No CoachHelm insight is read here (prod launch-readiness 2026-11-15, DF-P-02): `getTopInsightForPlayer` records what it returns as
  // shown (`hub_signal`), and no screen draws it, so every Team Hub open counted a read nobody saw.
  const [teamZoneResult, tripsResult, tasksRaw, eventsResult, announcementsResult, tripsElsewhere] = await Promise.all([
    // Read for the task-overdue comparison below, not for display. This is a
    // server action, so its ambient clock is the deploy's zone (UTC on Vercel);
    // "overdue" is a claim about the team's wall-clock day. Same resolution and
    // same default as `dashboard-data.ts:292`.
    supabase.from('golf_teams').select('timezone').eq('id', teamId).maybeSingle(),

    supabase
      .from('golf_travel_itineraries')
      .select(
        'id, event_id, event_name, destination, transportation_type, departure_date, departure_time, departure_location, return_date, return_time, hotel_name, hotel_address, hotel_phone, hotel_confirmation, uniform_requirements, gear_list, room_assignments, notes, flight_info',
      )
      .eq('team_id', teamId)
      .gte('departure_date', tripsSince)
      .order('departure_date', { ascending: true })
      .limit(100),

    supabase.from('golf_task_assignments').select('task_id, status, completed_at').eq('player_id', playerId),

    // Typed by the generated Functions entry, which returns Json: the rows are checked by parsePlayerHubEvents below.
    supabase.rpc('get_player_hub_events', {
      p_team_id: teamId,
      p_player_id: playerId,
      p_since: eventSince,
    }),

    getPlayerHubAnnouncements(teamId, playerId),

    // A coach's trips read answers every trip of the team; a player's answers only their own (20261223080200).
    viewerIsPlayer ? teamTripsElsewhere(supabase, teamId, playerId) : Promise.resolve([]),
  ]);

  // The docstring above states the intended contract: a genuinely empty team
  // returns empty arrays, and a real DB/network failure is never passed off as
  // one (each leg below names its own failure in `failed`, GAP-H-03).
  //
  // That contract was never actually met. supabase-js RESOLVES database errors
  // as `{ data: null, error }` — it does not throw — so all three of these legs
  // turned a failed read into an empty one and the boundary never fired. A
  // player whose events read failed saw "no upcoming events", including
  // MANDATORY ones, and could no-show a team departure; a failed trips read hid
  // the itinerary with the bus time on it.
  //
  // The announcements leg two lines below already had this right (it sets
  // announcementsLoadError from `.success`), which is what makes the other
  // three an oversight rather than a decision.
  // teamZoneResult is deliberately NOT in the throw list below. A failed
  // timezone read degrades to the same default an unset column already gets;
  // blanking the whole hub over it would trade a possible one-day overdue slip
  // for a player who cannot see the bus time at all.
  //
  // "Degrade" still has to be a DECISION, not a dropped `error`. Saying so in a
  // comment is what `helm/no-unchecked-supabase-error` exists to stop being
  // enough — this leg went in unbound and pushed the ratchet 1059 -> 1060,
  // failing CI on main. Log it, then carry on with the default.
  if (teamZoneResult.error) {
    void logServerError(
      `[getPlayerHubSummaryData] team timezone read failed; task-overdue falls back to ${DEFAULT_TEAM_TIME_ZONE}: ${describeError(teamZoneResult.error)}`,
      { action: 'playerHub.summary', featureArea: 'player_hub', playerId, teamId },
      'warning',
    );
  }

  // A result that is not the documented array of events is a failed read too, never an empty hub.
  const parsedEvents = eventsResult.error ? null : parsePlayerHubEvents(eventsResult.data);
  const eventsShapeError = parsedEvents && !parsedEvents.ok ? new Error(`unexpected get_player_hub_events shape: ${parsedEvents.reason}`) : null;

  // GAP-H-03 (15 Nov 2026): each leg fails on its own. The first failed leg used to throw the whole summary, so a failed
  // travel read blanked the replies, the week and the tasks as well. A failed leg is logged and named in `failed`, its
  // list left empty for the caller to draw as "didn't load", never as "none".
  const legErrors = [
    ['events', eventsResult.error ?? eventsShapeError],
    ['travel', tripsResult.error],
    ['tasks', tasksRaw.error],
  ] as const;
  const failed = { events: false, travel: false, tasks: false };
  for (const [leg, error] of legErrors) {
    if (!error) continue;
    failed[leg] = true;
    await logServerError(
      `[getPlayerHubSummaryData] ${leg} read failed — refusing to render an empty hub: ${describeError(error)}`,
      { action: 'playerHub.summary', featureArea: 'player_hub', playerId, teamId },
    );
  }

  const trips: TripData[] = (tripsResult.data || []).map((item) => ({
    id: item.id,
    event_id: item.event_id,
    event_name: item.event_name || '',
    destination: item.destination || '',
    transportation_type: (item.transportation_type as TripData['transportation_type']) || 'bus',
    departure_date: item.departure_date || '',
    departure_time: item.departure_time,
    departure_location: item.departure_location,
    return_date: item.return_date,
    return_time: item.return_time,
    hotel_name: item.hotel_name,
    hotel_address: item.hotel_address,
    hotel_phone: item.hotel_phone,
    hotel_confirmation: item.hotel_confirmation,
    uniform_requirements: item.uniform_requirements,
    gear_list: Array.isArray(item.gear_list) ? item.gear_list.join(', ') : (item.gear_list as string | null),
    room_assignments:
      typeof item.room_assignments === 'string'
        ? item.room_assignments
        : item.room_assignments &&
            typeof item.room_assignments === 'object' &&
            !Array.isArray(item.room_assignments) &&
            'text' in item.room_assignments
          ? String(item.room_assignments.text)
          : item.room_assignments
            ? JSON.stringify(item.room_assignments)
            : null,
    notes: item.notes,
    flight_info:
      typeof item.flight_info === 'string'
        ? item.flight_info
        : item.flight_info &&
            typeof item.flight_info === 'object' &&
            !Array.isArray(item.flight_info) &&
            'text' in item.flight_info
          ? String(item.flight_info.text)
          : item.flight_info
            ? JSON.stringify(item.flight_info)
            : null,
  }));
  if (!failed.travel) {
    const own = new Set(trips.map((t) => t.id));
    trips.push(...(tripsElsewhere ?? []).filter((t) => !own.has(t.id) && t.departure_date >= tripsSince));
    trips.sort((a, b) => a.departure_date.localeCompare(b.departure_date));
  }

  const rawAssignments = tasksRaw.data ?? [];
  const assignmentMap = new Map(rawAssignments.map((a) => [a.task_id, a]));
  const taskIds = [...new Set(rawAssignments.map((a) => a.task_id))];

  const teamTimeZone = teamZoneResult.data?.timezone || DEFAULT_TEAM_TIME_ZONE;

  let tasks: PlayerTask[] = [];
  if (taskIds.length > 0 && !failed.tasks) {
    const { data: taskDetails, error: taskDetailsError } = await supabase
      .from('golf_tasks')
      .select('id, title, description, due_date, category, task_type')
      .in('id', taskIds)
      .eq('team_id', teamId)
      .order('due_date', { ascending: true, nullsFirst: false });
    // The assignments read is guarded above; a failed details read drew the same empty task list. It fails the tasks leg alone.
    if (taskDetailsError) {
      failed.tasks = true;
      await logServerError(`[getPlayerHubSummaryData] task details read failed — refusing to render an empty hub: ${describeError(taskDetailsError)}`, {
        action: 'playerHub.summary',
        featureArea: 'player_hub',
        playerId,
        teamId,
      });
    }

    tasks = (taskDetails || []).map((t) => {
      const assignment = assignmentMap.get(t.id);
      const isCompleted = assignment?.status === 'completed';
      const completedAt = assignment?.completed_at || null;
      // `new Date('2026-08-17')` is UTC MIDNIGHT, so against a UTC server clock
      // this read TRUE from the moment UTC rolled over — i.e. from ~8pm the
      // EVENING BEFORE for an Eastern team, and then for the whole of the day
      // the task was actually due. Measured wrong in all four sampled hours.
      const isOverdue = !isCompleted && isGolfTaskOverdueInZone(t.due_date, teamTimeZone);
      return {
        id: t.id,
        title: t.title,
        description: t.description,
        due_date: t.due_date,
        category: t.category || null,
        requires_upload: taskRequiresUpload(t.task_type, t.category),
        status: isCompleted ? 'completed' : isOverdue ? 'overdue' : 'pending',
        completed_at: completedAt,
      };
    });
  }

  // get_player_hub_events is SECURITY DEFINER and lists every team event,
  // meetings included, until the held migration 20261018120000 re-creates it.
  // A player sees a meeting only when they are invited to it (their own
  // attendance row; meeting-visibility.ts); a failed invite read hides every
  // meeting. A coach's call is unchanged.
  const hubRows = parsedEvents?.ok ? parsedEvents.rows : [];
  const visibleRows = viewerIsPlayer
    ? await filterMeetingsForPlayer(supabase, hubRows, playerId, {
        action: 'playerHub.summary.meetingInvites',
        featureArea: 'player_hub',
      })
    : hubRows;

  const events: EventInvite[] = visibleRows.map((e) => ({
    id: e.id,
    event_id: e.event_id,
    title: e.title,
    event_type: e.event_type,
    start_time: e.start_time,
    end_time: e.end_time,
    location: e.location,
    is_mandatory: Boolean(e.is_mandatory),
    rsvp_status: e.rsvp_status ?? null,
    going_count: e.going_count ?? 0,
    maybe_count: e.maybe_count ?? 0,
  }));

  const announcements = announcementsResult.success ? (announcementsResult.data ?? []) : [];
  const announcementsLoadError = !announcementsResult.success;

  return { trips, tasks, events, announcements, announcementsLoadError, failed };
}

const observedGetPlayerHubSummaryData = withAdminObserved(
  'getPlayerHubSummaryData',
  { sport: 'golf', feature: 'notifications' },
  getPlayerHubSummaryDataImpl,
);

export async function getPlayerHubSummaryData(
  teamId: string,
  playerId: string,
): Promise<PlayerHubSummaryData> {
  return observedGetPlayerHubSummaryData(teamId, playerId);
}
