import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { heldTable } from '@/lib/supabase/held-table';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { getAnnouncementsWithMeta } from '@/app/golf/actions/announcements';
import { getDocuments } from '@/app/golf/actions/documents';
import { getPlayerHubSummaryData } from '@/app/golf/actions/player-hub-data';
import { getPlayerHubAnnouncements } from '@/app/golf/actions/player-notifications';
import { getUnifiedNotifications } from '@/app/golf/actions/unified-notifications';
import { forTeam } from '@/app/golf/actions/unified-notifications-model';
import { isGolfTaskOverdueInZone } from '@/lib/golf/task-overdue';
import { isSafeInternalPath } from '@/lib/utils/safe-redirect';
import type { GolfAnnouncementMeta } from '@/lib/types/golf';
import { loadOwedAcks, type ChOwedAck } from './owed-acks';
import { chLogServer } from '../lib/track-server';
import { rsvpOf } from './calendar';
import { homeClock } from './home-clock';
import { currentSeasonLabel, fullName, loadSeasonRounds, seasonStartDate } from './season';
import { loadHubRounds } from './hub-rounds';
import { HUB_ROUNDS_FAILED, type ChHubRounds } from './hub-rounds-shape';
import { roundsForFigures } from './figure-window';
import { isoDay } from '../lib/dates';
import { byLastName } from '../lib/name-order';
import { tripBack, tripLeaves } from './home-trips';

/**
 * Team Hub (Clubhouse; docs/clubhouse/phone/team-hub.md). One server read for
 * either role, final data on first paint. Every section carries its own error
 * flag: a failed read renders a notice in that section, never an empty panel,
 * and never takes the page down. The player's reads go through the same
 * aggregate the player hub always used (getPlayerHubSummaryData), so the two
 * can't drift; the coach's are the team-wide reads the coach pages use.
 */

export type ChHubRole = 'coach' | 'player';
export type ChRsvp = 'accepted' | 'tentative' | 'declined' | 'pending';

export interface ChHubRsvp {
  eventId: string;
  title: string;
  /** Team-local YYYY-MM-DD. */
  date: string;
  /** "Wed" */
  weekday: string;
  day: number;
  /** "3:30 PM · Finley GC" */
  meta: string;
  mandatory: boolean;
  /** Player: their reply (pending until they answer). */
  mine: ChRsvp | null;
  /** Coach: replies so far; null when the replies didn't load. */
  counts: { going: number; maybe: number; no: number; none: number } | null;
}

export type ChHubUrgency = 'low' | 'normal' | 'high' | 'urgent';

export interface ChHubAnnouncement {
  id: string;
  title: string;
  body: string;
  /** Kept as posted: an edit sends it back unchanged (updateAnnouncement requires one; Clubhouse's composer has no control for it). */
  urgency: ChHubUrgency;
  by: string;
  byRole: string | null;
  /** "Today 2:28 PM", "Yesterday", "Oct 9" */
  when: string;
  createdAt: string;
  needAck: boolean;
  /** Player: whether they've acknowledged. */
  acked: boolean;
  /** Coach: acknowledged (or read) out of recipients. */
  ackCount: number;
  recipients: number;
  /**
   * Coach, on a post that asks for acknowledgement: who it went to that hasn't acknowledged yet, by name (players still on
   * the roster). Null or absent when that read failed or the post asks for none: the card then shows the count alone.
   */
  notAcked?: string[] | null;
  documentCount: number;
  /** Attachments whose file was deleted after it was posted (the post says so, instead of losing them without a word). */
  removedFiles?: number;
  /** When its words last changed after posting ("Today 3:10 PM"); null when they never did. */
  edited?: string | null;
}

export interface ChHubTrip {
  id: string;
  name: string;
  destination: string | null;
  /** "Mon 3 – Wed 5 Nov" */
  dates: string;
  departDate: string | null;
  /** "Mon · 12:00 PM" */
  depart: string | null;
  /** The departure time as saved (HH:MM), for Edit; `depart` is the same time in words. */
  departTime: string | null;
  from: string | null;
  /** "Wed · 5:00 PM" */
  back: string | null;
  /** The return day (YYYY-MM-DD) and time (HH:MM) as saved, for Edit; `back` is the same in words. */
  returnDate: string | null;
  returnTime: string | null;
  hotel: string | null;
  hotelAddress?: string | null;
  hotelPhone?: string | null;
  transport: string | null;
  notes: string | null;
  uniform: string | null;
  gear: string | null;
  rooms: string | null;
  flight: string | null;
  eventId: string | null;
  /**
   * The whole team travels: the coach chose it, or the trip has no calendar event and nobody was ever chosen. False or
   * left out when the trip has a list, or when who travels is unknown.
   */
  wholeTeam?: boolean;
  /** Travelers' names (coach): the trip's own list, or its event's invitees until it has one; null when unknown. */
  travelers: string[] | null;
  /** The same travelers' golf_players ids (coach): the "<trip> travelers" audience. */
  travelerIds: string[] | null;
  travelerCount: number | null;
  /** Coach: invited players who answered that they can't go, by name; null when replies didn't load. Never counted as traveling. */
  cantGo?: string[] | null;
  /** Player: on the trip. Null when that couldn't be read. */
  mine: boolean | null;
  upcoming: boolean;
  /** Whole days from today (the team's zone) to departure, 0 on the day; null once it has left or with no date. */
  inDays?: number | null;
  /** Calendar days until it leaves, in the team's zone (1 is tomorrow); null once it has left. */
  toGo?: number | null;
  /** Where the trip stands on the team's clock: not left yet, on the road, or over. Null with no dates. */
  phase?: ChTripPhase | null;
  /** On the road, a trip of more than one day: which day it is, out of how many. */
  dayOf?: [number, number] | null;
  /** The team's events on the trip's own dates, the past days too, in order. Null when they didn't load. */
  plan?: ChHubTripPlanEvent[] | null;
  /** Coach: money is recorded against the trip, so deleting it deletes that too. Null when that couldn't be read. */
  costs?: boolean | null;
}

export type ChTripPhase = 'before' | 'away' | 'past';

export interface ChHubTripPlanEvent {
  id: string;
  title: string;
  /** The day it starts (YYYY-MM-DD), in the team's zone */
  date: string;
  /** "Mon Nov 3" */
  label: string;
  /** "8:10 AM"; null for an all-day event */
  time: string | null;
  /** The last day of an event that runs over several, "Wed Nov 5" */
  through: string | null;
  location: string | null;
}

export interface ChHubTripEvent {
  id: string;
  title: string;
  /** YYYY-MM-DD, in the team's zone */
  date: string;
  /** The last day the event runs (YYYY-MM-DD, inclusive); the trip's dates start from its span until the coach types their own. */
  endDate: string;
  /** "Mon Nov 3" */
  label: string;
  /** A tournament: the sheet starts on the next one that has no trip yet. */
  tournament?: boolean;
  location: string | null;
  /** Who is on the event and hasn't said they can't go (golf_players ids), the same people the trip counts as traveling. */
  invited: string[] | null;
}

export interface ChHubTask {
  id: string;
  title: string;
  category: string | null;
  /** What the coach wrote, whole. */
  description: string | null;
  dueDate: string | null;
  /** "Fri, Oct 17", "Tomorrow", "Today" */
  due: string | null;
  status: 'pending' | 'overdue' | 'completed';
  /** Player: the day they finished it, "Dec 18" (`at` orders the finished ones); null when it isn't known. */
  finished?: { on: string; at: string } | null;
  /** Coach: completed out of assigned, over today's roster. `[0, 0]` when no one it was given to is on the team any more; null when that didn't load. */
  done: [number, number] | null;
  /** Coach: who on today's roster has it, and whether they finished (Edit task). Absent when that didn't load. */
  given?: Array<{ id: string; done: boolean }>;
}

export interface ChHubFile {
  id: string;
  title: string;
  /** "PDF" */
  type: string;
  /** "84 KB" */
  size: string | null;
  /** "Oct 10" */
  date: string | null;
  /** When `date` is, as stored (updated, else created): Home's Files tile lists the newest across every folder by it (GAP-H-14). */
  at?: string | null;
  /** Players can open it (`is_public`). A coach-only file is not offered in New announcement: the players it goes to couldn't open it (Q-83). */
  isPublic: boolean;
  /** A practice plan's row (held 010400): opens the plan page, deletes the plan. Absent for a file. */
  planId?: string | null;
}

export interface ChHubUpdate {
  id: string;
  title: string;
  body: string | null;
  /** Only a link inside GolfHelm, as the bell follows it (isSafeInternalPath); anything else shows as plain text. */
  href: string | null;
  when: string;
  unread: boolean;
  /** Which feed the row came from, so opening it marks that row read (markNotificationRead), as the bell does. */
  source?: 'notifications' | 'golf_calendar_notifications';
}

/** One event on Home's week strip: any team event this week (a player's meetings only when invited; no classes). */
export interface ChHubWeekEvent {
  /** The calendar event's id: the same id an RSVP row carries, so the strip and the replies agree. */
  id: string;
  title: string;
  /** "3:30 PM", or "All day". */
  time: string;
  place: string | null;
  /** golf_events.event_type ("tournament", "practice", …). */
  kind: string;
  /** On now, or finished, when the page was read; absent while it is still to come. */
  phase?: 'now' | 'over';
}

export interface ChHubLedgerRow {
  id: string;
  name: string;
  replies: Array<{ id: string; title: string }> | null;
  posts: Array<{ id: string; title: string }> | null;
  tasks: Array<{ id: string; title: string; late: boolean }> | null;
  /** Rounds in 30 days and whether one fell in the last 14; null when rounds didn't load. */
  rounds: { n: number; recent: boolean } | null;
}

/** A day of Home's week strip: today and the six days after it, in the team's zone. */
export interface ChHubDay {
  /** YYYY-MM-DD, team-local. */
  date: string;
  weekday: string;
  day: number;
  events: ChHubWeekEvent[];
  /** The trip the team is on, leaving or coming home from that day; null when none. */
  trip: string | null;
}

export interface ChTeamHub {
  role: ChHubRole;
  teamId: string;
  teamName: string;
  season: string | null;
  viewerPlayerId: string | null;
  /** The team's active players (coach: audiences, travelers, assignees). Empty for a player. */
  players: Array<{ id: string; name: string }>;
  /** The coach's roster read failed: `players` is empty because it didn't load, not because the team has none (CH-10208). */
  playersError: boolean;
  rsvps: { rows: ChHubRsvp[]; error: boolean };
  /**
   * Coach: the team's upcoming calendar events a trip can be planned for (the trip builder's Event step), with who is
   * invited (its travelers). `invited` is null when attendance didn't load. Empty for a player.
   */
  tripEvents: { rows: ChHubTripEvent[]; error: boolean; /** How many there are when more than `rows` (the read is capped). */ total?: number | null };
  announcements: { rows: ChHubAnnouncement[]; error: boolean };
  trips: { rows: ChHubTrip[]; error: boolean };
  tasks: {
    /** This season's, and any without a date. Every count on the page reads these. */
    rows: ChHubTask[];
    /** Coach: due before August 1. Listed apart, never counted. */
    older?: ChHubTask[];
    error: boolean;
    /** How many there are when more than `rows` and `older` (the read is capped). */
    total?: number | null;
  };
  /**
   * Coach: how much the roster has played, for the head's one-line summary. Null when the rounds read failed (the line
   * leaves it out, never says "no rounds"); absent for a player.
   */
  pulse?: {
    rounds30: number;
    active14: number;
    players: number;
    /** Each active player's rounds in the 30 days, most first, and whether one fell in the last 14 (same read, no extra query). */
    byPlayer?: Array<{ id: string; name: string; rounds: number; recent: boolean }>;
  } | null;
  /**
   * Coach: Home's Waiting on, one row per active player: the replies they owe this week, the posts they haven't
   * acknowledged, their open tasks, and their rounds. A list is null when its read failed (the column says so, never
   * "none"). Absent for a player.
   */
  ledger?: ChHubLedgerRow[];
  /** Home's week strip: the team's events, today and the next six days. */
  week: { days: ChHubDay[]; error: boolean };
  documents: { folders: Array<{ name: string; files: ChHubFile[] }>; error: boolean };
  updates: { rows: ChHubUpdate[]; error: boolean };
  /** Recent rounds (RD-003): the newest completed rounds on the board; a coach's are the team's, a player's their own. */
  rounds: ChHubRounds;
}

/** The coach's task list and the trip builder's events are capped reads; each section says how many there are in all. */
export const HUB_TASK_CAP = 100;
export const HUB_TRIP_EVENT_CAP = 40;
/** A season's trips. */
const HUB_TRIP_CAP = 60;
/** Event types a team doesn't plan a trip for. */
const NOT_TRAVELED_FOR = ['practice', 'meeting'];

function log(read: string, error: unknown) {
  chLogServer('hub', read, error);
}

const TRIP_COLUMNS =
  'id, event_id, event_name, destination, transportation_type, departure_date, departure_time, departure_location, return_date, return_time, hotel_name, hotel_address, hotel_phone, gear_list, room_assignments, notes, flight_info, uniform_requirements';

type TripRow = {
  id: string;
  event_id: string | null;
  event_name: string | null;
  destination: string | null;
  transportation_type: string | null;
  departure_date: string | null;
  departure_time: string | null;
  departure_location: string | null;
  return_date: string | null;
  return_time: string | null;
  hotel_name: string | null;
  hotel_address: string | null;
  hotel_phone: string | null;
  gear_list: string[] | string | null;
  room_assignments: unknown;
  notes: string | null;
  flight_info: unknown;
  uniform_requirements: string | null;
};

/** JSON text fields (rooms, flights) as plain text: a string, `{text}`, or nothing. */
export function jsonText(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'object' && !Array.isArray(v) && 'text' in (v as Record<string, unknown>)) return String((v as Record<string, unknown>).text);
  return null;
}

/**
 * Rows a team flagged `is_test` (QA runs leave a post, a task, a file and a trip behind): never shown to a coach or a
 * player. Read by id for this team, so the shared reads (the player hub aggregate, getAnnouncementsWithMeta,
 * getDocuments) stay as Fairway reads them. A failed read hides nothing and is logged: a test row shown is better than
 * a real one missing.
 */
export type HiddenTestRows = { announcements: Set<string>; tasks: Set<string>; documents: Set<string>; trips: Set<string> };

async function hiddenTestRows(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string): Promise<HiddenTestRows> {
  const ids = async (table: 'golf_announcements' | 'golf_tasks' | 'golf_documents' | 'golf_travel_itineraries') => {
    const { data, error } = await supabase.from(table).select('id, is_test').eq('team_id', teamId).eq('is_test', true).limit(200);
    if (error) log(`testRows:${table}`, error);
    // The flag is checked again here, so an answer that ignores the filter can never hide a real row.
    return new Set((data ?? []).filter((r) => r.is_test === true).map((r) => r.id));
  };
  const [announcements, tasks, documents, trips] = await Promise.all([ids('golf_announcements'), ids('golf_tasks'), ids('golf_documents'), ids('golf_travel_itineraries')]);
  return { announcements, tasks, documents, trips };
}

const without = <T extends { id: string }>(rows: T[], hidden: Set<string>): T[] => (hidden.size ? rows.filter((r) => !hidden.has(r.id)) : rows);

/**
 * A player's posts with every post they still owe an acknowledgement (owed-acks.ts) that the aggregate's newest five of
 * the last 30 days left out, after them (they are older than all of those), so Your queue and Posts offer its Got it as
 * Messages and Home ask for it. A post the list already has is kept as listed. Null stays null (the read failed).
 */
export function withOwed(list: GolfAnnouncementMeta[] | null, owed: readonly ChOwedAck[], teamId: string): GolfAnnouncementMeta[] | null {
  if (!list) return null;
  const listed = new Set(list.map((a) => a.id));
  const older = owed
    .filter((o) => !listed.has(o.id))
    .map(
      (o): GolfAnnouncementMeta => ({
        ...o,
        team_id: teamId,
        requires_acknowledgement: true,
        has_player_acknowledged: false,
        // Columns the hub's post never reads (announcement() below); an owed post is never a test post.
        is_test: false,
        publish_at: null,
        send_email: null,
        send_push: null,
        updated_at: null,
        // A player's view carries no read receipts (announcement() drops them for a player).
        recipient_count: 0,
        acknowledged_count: 0,
        total_recipients: 0,
        task_count: 0,
        completed_task_count: 0,
      }),
    );
  return older.length ? [...list, ...older] : list;
}

/** How many notifications Team Hub reads to find this team's newest six. */
const HUB_UPDATES_PAGE = 30;

export async function loadTeamHub(input: { role: ChHubRole; teamId: string; userId: string; playerId: string | null }): Promise<ChTeamHub> {
  const supabase = await createClient();
  const now = new Date();
  // The team's clock is read in the first wave, beside the reads that don't need it (C2): only what is drawn from them does.
  const clockRead = homeClock(supabase, input.teamId, now);
  // A coach's second wave (events, tasks, trips, announcements) needs only the clock's today: it starts as soon as that is
  // known, not after the documents and the bell's notifications (F-0033).
  const coachWave = input.role === 'coach' ? clockRead.then((c) => coachSecondWave(supabase, input, now, isoDay(now, c.tz), c.tz)) : null;
  // The roster is read once (a promise, so awaiting it twice doesn't send it twice); a coach's 30-day pulse needs only it
  // and the clock, so it starts as soon as both are in, not after the second wave (F-0033).
  const rosterRead = Promise.resolve(supabase.from('golf_team_members').select('player:golf_players(id, first_name, last_name)').eq('team_id', input.teamId).eq('status', 'active'));
  const pulseRead =
    input.role === 'coach'
      ? Promise.all([clockRead, rosterRead])
          .then(([c, r]) => (r.error ? null : rosterPulse(supabase, rosterNames(r.data), isoDay(now, c.tz))))
          .catch((err: unknown) => {
            log('pulse', err);
            return null;
          })
      : null;
  // Recent rounds needs the clock (the season turns on the team's zone) and the roster, so it starts beside the pulse, not after the second wave.
  // A failed read is `error: true` on the section, never an empty list, and never fails the page.
  const roundsRead: Promise<ChHubRounds> = Promise.all([clockRead, rosterRead])
    .then(([c, r]) =>
      r.error
        ? HUB_ROUNDS_FAILED
        : loadHubRounds(supabase, {
            teamId: input.teamId,
            role: input.role,
            viewerPlayerId: input.role === 'player' ? input.playerId : null,
            roster: [...rosterNames(r.data)].map(([id, name]) => ({ id, name })),
            seasonStart: seasonStartDate(now, c.tz),
          }),
    )
    .catch((err: unknown) => {
      log('rounds', err);
      return HUB_ROUNDS_FAILED;
    });
  const [clock, teamRes, rosterRes, docsRes, updatesRes, hidden] = await Promise.all([
    clockRead,
    supabase.from('golf_teams').select('name').eq('id', input.teamId).maybeSingle(),
    rosterRead,
    // Team Hub draws practice-plan rows in their folders (folders() below), so it is the one reader that asks for them.
    getDocuments(input.teamId, { plans: true }).catch((err: unknown) => ({ data: null, error: err instanceof Error ? err.message : 'failed' })),
    // A page past the six shown: another team's items are left out below (coach audit 13 Nov 2026, §7), and this team's
    // newest six may sit under them.
    getUnifiedNotifications({ limit: HUB_UPDATES_PAGE }).catch(() => ({ success: false as const, error: 'failed' })),
    hiddenTestRows(supabase, input.teamId),
  ]);
  const { tz } = clock;
  const today = isoDay(now, tz);
  const f = formatters(tz, now);
  if (teamRes.error) log('team', teamRes.error);
  if (rosterRes.error) log('roster', rosterRes.error);
  if (docsRes.error) log('documents', docsRes.error);
  if (!updatesRes.success) log('updates', 'error' in updatesRes ? updatesRes.error : 'failed');

  const roster = rosterPlayers(rosterRes.data);
  const names = rosterNames(rosterRes.data);

  const base = {
    role: input.role,
    teamId: input.teamId,
    teamName: teamRes.data?.name ?? 'Your team',
    // Computed from 1 August in the team's zone, never the stored free text (F-0002).
    season: currentSeasonLabel(now, tz),
    viewerPlayerId: input.role === 'player' ? input.playerId : null,
    playersError: input.role === 'coach' && !!rosterRes.error,
    players: input.role === 'coach' ? roster.map((p) => ({ id: p.id, name: fullName(p) })).sort((a, b) => a.name.localeCompare(b.name)) : [],
    documents: { folders: docsRes.error ? [] : folders(without(docsRes.data ?? [], hidden.documents), f), error: !!docsRes.error },
    updates: {
      rows: updatesRes.success && updatesRes.data
        ? forTeam(updatesRes.data.items, input.teamId).slice(0, 6).map((n) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            href: isSafeInternalPath(n.action_url) ? n.action_url : null,
            when: f.ago(n.created_at),
            unread: !n.read_at,
            source: n.source,
          }))
        : [],
      error: !updatesRes.success,
    },
  };

  if (input.role === 'player') {
    const playerId = input.playerId!;
    // Your queue's posts: every post the player still owes, however old (owed-acks.ts; Home and Messages count the same).
    // The aggregate's announcements are the newest five of the last 30 days; started beside it, so it costs no wait.
    const owedRead = loadOwedAcks(supabase, { teamId: input.teamId, playerId }).catch((error: unknown) => ({ ok: false as const, error }));
    let summary: Awaited<ReturnType<typeof getPlayerHubSummaryData>> | null = null;
    try {
      summary = await getPlayerHubSummaryData(input.teamId, playerId);
    } catch (err) {
      // The aggregate throws only when it can't run at all (no session, not this player): every section it feeds says so.
      log('playerSummary', err);
    }
    // GAP-H-03: each of its three reads fails on its own (`failed`), and each section reads only its own: a failed travel
    // read leaves the replies, the week and the tasks standing (the week is the events; its trip days are the trip tile's,
    // which says travel didn't load, as the coach's week does).
    // No summary at all (the whole read threw) is every leg failed; a summary from before `failed` existed names none.
    const legs = summary ? (summary.failed ?? { events: false, travel: false, tasks: false }) : { events: true, travel: true, tasks: true };
    const anns = summary && !summary.announcementsLoadError ? summary.announcements : null;
    const annsFallback = summary ? null : await getPlayerHubAnnouncements(input.teamId, playerId).catch(() => null);
    const owed = await owedRead;
    if (!owed.ok) log('owedAcks', owed.error);
    // A failed owed read fails the posts too: the queue would otherwise say "Nothing is asked of you" over posts it
    // couldn't read (SPEC 3.2: a read that failed is never "nothing asked").
    const annList = owed.ok ? withOwed(((a) => (a ? without(a, hidden.announcements) : a))(anns ?? (annsFallback?.success ? (annsFallback.data ?? []) : null)), owed.rows, input.teamId) : null;
    if (!annList) log('announcements', 'player announcements did not load');
    // A trip is the player's when its own list has them, or the whole team travels; one with no list of its own goes by
    // its event's invitees. The aggregate's trips carry no event_id (its select leaves it out), so the link is read here,
    // for those trips only; a failed read leaves every trip unknown (C-19).
    const playerTrips = without(summary?.trips ?? [], hidden.trips);
    const playerTripIds = playerTrips.filter((t) => !t.elsewhere).map((t) => t.id);
    const [tripLinks, lists] = await Promise.all([tripEventIds(supabase, playerTripIds), tripLists(supabase, playerTripIds)]);
    const tripEvents = tripLinks ? [...new Set(tripLinks.values())] : [];
    // The aggregate lists every team event, with the player's own reply or null when they have no place on its invite
    // list (an attendance row is what invites someone, as in Calendar). Only their own are theirs to answer: a reply to
    // any other would add them to that event's list.
    const replyable = (summary?.events ?? []).filter((e) => e.event_type !== CLASS_EVENT_TYPE && e.rsvp_status != null);
    const [authors, marks, invited, closed, planned] = await Promise.all([
      authorNames(supabase, annList ?? []),
      postMarks(supabase, annList ?? []),
      tripLinks ? invitedTo(supabase, tripEvents, playerId) : Promise.resolve(null),
      // Every event shown, not only the ones to answer: which are all day is the week's to know too.
      closedReplies(supabase, (summary?.events ?? []).filter((e) => e.event_type !== CLASS_EVENT_TYPE).map((e) => e.event_id), now.getTime()),
      tripPlanRead(supabase, input.teamId, playerTrips),
    ]);
    const playerTripRows = summary
      ? playerTrips.map((t) => {
          // Its itinerary isn't theirs to read, so its name, place and dates are all there is.
          if (t.elsewhere) return trip(awayTrip({ ...(t as unknown as TripRow), event_id: t.event_id ?? null }), f, today, { travelers: null, count: null, mine: false, wholeTeam: false });
          const eventId = tripLinks?.get(t.id) ?? null;
          const by = travelBy(lists, t.id, tripLinks ? eventId : undefined);
          const mine =
            by === 'team' ? true : by === 'event' ? (invited ? invited.has(eventId!) : null) : by ? by.includes(playerId) : null;
          const row = { ...(t as unknown as TripRow), event_id: eventId };
          const who = { travelers: null, count: null, mine, wholeTeam: by === 'team' };
          // Everyone on the trip sees its days (Nick); a player who isn't gets no plan, as they get no times or hotel.
          return mine === false ? trip(awayTrip(row), f, today, who) : { ...trip(row, f, today, who), plan: tripPlan(row, planned, f) };
        })
      : [];
    return {
      ...base,
      rounds: await roundsRead,
      tripEvents: { rows: [], error: false },
      rsvps: {
        // Only events that still take a reply: respondToEvent refuses the rest, so they get no Going / Maybe / Can't.
        // An event that doesn't ask for replies is never listed (owner, 2026-10-08); when that couldn't be read, the
        // section says so rather than offering replies the coach never asked for.
        rows: replyable
          .filter((e) => !closed.error && !closed.has(e.event_id))
          .map((e) => ({
            eventId: e.event_id,
            title: e.title,
            ...f.day(e.start_time),
            meta: [closed.allDay.has(e.event_id) ? 'All day' : f.time(e.start_time), e.location].filter(Boolean).join(' · '),
            mandatory: e.is_mandatory,
            mine: (e.rsvp_status ?? 'pending') as ChRsvp,
            counts: null,
          })),
        error: legs.events || closed.error,
      },
      announcements: { rows: (annList ?? []).map((a) => announcement(a, authors, marks, f, 'player')), error: !annList },
      trips: { rows: playerTripRows, error: legs.travel },
      // The aggregate's events are the team's (a meeting only when the player is invited); classes are left out.
      week: {
        days: weekOf(
          today,
          f,
          (summary?.events ?? []).filter((e) => e.event_type !== CLASS_EVENT_TYPE).map((e) => ({ ...e, id: e.event_id, all_day: closed.allDay.has(e.event_id) })),
          playerTripRows,
        ),
        error: legs.events,
      },
      tasks: {
        rows: taskOrder(without(summary?.tasks ?? [], hidden.tasks).map((t) => ({
          id: t.id,
          title: t.title,
          category: t.category?.trim() || null,
          description: t.description?.trim() || null,
          dueDate: t.due_date,
          due: t.due_date ? f.due(t.due_date, today) : null,
          status: t.status as ChHubTask['status'],
          done: null,
          finished: t.completed_at ? { on: f.short(t.completed_at), at: t.completed_at } : null,
        }))),
        error: legs.tasks,
      },
    };
  }

  // ── Coach ──
  const [annRes, tripsRes, tasksRes, eventsRes, tripEventsRes, weekRes] = await coachWave!;
  if (weekRes.error) log('week', weekRes.error);
  if (tripEventsRes.error) log('tripEvents', tripEventsRes.error);
  if (!annRes.success) log('announcements', 'error' in annRes ? annRes.error : 'failed');
  if (tripsRes.error) log('trips', tripsRes.error);
  if (tasksRes.error) log('tasks', tasksRes.error);
  if (eventsRes.error) log('events', eventsRes.error);

  // Read newest first, so the cap drops the oldest; everything below takes them in date order.
  const trips = without((tripsRes.data ?? []) as unknown as TripRow[], hidden.trips).sort((a, b) => (a.departure_date ?? '').localeCompare(b.departure_date ?? ''));
  // Soonest due first, the undated last; the rows are put in their shown order (`taskOrder`) once their status is known.
  const tasks = without(tasksRes.data ?? [], hidden.tasks).slice().sort((a, b) => (a.due_date ?? '\uffff').localeCompare(b.due_date ?? '\uffff'));
  // A timed event leaves once it starts; an all-day one stays through its day, as long as players can still reply.
  const events = (eventsRes.data ?? []).filter((e) => Date.parse(e.start_time) + (e.all_day ? 86400000 : 0) > now.getTime());
  const tripEvents = tripEventsRes.data ?? [];
  // One attendance read for this week's events, the trips' events and the builder's events; one for task completion.
  const anns = annRes.success ? without(annRes.data ?? [], hidden.announcements) : [];
  const owedPosts = new Map<string, string[]>();
  const [lists, attendance, assignments, authors, marks, waiting, pulse, planned, costs] = await Promise.all([
    tripLists(supabase, trips.map((t) => t.id)),
    attendanceFor(
      supabase,
      [...events.map((e) => e.id), ...trips.map((t) => t.event_id).filter((id): id is string => !!id), ...tripEvents.map((e) => e.id)],
      rosterRes.error ? null : new Set(names.keys()),
    ),
    assignmentsFor(supabase, tasks.map((t) => t.id), rosterRes.error ? null : new Set(names.keys())),
    authorNames(supabase, anns),
    postMarks(supabase, anns),
    // An all-team post's audience is the roster: without it, who is left is unknown.
    rosterRes.error ? null : notAckedFor(supabase, anns.filter((a) => a.requires_acknowledgement).map((a) => a.id), names, owedPosts),
    pulseRead!,
    tripPlanRead(supabase, input.teamId, trips),
    tripCosts(supabase, trips.map((t) => t.id)),
  ]);

  // Waiting on: built from reads already made above (attendance, acknowledgements, assignments, rounds); no new query.
  const taskRows = new Map(tasks.map((t) => [t.id, t]));
  const seasonStart = seasonStartDate(now, tz);
  const inSeason = (due: string | null) => dueThisSeason(due, seasonStart);
  const taskRow = (t: (typeof tasks)[number]): ChHubTask => {
    const known = !assignments.error && !rosterRes.error;
    const a = assignments.byTask.get(t.id) ?? (known ? NO_ONE_LEFT : undefined);
    return {
      id: t.id,
      title: t.title,
      category: t.category?.trim() || null,
      description: t.description?.trim() || null,
      dueDate: t.due_date,
      due: t.due_date ? f.due(t.due_date, today) : null,
      status: taskStatus(t.due_date, a, tz),
      done: assignments.error || !a ? null : [a.done, a.total],
      ...(known ? { given: assignments.peopleByTask.get(t.id) ?? [] } : {}),
    };
  };
  const annTitles = new Map(anns.map((a) => [a.id, a.title]));
  const rounds = new Map((pulse?.byPlayer ?? []).map((p) => [p.id, p]));
  const ledger: ChHubLedgerRow[] = rosterRes.error
    ? []
    : roster
        .map((p) => ({
          id: p.id,
          name: fullName(p),
          // Which events ask for a reply, which posts ask for a sign off and which tasks are open are reads of their own: a
          // list whose own read failed is unknown, never "all square".
          replies: attendance.error || eventsRes.error
            ? null
            : events.filter((e) => (attendance.byEvent.get(e.id) ?? []).some((r) => r.player === p.id && r.status === 'pending')).map((e) => ({ id: e.id, title: e.title })),
          posts: waiting && annRes.success ? (owedPosts.get(p.id) ?? []).map((id) => ({ id, title: annTitles.get(id) ?? 'Post' })) : null,
          tasks: assignments.error || tasksRes.error
            ? null
            : (assignments.openByPlayer.get(p.id) ?? [])
                .map((id) => taskRows.get(id))
                .filter((t): t is NonNullable<typeof t> => !!t && inSeason(t.due_date))
                .map((t) => ({ id: t.id, title: t.title, late: !!t.due_date && isGolfTaskOverdueInZone(t.due_date, tz) })),
          rounds: pulse ? { n: rounds.get(p.id)?.rounds ?? 0, recent: rounds.get(p.id)?.recent ?? false } : null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

  const lastNames = new Map(roster.map((p) => [p.id, { name: fullName(p), lastName: p.last_name }]));
  const byName = (a: string, b: string) => byLastName(lastNames.get(a)!, lastNames.get(b)!);
  const tripRows = trips.map((t) => {
    // Travelers are named from the roster: without it they are unknown (null), never "0 travelers" (CH-10208).
    const by = travelBy(lists, t.id, t.event_id);
    // Replies decide only when the event's invites do: a list the coach chose stays the list.
    const on = by === 'event' && !attendance.error && !rosterRes.error ? goingTo((attendance.byEvent.get(t.event_id!) ?? []).filter((r) => names.has(r.player))) : null;
    const listed = by === 'team' ? [...names.keys()] : by === 'event' ? (on?.going ?? null) : by;
    const ids = listed && !rosterRes.error ? listed.filter((id) => names.has(id)).sort(byName) : null;
    const who = ids ? ids.map((id) => names.get(id)!) : null;
    return {
      ...trip(t, f, today, { travelers: who, ids, count: who ? who.length : null, mine: null, wholeTeam: by === 'team' }),
      plan: tripPlan(t, planned, f),
      cantGo: on ? [...on.cantGo].sort(byName).map((id) => names.get(id)!) : by === 'event' ? null : [],
      costs: costs ? costs.has(t.id) : null,
    };
  });

  return {
    ...base,
    rounds: await roundsRead,
    rsvps: {
      rows: events.map((e) => {
        const rows = attendance.byEvent.get(e.id) ?? [];
        return {
          eventId: e.id,
          title: e.title,
          ...f.day(e.start_time),
          // An all-day event has no clock time: its midnight start read "12:00 AM" (swap audit F-53).
          meta: [e.all_day ? 'All day' : f.time(e.start_time), e.location].filter(Boolean).join(' · '),
          // golf_events has no mandatory column (get_player_hub_events returns FALSE too); Q-71.
          mandatory: false,
          mine: null,
          // Without the roster a departed player can't be told apart, so the count is unknown, never a long one (DF-C-06).
          counts: attendance.error || rosterRes.error ? null : rsvpCounts(rows),
        };
      }),
      error: !!eventsRes.error,
    },
    announcements: {
      rows: anns.map((a) => {
        const row = announcement(a, authors, marks, f, 'coach');
        return a.requires_acknowledgement ? { ...row, notAcked: waiting ? (waiting.get(a.id) ?? []) : null } : row;
      }),
      error: !annRes.success,
    },
    tripEvents: {
      rows: tripEvents.map((e) => {
        const span = eventSpan(e, f);
        return {
          id: e.id,
          title: e.title,
          date: span.from,
          endDate: span.to,
          label: `${span.weekday} ${span.short}`,
          tournament: e.event_type === 'tournament',
          location: e.location,
          invited: attendance.error ? null : goingTo(attendance.byEvent.get(e.id) ?? []).going,
        };
      }),
      error: !!tripEventsRes.error,
      total: tripEventsRes.count ?? null,
    },
    trips: { rows: tripRows, error: !!tripsRes.error },
    week: { days: weekOf(today, f, weekRes.data ?? [], tripRows), error: !!weekRes.error },
    ledger,
    tasks: {
      rows: taskOrder(tasks.filter((t) => inSeason(t.due_date)).map(taskRow)),
      older: taskOrder(tasks.filter((t) => !inSeason(t.due_date)).map(taskRow)),
      error: !!tasksRes.error,
      total: tasksRes.count == null ? null : Math.max(0, tasksRes.count - hidden.tasks.size),
    },
    pulse,
  };
}

/** Coach: rounds the roster logged in 30 days and how many players logged one in 14, or null when the read failed. */
type RosterPlayer = { id: string; first_name: string | null; last_name: string | null };
/** The active members the roster read returned, players only. */
function rosterPlayers(data: unknown): RosterPlayer[] {
  return ((data ?? []) as Array<{ player: RosterPlayer | null }>).map((m) => m.player).filter((p): p is RosterPlayer => !!p);
}
function rosterNames(data: unknown): Map<string, string> {
  return new Map(rosterPlayers(data).map((p) => [p.id, fullName(p)]));
}

/**
 * Exported for its test. The windows are exactly 30 and 14 days counting today: dates after today - 30 and after today - 14 (a `>=` on today - 30 read 31 days).
 * The rounds are the ones Home's "days since a round" and Roster's count read (`roundsForFigures`: scoring rounds of either length, practice
 * out). DF-C-03: the Hub head and Home's Waiting on counted every round type, so a player who only played practice read as active here
 * and as quiet on Home and Roster.
 */
export async function rosterPulse(supabase: Awaited<ReturnType<typeof createClient>>, names: Map<string, string>, today: string): Promise<NonNullable<ChTeamHub['pulse']> | null> {
  const playerIds = [...names.keys()];
  if (!playerIds.length) return { rounds30: 0, active14: 0, players: 0, byPlayer: [] };
  const res = await loadSeasonRounds(supabase, playerIds, { surface: 'hub', since: addDays(today, -29) });
  if (res.error) return null;
  const counted = roundsForFigures(res.rounds);
  const since14 = addDays(today, -13);
  const active = new Set(counted.filter((r) => r.round_date.slice(0, 10) >= since14).map((r) => r.player_id));
  const count = new Map<string, number>();
  for (const r of counted) count.set(r.player_id, (count.get(r.player_id) ?? 0) + 1);
  const byPlayer = playerIds
    .map((id) => ({ id, name: names.get(id) ?? 'Player', rounds: count.get(id) ?? 0, recent: active.has(id) }))
    .sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name));
  return { rounds30: counted.length, active14: active.size, players: playerIds.length, byPlayer };
}

/**
 * Home's week strip: today and the next six days, each with its events (soonest first) and the trip it falls in. The
 * events come from a read the caller already made; trips mark the days from leaving to coming home.
 */
export function weekOf(
  today: string,
  f: ReturnType<typeof formatters>,
  events: Array<{ id: string; title: string; start_time: string; end_time?: string | null; all_day?: boolean | null; location: string | null; event_type: string }>,
  trips: ChHubTrip[],
): ChHubDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    const todays = events
      // An all-day event is stored at UTC midnight: read its date as written, never a day early west of UTC (eventSpan).
      .filter((e) => (e.all_day ? e.start_time.slice(0, 10) : f.day(e.start_time).date) === date)
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((e) => ({ id: e.id, title: e.title, time: e.all_day ? 'All day' : f.time(e.start_time), place: e.location, kind: e.event_type, ...phaseOf(e, f.nowMs) }));
    // A player is on the road only on a trip that may be theirs (GAP-H-02): one they're known not to be on marks no day.
    // A coach's rows carry no `mine`, so every team trip counts for them.
    const on = trips.find((t) => t.mine !== false && t.departDate && t.departDate <= date && (t.returnDate ?? t.departDate) >= date);
    return { date, weekday: f.wd(date), day: Number(date.slice(8, 10)), events: todays, trip: on?.name ?? null };
  });
}

/**
 * Whether an event is on or finished, so "Up next" moves on once it ends. With no end time it is on for an hour, as Home
 * and Calendar have it; an all-day event is on through its day (the week only ever holds today and later).
 */
function phaseOf(e: { start_time: string; end_time?: string | null; all_day?: boolean | null }, nowMs: number): Pick<ChHubWeekEvent, 'phase'> {
  if (e.all_day) return {};
  const start = Date.parse(e.start_time);
  const saved = e.end_time ? Date.parse(e.end_time) : NaN;
  const end = saved > start ? saved : start + 3600000;
  return nowMs >= end ? { phase: 'over' } : nowMs >= start ? { phase: 'now' } : {};
}

/**
 * Who is going to a trip's event: everyone on it who hasn't answered that they can't. The trip card, the trip builder's
 * list and the "travelers" audience all read this, so a player who said no is never packed for.
 */
export function goingTo(rows: ReadonlyArray<{ player: string; status: ChRsvp }>): { going: string[]; cantGo: string[] } {
  return { going: rows.filter((r) => r.status !== 'declined').map((r) => r.player), cantGo: rows.filter((r) => r.status === 'declined').map((r) => r.player) };
}

/** An event's replies so far, by answer (the coach's RSVPs section); `none` is who hasn't replied. */
export function rsvpCounts(rows: ReadonlyArray<{ status: ChRsvp }>): NonNullable<ChHubRsvp['counts']> {
  const count = (s: ChRsvp) => rows.filter((r) => r.status === s).length;
  return { going: count('accepted'), maybe: count('tentative'), no: count('declined'), none: count('pending') };
}

/** A task whose assignees have all left the team: nobody can finish it, so it is never late and stays out of every count. */
export const NO_ONE_LEFT = { done: 0, total: 0 } as const;

/** A task is this season's when it is due on or after August 1, or has no due day. Team Hub, Home and the menu count these. */
export function dueThisSeason(due: string | null, seasonStart: string): boolean {
  return !due || due >= seasonStart;
}

/**
 * A coach's task: completed when every assignee has done it, overdue when its due day has passed in the team's zone, else
 * pending. With nobody left to do it (`NO_ONE_LEFT`) it is pending, never overdue.
 */
export function taskStatus(dueDate: string | null, assigned: { done: number; total: number } | undefined, tz: string, now: Date = new Date()): ChHubTask['status'] {
  if (assigned && assigned.total === 0) return 'pending';
  return assigned && assigned.done === assigned.total ? 'completed' : dueDate && isGolfTaskOverdueInZone(dueDate, tz, now) ? 'overdue' : 'pending';
}

/**
 * Replies still missing (Coach Home's "Waiting on you", the same number as the Hub's "no reply"): over the RSVPs rows,
 * the players who haven't answered, on each event still taking a reply (`open`; the Hub's rows are listed only while
 * they ask for one, so a row without the flag counts). Null when any row's replies didn't load: the count is unknown,
 * never a short one.
 */
export function rsvpQueue(rows: ReadonlyArray<Pick<ChHubRsvp, 'eventId' | 'counts'> & { open?: boolean }>): { missing: number; events: Array<{ eventId: string; missing: number }> } | null {
  if (rows.some((r) => r.counts == null)) return null;
  const events = rows.filter((r) => r.open !== false && r.counts!.none > 0).map((r) => ({ eventId: r.eventId, missing: r.counts!.none }));
  return { missing: events.reduce((a, e) => a + e.missing, 0), events };
}

/** Tasks past their due day and not done by everyone they were set for (the Hub's Overdue rows). */
export function overdueTaskCount(rows: ReadonlyArray<Pick<ChHubTask, 'status'>>): number {
  return rows.filter((t) => t.status === 'overdue').length;
}

/** Posts asking for an acknowledgement that someone they went to hasn't given yet (the Hub's "waiting on" posts). Null when who is left didn't load. */
export function unackedPostCount(rows: ReadonlyArray<Pick<ChHubAnnouncement, 'needAck' | 'notAcked'>>): number | null {
  const asking = rows.filter((a) => a.needAck);
  if (asking.some((a) => a.notAcked == null)) return null;
  return asking.filter((a) => a.notAcked!.length > 0).length;
}

/**
 * Each event's replies, by event. With `members` (today's roster), a row for anyone else is left out: a player who has
 * left keeps their attendance rows, and they were counted in "N of M going", "no reply" and the travelers (DF-C-06).
 */
export async function attendanceFor(supabase: Awaited<ReturnType<typeof createClient>>, eventIds: string[], members?: ReadonlySet<string> | null) {
  const byEvent = new Map<string, Array<{ player: string; status: ChRsvp }>>();
  for (const ids of chunkIds([...new Set(eventIds)])) {
    // Paged: a season's events times a full roster passes PostgREST's 1000-row cap.
    const { data, error } = await fetchAllRowsResult((from, to) =>
      supabase.from('golf_event_attendance').select('event_id, player_id, status').in('event_id', ids).order('id', { ascending: true }).range(from, to),
    );
    if (error) {
      log('attendance', error);
      return { byEvent, error: true };
    }
    for (const a of data ?? []) if (!members || members.has(a.player_id)) byEvent.set(a.event_id, [...(byEvent.get(a.event_id) ?? []), { player: a.player_id, status: rsvpOf(a.status) as ChRsvp }]);
  }
  return { byEvent, error: false };
}

/**
 * Each trip's calendar event, by trip id (trips with none are left out), or null when the read failed. The player hub
 * aggregate (getPlayerHubSummaryData) selects no event_id, so without this a player's pass always read "—".
 */
export async function tripEventIds(supabase: Awaited<ReturnType<typeof createClient>>, tripIds: string[]): Promise<Map<string, string> | null> {
  const out = new Map<string, string>();
  for (const ids of chunkIds([...new Set(tripIds)])) {
    const { data, error } = await supabase.from('golf_travel_itineraries').select('id, event_id').in('id', ids);
    if (error) {
      log('tripLinks', error);
      return null;
    }
    for (const r of data ?? []) if (r.event_id) out.set(r.id, r.event_id);
  }
  return out;
}

/** Each trip's own answer to who travels (20261223080100), or null when the read failed. */
type TripLists = { whole: Map<string, boolean | null>; players: Map<string, string[]> } | null;

/** A table or column that isn't in the database yet, as opposed to a read that failed. */
const NOT_THERE = new Set(['42703', '42P01', 'PGRST204', 'PGRST205']);

/**
 * Who each trip says travels. Until that migration is applied no trip has an answer, and each reads as one that was never
 * asked. A player's read returns only their own place on a list, which is all they need.
 */
async function tripLists(supabase: Awaited<ReturnType<typeof createClient>>, tripIds: string[]): Promise<TripLists> {
  const whole = new Map<string, boolean | null>();
  const players = new Map<string, string[]>();
  for (const ids of chunkIds([...new Set(tripIds)])) {
    const { data, error } = await heldTable(supabase, 'golf_travel_itineraries').select('id, whole_team').in('id', ids);
    if (error && NOT_THERE.has(error.code ?? '')) return { whole, players };
    if (error) {
      log('tripLists', error);
      return null;
    }
    for (const r of data ?? []) if (r.id) whole.set(r.id, r.whole_team ?? null);
  }
  const listed = [...whole].filter(([, w]) => w === false).map(([id]) => id);
  for (const id of listed) players.set(id, []);
  for (const ids of chunkIds(listed)) {
    // Read in pages: a list cut short would call a traveler "Not traveling".
    const { data, error } = await fetchAllRowsResult((from, to) =>
      heldTable(supabase, 'golf_trip_travelers').select('trip_id, player_id').in('trip_id', ids).order('trip_id').order('player_id').range(from, to),
    );
    if (error) {
      log('tripTravelers', error);
      return null;
    }
    for (const r of data ?? []) if (r.trip_id && r.player_id) players.get(r.trip_id)?.push(r.player_id);
  }
  return { whole, players };
}

/**
 * How a trip's travelers are known: the whole team, its event's invitees, or its own list of players. Null when that
 * can't be told. `eventId` is undefined when the trip's link didn't load.
 */
function travelBy(lists: TripLists, tripId: string, eventId: string | null | undefined): 'team' | 'event' | string[] | null {
  if (!lists) return null;
  const whole = lists.whole.get(tripId) ?? null;
  if (whole === true) return 'team';
  if (whole === false) return lists.players.get(tripId) ?? [];
  if (eventId === undefined) return null;
  // Never asked: a trip for an event goes by its invitees, one with none is the whole team's.
  return eventId ? 'event' : 'team';
}

/** The trips' events the player is invited to, or null when the read failed: unknown, never "Not traveling" (C-19). */
async function invitedTo(supabase: Awaited<ReturnType<typeof createClient>>, eventIds: string[], playerId: string): Promise<Set<string> | null> {
  if (!eventIds.length) return new Set();
  const { data, error } = await supabase.from('golf_event_attendance').select('event_id').in('event_id', eventIds).eq('player_id', playerId);
  if (error) {
    log('tripInvites', error);
    return null;
  }
  return new Set((data ?? []).map((r) => r.event_id));
}

/**
 * The rules respondToEvent enforces (updateRSVP in lib/calendar/rsvp.ts): a cancelled event takes no reply, nor one that
 * has started (an all-day event a day after its stored start), nor one past its RSVP deadline. And an event that doesn't
 * ask for replies takes none (owner, 2026-10-08: RSVP is off unless the coach turns it on; null reads as off).
 */
export function replyIsClosed(
  e: { status: string | null; cancelled_at: string | null; all_day: boolean | null; start_time: string | null; rsvp_deadline: string | null; requires_rsvp?: boolean | null },
  nowMs: number,
): boolean {
  if (e.requires_rsvp !== true) return true;
  if (e.status === 'cancelled' || e.cancelled_at) return true;
  const start = e.start_time ? new Date(e.start_time).getTime() : NaN;
  if (Number.isFinite(start) && (e.all_day ? start + 86400000 : start) <= nowMs) return true;
  return !!e.rsvp_deadline && new Date(e.rsvp_deadline).getTime() < nowMs;
}

/**
 * Which of these events take no reply, and which are all day (the hub summary carries no all_day, F-53). A read that
 * fails sets `error`: whether an event asks for replies is unknown then, so the caller lists none and says so.
 */
async function closedReplies(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventIds: string[],
  nowMs: number,
): Promise<Set<string> & { allDay: Set<string>; error: boolean }> {
  const closed = Object.assign(new Set<string>(), { allDay: new Set<string>(), error: false });
  for (const ids of chunkIds([...new Set(eventIds)])) {
    const { data, error } = await supabase.from('golf_events').select('id, status, cancelled_at, all_day, start_time, rsvp_deadline, requires_rsvp').in('id', ids);
    if (error) {
      log('eventReplyRules', error);
      closed.error = true;
      continue;
    }
    for (const e of data ?? []) {
      if (replyIsClosed(e, nowMs)) closed.add(e.id);
      if (e.all_day) closed.allDay.add(e.id);
    }
  }
  return closed;
}

/**
 * `active`: the team's active players, when known. An inactive member's assignments are left out of the counts (coach audit
 * 13 Nov 2026, §7 #4: every task read "0/12" with 11 active players). Null or absent counts every assignee.
 */
export async function assignmentsFor(supabase: Awaited<ReturnType<typeof createClient>>, taskIds: string[], active?: ReadonlySet<string> | null) {
  const byTask = new Map<string, { done: number; total: number }>();
  /** Each player's tasks not yet completed (Home's Waiting on), from the same rows. */
  const openByPlayer = new Map<string, string[]>();
  /** Who each task was given to, and whether they finished it (Edit task). */
  const peopleByTask = new Map<string, Array<{ id: string; done: boolean }>>();
  for (const ids of chunkIds(taskIds)) {
    // Paged: tasks times players passes PostgREST's 1000-row cap.
    const { data, error } = await fetchAllRowsResult((from, to) =>
      supabase.from('golf_task_assignments').select('task_id, player_id, status').in('task_id', ids).order('id', { ascending: true }).range(from, to),
    );
    if (error) {
      log('assignments', error);
      return { byTask, openByPlayer, peopleByTask, error: true };
    }
    for (const a of data ?? []) {
      if (active && !(a.player_id && active.has(a.player_id))) continue;
      const cur = byTask.get(a.task_id) ?? { done: 0, total: 0 };
      const finished = a.status === 'completed';
      byTask.set(a.task_id, { done: cur.done + (finished ? 1 : 0), total: cur.total + 1 });
      if (a.player_id) (peopleByTask.get(a.task_id) ?? peopleByTask.set(a.task_id, []).get(a.task_id)!).push({ id: a.player_id, done: finished });
      if (!finished && a.player_id) (openByPlayer.get(a.player_id) ?? openByPlayer.set(a.player_id, []).get(a.player_id)!).push(a.task_id);
    }
  }
  return { byTask, openByPlayer, peopleByTask, error: false };
}

/**
 * Coach: who each post asking for acknowledgement went to and hasn't acknowledged, by name, sorted. A post with recipient
 * rows went to those players; one without went to the active roster (`names`), as getAnnouncementsWithMeta counts it.
 * A player who has left the roster has no name here and is not listed. Both reads page (a season of posts times the roster
 * passes PostgREST's 1000-row cap, and a short ack read would list players who did acknowledge). Either read failing
 * returns null, and the cards keep the count alone.
 */
export async function notAckedFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  announcementIds: string[],
  names: Map<string, string>,
  /** Filled, when given, with each player still to acknowledge and the posts they owe (Home's Waiting on). */
  byPlayer?: Map<string, string[]>,
): Promise<Map<string, string[]> | null> {
  const out = new Map<string, string[]>();
  if (!announcementIds.length) return out;
  const to = new Map<string, Set<string>>();
  const acked = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v);
  for (const ids of chunkIds(announcementIds)) {
    const [recipients, acks] = await Promise.all([
      fetchAllRowsResult((from, last) =>
        supabase.from('golf_announcement_recipients').select('announcement_id, player_id').in('announcement_id', ids).order('id', { ascending: true }).range(from, last),
      ),
      fetchAllRowsResult((from, last) =>
        supabase.from('golf_announcement_acknowledgements').select('announcement_id, player_id').in('announcement_id', ids).order('id', { ascending: true }).range(from, last),
      ),
    ]);
    if (recipients.error || acks.error) {
      log('announcementAcks', recipients.error ?? acks.error);
      return null;
    }
    for (const r of recipients.data ?? []) add(to, r.announcement_id, r.player_id);
    for (const a of acks.data ?? []) add(acked, a.announcement_id, a.player_id);
  }
  for (const id of announcementIds) {
    const audience = to.get(id) ?? new Set(names.keys());
    const done = acked.get(id);
    const left = [...audience].filter((p) => !done?.has(p) && names.has(p));
    if (byPlayer) for (const p of left) (byPlayer.get(p) ?? byPlayer.set(p, []).get(p)!).push(id);
    out.set(id, left.map((p) => names.get(p)!).sort((a, b) => a.localeCompare(b)));
  }
  return out;
}

/** Announcement authors: coaches by user id, with their title. */
/** Who posted, by name. A post keeps the coach's own id (golf_coaches.id), not their sign-in's. */
async function authorNames(supabase: Awaited<ReturnType<typeof createClient>>, anns: GolfAnnouncementMeta[]) {
  const ids = [...new Set(anns.map((a) => a.created_by).filter((id): id is string => !!id))];
  const out = new Map<string, { name: string; title: string | null }>();
  if (!ids.length) return out;
  // chunk-audit-bounded: authors of one team's announcements (its coaches)
  const { data, error } = await supabase.from('golf_coaches').select('id, full_name, title').in('id', ids);
  if (error) log('authors', error);
  for (const c of data ?? []) out.set(c.id, { name: c.full_name?.trim() || 'Coach', title: c.title?.trim() || null });
  return out;
}

type PostMarks = Map<string, { edited: string | null; removed: number }>;

/**
 * What changed on a post since it went out: its last edit and how many attached files were deleted (columns from
 * 20261223080000). Until that migration is in the database the read finds no such column, and the posts read as they did.
 */
async function postMarks(supabase: Awaited<ReturnType<typeof createClient>>, anns: GolfAnnouncementMeta[]): Promise<PostMarks> {
  const out: PostMarks = new Map();
  for (const ids of chunkIds(anns.map((a) => a.id))) {
    const { data, error } = await heldTable(supabase, 'golf_announcements').select('id, edited_at, removed_attachments').in('id', ids);
    if (error && error.code !== '42703') log('postMarks', error);
    for (const r of data ?? []) if (r.id) out.set(r.id, { edited: r.edited_at ?? null, removed: r.removed_attachments ?? 0 });
  }
  return out;
}

function announcement(a: GolfAnnouncementMeta, authors: Map<string, { name: string; title: string | null }>, marks: PostMarks, f: ReturnType<typeof formatters>, role: ChHubRole): ChHubAnnouncement {
  const who = a.created_by ? authors.get(a.created_by) : undefined;
  const at = a.published_at ?? a.created_at ?? '';
  const mark = marks.get(a.id);
  return {
    id: a.id,
    title: a.title,
    body: a.body ?? '',
    urgency: a.urgency === 'low' || a.urgency === 'high' || a.urgency === 'urgent' ? a.urgency : 'normal',
    by: who?.name ?? 'Coach',
    byRole: who?.title ?? null,
    when: at ? f.ago(at) : '',
    createdAt: at,
    needAck: !!a.requires_acknowledgement,
    acked: !!a.has_player_acknowledged,
    // Read receipts are the coach's. The player's data has none: the announcements read gives them team-wide counts, and
    // the screen would only hide them, so they never leave the server for a player (100802).
    ackCount: role === 'coach' ? (a.acknowledged_count ?? 0) : 0,
    recipients: role === 'coach' ? (a.total_recipients ?? a.recipient_count ?? 0) : 0,
    documentCount: a.document_count ?? 0,
    removedFiles: mark?.removed ?? 0,
    edited: mark?.edited ? f.ago(mark.edited) : null,
  };
}

/**
 * The countdown's number: calendar days in the team's zone, so a trip that leaves tomorrow morning says Tomorrow the night
 * before and never Today. Home's running clock ("1 d 08 h") counts hours; this counts days. Null once it has left.
 */
export function tripToGo(t: Pick<TripRow, 'departure_date' | 'departure_time'>, f: Pick<ReturnType<typeof formatters>, 'tz' | 'nowMs' | 'daysBetween'>, today: string): number | null {
  if (!t.departure_date || t.departure_date < today) return null;
  const leaves = tripLeaves(t, f.tz);
  if (!leaves) return f.daysBetween(today, t.departure_date);
  return Date.parse(leaves) < f.nowMs ? null : f.daysBetween(today, t.departure_date);
}

/**
 * What a player who isn't on a trip may read of it: that the team is away, where and which days (team-hub-12). The rooms,
 * flight, hotel, times, packing and notes are the travelers' and never leave the server for anyone else.
 */
function awayTrip(t: TripRow): TripRow {
  return {
    id: t.id,
    event_id: t.event_id,
    event_name: t.event_name,
    destination: t.destination,
    departure_date: t.departure_date,
    return_date: t.return_date,
    transportation_type: null,
    departure_time: null,
    departure_location: null,
    return_time: null,
    hotel_name: null,
    hotel_address: null,
    hotel_phone: null,
    gear_list: null,
    room_assignments: null,
    notes: null,
    flight_info: null,
    uniform_requirements: null,
  };
}

/**
 * Where a trip stands on the team's clock. Before: it hasn't left (all of its day, when no departure time was saved).
 * Past: the return time has gone by, or the last day has when none was saved. Between the two the team is on the road.
 */
export function tripPhase(t: Pick<TripRow, 'departure_date' | 'departure_time' | 'return_date' | 'return_time'>, f: Pick<ReturnType<typeof formatters>, 'tz' | 'nowMs' | 'daysBetween'>, today: string): ChTripPhase | null {
  const last = tripBack(t);
  if (!last) return null;
  if (last < today) return 'past';
  const home = last === t.return_date ? tripLeaves({ departure_date: t.return_date, departure_time: t.return_time }, f.tz) : null;
  if (home && Date.parse(home) <= f.nowMs) return 'past';
  return tripToGo(t, f, today) != null ? 'before' : 'away';
}

type PlanRow = { id: string; title: string; event_type: string | null; start_time: string; end_time: string | null; all_day: boolean | null; location: string | null };

/** The days before the first departure that are read too, so an event already running when the team leaves is found. */
const PLAN_LEAD_DAYS = 14;
const PLAN_CAP = 1000;

/**
 * The team's events over every trip's own dates, in one read: the trip form's list holds only what is still to come, so a
 * trip on the road lost the days behind it. Null when it failed: a plan that didn't load is not a trip with no plan.
 */
async function tripPlanRead(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string, trips: ReadonlyArray<Pick<TripRow, 'departure_date' | 'return_date'>>): Promise<PlanRow[] | null> {
  const days = trips.flatMap((t) => (t.departure_date ? [t.departure_date, tripBack(t)!] : [])).sort();
  if (!days.length) return [];
  const { data, error } = await supabase
    .from('golf_events')
    .select('id, title, event_type, start_time, end_time, all_day, location')
    .eq('team_id', teamId)
    .neq('event_type', CLASS_EVENT_TYPE)
    .is('cancelled_at', null)
    .gte('start_time', `${addDays(days[0]!, -PLAN_LEAD_DAYS)}T00:00:00Z`)
    // Wide by a day for the zones behind UTC; `tripPlan` keeps the team's own days.
    .lt('start_time', `${addDays(days[days.length - 1]!, 2)}T00:00:00Z`)
    // Newest first, so a season past the cap loses its oldest days, never the trip that is coming.
    .order('start_time', { ascending: false })
    .limit(PLAN_CAP);
  if (error) {
    log('tripPlan', error);
    return null;
  }
  return [...(data ?? [])].sort((a, b) => a.start_time.localeCompare(b.start_time));
}

/** PostgREST answers at most this many rows: a list this long may have been cut short. */
const COSTS_CAP = 1000;

/** The trips with an expense or a budget recorded against them; null when that couldn't be told. */
async function tripCosts(supabase: Awaited<ReturnType<typeof createClient>>, tripIds: string[]): Promise<Set<string> | null> {
  if (!tripIds.length) return new Set();
  const reads = await Promise.all([
    supabase.from('golf_travel_expenses').select('itinerary_id').in('itinerary_id', tripIds).limit(COSTS_CAP),
    supabase.from('golf_travel_budgets').select('itinerary_id').in('itinerary_id', tripIds).limit(COSTS_CAP),
  ]);
  const failed = reads.find((x) => x.error);
  if (failed) {
    log('tripCosts', failed.error);
    return null;
  }
  const rows = reads.flatMap((x) => (x.data ?? []) as Array<{ itinerary_id: string | null }>);
  if (reads.some((x) => (x.data ?? []).length >= COSTS_CAP)) return null;
  return new Set(rows.map((x) => x.itinerary_id).filter((id): id is string => !!id));
}

/** One trip's days: the events that fall on its dates. Practices and meetings are left out, as in the trip form, unless the trip is for one. */
function tripPlan(t: Pick<TripRow, 'departure_date' | 'return_date' | 'event_id'>, events: PlanRow[] | null, f: ReturnType<typeof formatters>): ChHubTripPlanEvent[] | null {
  if (!events) return null;
  const last = tripBack(t);
  if (!t.departure_date || !last) return [];
  return events
    .filter((e) => e.id === t.event_id || !NOT_TRAVELED_FOR.includes(e.event_type ?? ''))
    .map((e) => ({ e, span: eventSpan(e, f) }))
    .filter(({ span }) => span.from <= last && span.to >= t.departure_date!)
    .sort((a, b) => a.span.from.localeCompare(b.span.from) || Number(!!b.e.all_day) - Number(!!a.e.all_day))
    .map(({ e, span }) => ({
      id: e.id,
      title: e.title,
      date: span.from,
      label: `${span.weekday} ${span.short}`,
      time: e.all_day ? null : f.time(e.start_time),
      through: span.to > span.from ? `${f.wd(span.to)} ${f.short(`${span.to}T12:00:00Z`)}` : null,
      location: e.location,
    }));
}

export function trip(t: TripRow, f: ReturnType<typeof formatters>, today: string, who: { travelers: string[] | null; ids?: string[] | null; count: number | null; mine: boolean | null; wholeTeam?: boolean }): ChHubTrip {
  const gear = Array.isArray(t.gear_list) ? t.gear_list.join(', ') : t.gear_list;
  const phase = tripPhase(t, f, today);
  const last = tripBack(t);
  const days = t.departure_date && last ? f.daysBetween(t.departure_date, last) + 1 : 1;
  return {
    id: t.id,
    name: t.event_name || t.destination || 'Team trip',
    destination: t.destination,
    dates: f.range(t.departure_date, t.return_date),
    departDate: t.departure_date,
    // Written as `back` is, so the pass and the plan read both the same way.
    depart: t.departure_date ? [f.wd(t.departure_date), t.departure_time ? f.clock(t.departure_time) : null].filter(Boolean).join(' · ') : null,
    // `time` columns come back as HH:MM:SS; the time field takes HH:MM.
    departTime: t.departure_time ? t.departure_time.slice(0, 5) : null,
    from: t.departure_location,
    // A time saved with no day still says when they are back.
    back: [t.return_date ? f.wd(t.return_date) : null, t.return_time ? f.clock(t.return_time) : null].filter(Boolean).join(' · ') || null,
    returnDate: t.return_date,
    returnTime: t.return_time ? t.return_time.slice(0, 5) : null,
    hotel: t.hotel_name,
    hotelAddress: t.hotel_address?.trim() || null,
    hotelPhone: t.hotel_phone?.trim() || null,
    transport: t.transportation_type,
    notes: t.notes,
    uniform: t.uniform_requirements,
    gear: gear || null,
    rooms: jsonText(t.room_assignments),
    flight: jsonText(t.flight_info),
    eventId: t.event_id,
    wholeTeam: who.wholeTeam ?? false,
    travelers: who.travelers,
    travelerIds: who.ids ?? null,
    travelerCount: who.count,
    mine: who.mine,
    upcoming: phase === 'before' || phase === 'away',
    inDays: t.departure_date && t.departure_date >= today ? f.daysBetween(today, t.departure_date) : null,
    toGo: tripToGo(t, f, today),
    phase,
    dayOf: phase === 'away' && days > 1 ? [f.daysBetween(t.departure_date!, today) + 1, days] : null,
  };
}

const TYPE_OF: Record<string, string> = { pdf: 'PDF', doc: 'DOC', docx: 'DOC', xls: 'XLS', xlsx: 'XLS', csv: 'XLS', png: 'IMG', jpg: 'IMG', jpeg: 'IMG', gif: 'IMG', webp: 'IMG', heic: 'IMG', txt: 'TXT', md: 'TXT' };

/** A stored MIME type's short name, for the types a team shares (production stores the MIME; older rows an extension). */
const KIND_OF_MIME: Record<string, string> = {
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
};

/**
 * The file's kind as TYPE_OF reads it: from a MIME type (`application/pdf` -> `pdf`, an image -> `png`), from an
 * extension stored in its place, else from the file's address. A Word file's `application/vnd.openxml…` read "VND."
 */
export function fileKind(fileType: string | null, fileUrl: string): string {
  const t = (fileType ?? '').trim().toLowerCase();
  if (t.includes('/')) {
    if (KIND_OF_MIME[t]) return KIND_OF_MIME[t];
    const sub = t.split('/')[1]!.split(/[;+]/)[0]!;
    if (TYPE_OF[sub] || t.startsWith('image/')) return TYPE_OF[sub] ? sub : 'png';
  } else if (t) return t;
  const fromUrl = fileUrl.split('?')[0]!.split('/').pop() ?? '';
  return fromUrl.includes('.') ? fromUrl.split('.').pop()!.toLowerCase() : '';
}

/** Folders in first-seen order ("Team" for none), files newest first. */
export function folders(docs: Array<{ practice_plan_id?: string | null; id: string; title: string; folder: string | null; file_type: string | null; file_url: string | null; file_size: number | null; updated_at: string | null; created_at: string | null; is_public?: boolean | null }>, f: ReturnType<typeof formatters>) {
  const out = new Map<string, ChHubFile[]>();
  const sorted = [...docs].sort((a, b) => (b.updated_at ?? b.created_at ?? '').localeCompare(a.updated_at ?? a.created_at ?? ''));
  for (const d of sorted) {
    const name = d.folder?.trim() || 'Team';
    // A plan row has no file (N-00 010400): `file_url` may be null once it's applied, and it opens its plan page, not a download.
    const ext = d.practice_plan_id || d.file_url == null ? 'plan' : fileKind(d.file_type, d.file_url);
    out.set(name, [
      ...(out.get(name) ?? []),
      {
        id: d.id,
        title: d.title,
        type: TYPE_OF[ext] ?? (ext.slice(0, 4).toUpperCase() || 'FILE'),
        size: d.file_size ? bytes(d.file_size) : null,
        date: d.updated_at || d.created_at ? f.short(d.updated_at ?? d.created_at!) : null,
        at: d.updated_at ?? d.created_at ?? null,
        // The policy reads `is_public = true` for a player: anything else (false, null, not read) is coach-only.
        isPublic: d.is_public === true,
        planId: d.practice_plan_id ?? null,
      },
    ]);
  }
  return [...out.entries()].map(([name, files]) => ({ name, files }));
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** The order a task list is shown in: the open ones first, then soonest due, the undated last (wave 7: a done task never sits above an open one). */
export function taskOrder(rows: ChHubTask[]): ChHubTask[] {
  const open = (t: ChHubTask) => (t.status === 'completed' ? 1 : 0);
  return [...rows].sort((a, b) => open(a) - open(b) || (a.dueDate ?? '\uffff').localeCompare(b.dueDate ?? '\uffff'));
}

/**
 * The days an event runs, in the team's zone. An all-day event is stored at UTC midnight, so its date is the one written
 * (zoning it would put it a day early west of UTC), and its `end_time` is the inclusive last day. A timed event's days are
 * the ones its start and end fall on. A missing or inverted end is the start's own day.
 */
export function eventSpan(e: { start_time: string; end_time?: string | null; all_day?: boolean | null }, f: ReturnType<typeof formatters>) {
  const from = e.all_day ? e.start_time.slice(0, 10) : f.day(e.start_time).date;
  const end = e.end_time ? (e.all_day ? e.end_time.slice(0, 10) : f.day(e.end_time).date) : from;
  const anchor = e.all_day ? `${from}T12:00:00Z` : e.start_time;
  return { from, to: end < from ? from : end, weekday: e.all_day ? f.wd(from) : f.day(e.start_time).weekday, short: e.all_day ? f.short(anchor) : f.short(e.start_time) };
}

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n)).toISOString().slice(0, 10);
}

/** Every label in the team's timezone. */
export function formatters(tz: string, now: Date) {
  const ymd = (d: Date) => isoDay(d, tz);
  const today = ymd(now);
  const utcDay = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00Z`);
  const wdFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' });
  const shortFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const days = (a: string, b: string) => Math.round((utcDay(b).getTime() - utcDay(a).getTime()) / 86400000);
  return {
    /** The team's zone and the clock these labels were read at. */
    tz,
    nowMs: now.getTime(),
    /** Whole days from one YYYY-MM-DD to another (negative when `b` is earlier). */
    daysBetween: days,
    wd: (date: string) => wdFmt.format(utcDay(date)),
    short: (iso: string) => shortFmt.format(utcDay(ymd(new Date(iso)))),
    time: (iso: string) => timeFmt.format(new Date(iso)),
    /** "15:30:00" → "3:30 PM" */
    clock: (hms: string) => {
      const [h, m] = hms.split(':').map(Number);
      const hh = h ?? 0;
      return `${hh % 12 || 12}:${String(m ?? 0).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
    },
    day: (iso: string) => {
      const date = ymd(new Date(iso));
      return { date, weekday: wdFmt.format(utcDay(date)), day: Number(date.slice(8, 10)) };
    },
    range: (from: string | null, to: string | null) => {
      if (!from) return 'Dates to be set';
      const a = utcDay(from);
      const fmt = (d: Date, month: boolean) => (month ? `${wdFmt.format(d)}, ${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' }).format(d)} ${d.getUTCDate()}` : `${wdFmt.format(d)} ${d.getUTCDate()}`);
      if (!to || to === from) return fmt(a, true);
      const b = utcDay(to);
      return `${fmt(a, true)} – ${fmt(b, a.getUTCMonth() !== b.getUTCMonth())}`;
    },
    due: (date: string, ref: string) => {
      const n = days(ref, date);
      if (n === 0) return 'Today';
      if (n === 1) return 'Tomorrow';
      if (n === -1) return 'Yesterday';
      // Within a week either side the weekday names it, with its month ("Wed, Jul 22"); further out the date alone, as `ago`
      // and relativeTime (lib/dates.ts) do past a week.
      if (Math.abs(n) < 7) return `${wdFmt.format(utcDay(date))}, ${shortFmt.format(utcDay(date))}`;
      return shortFmt.format(utcDay(date));
    },
    ago: (iso: string) => {
      const date = ymd(new Date(iso));
      const n = days(date, today);
      if (n === 0) return `Today ${timeFmt.format(new Date(iso))}`;
      if (n === 1) return 'Yesterday';
      if (n < 7) return wdFmt.format(utcDay(date));
      return shortFmt.format(utcDay(date));
    },
  };
}

/** This season's trips, and in its first weeks the last ones before it too, so August 1 empties nobody's list. */
function tripsSince(now: Date, today: string, tz: string): string {
  const season = seasonStartDate(now, tz);
  const recent = addDays(today, -60);
  return season < recent ? season : recent;
}

/** A coach's second wave: everything that needs only the team's today (F-0033: started as soon as the clock is read). */
function coachSecondWave(supabase: Awaited<ReturnType<typeof createClient>>, input: { teamId: string; userId: string }, now: Date, today: string, tz: string) {
  const weekEnd = addDays(today, 7);
  return Promise.all([
    getAnnouncementsWithMeta(input.teamId, input.userId, true).catch(() => ({ success: false as const, error: 'failed' })),
    supabase.from('golf_travel_itineraries').select(TRIP_COLUMNS).eq('team_id', input.teamId).gte('departure_date', tripsSince(now, today, tz)).order('departure_date', { ascending: false }).limit(HUB_TRIP_CAP),
    // Capped (C-20): the latest due and the undated are kept, so the cap drops the oldest, not this week's; the section
    // says how many there are in all.
    supabase
      .from('golf_tasks')
      .select('id, title, description, due_date, category, status', { count: 'exact' })
      .eq('team_id', input.teamId)
      .is('parent_task_id', null)
      .order('due_date', { ascending: false, nullsFirst: true })
      .limit(HUB_TASK_CAP),
    // The RSVPs section: this week's events that ask for replies (owner, 2026-10-08: off unless the coach turns it on).
    supabase
      .from('golf_events')
      .select('id, title, event_type, start_time, all_day, location')
      .eq('team_id', input.teamId)
      .neq('event_type', CLASS_EVENT_TYPE)
      .eq('requires_rsvp', true)
      .is('cancelled_at', null)
      // A day back: an all-day event is stored at UTC midnight and players can reply all that day (replyIsClosed).
      .gte('start_time', new Date(now.getTime() - 86400000).toISOString())
      .lt('start_time', `${weekEnd}T23:59:59Z`)
      .order('start_time', { ascending: true })
      .limit(50),
    // The trip builder's Event step: the next four months of events a team travels for. Classes, practices and
    // meetings are left out (C-20): a season's practices filled the cap before the tournaments were reached.
    supabase
      .from('golf_events')
      .select('id, title, event_type, start_time, end_time, all_day, location', { count: 'exact' })
      .eq('team_id', input.teamId)
      .not('event_type', 'in', `(${[CLASS_EVENT_TYPE, ...NOT_TRAVELED_FOR].join(',')})`)
      .is('cancelled_at', null)
      .gte('start_time', now.toISOString())
      .lt('start_time', `${addDays(today, 120)}T23:59:59Z`)
      .order('start_time', { ascending: true })
      .limit(HUB_TRIP_EVENT_CAP),
    // Home's week strip: every team event from the start of today to the end of the sixth day after it (classes are a
    // player's own timetable and never the team's). Wide by a day each side of UTC; weekOf keeps the team-local days.
    supabase
      .from('golf_events')
      .select('id, title, event_type, start_time, end_time, all_day, location')
      .eq('team_id', input.teamId)
      .neq('event_type', CLASS_EVENT_TYPE)
      .is('cancelled_at', null)
      .gte('start_time', `${addDays(today, -1)}T00:00:00Z`)
      .lt('start_time', `${addDays(today, 8)}T00:00:00Z`)
      .order('start_time', { ascending: true })
      .limit(100),
  ]);
}
