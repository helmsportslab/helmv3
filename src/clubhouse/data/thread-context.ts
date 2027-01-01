import type { SupabaseClient } from '@supabase/supabase-js';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { eventDaySpan, getValidTimezone } from '@/lib/calendar/timezone';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';
import { chReport } from '../lib/track';
import { isoDay } from '../lib/dates';
import { loadAttendanceCounts, type ChAttendanceCounts } from './attendance-counts';
import { countsInAverages, isScoreCountable } from './round-scope';

/**
 * What a conversation is usually about, beside it in Details: how the player has been scoring, and what is next on the
 * calendar. Browser reads under the viewer's own access rules (RLS decides), asked for when Details opens and not before,
 * so the inbox and the thread never wait on them. Null means "could not read"; each failure is reported here, once.
 */

export interface ChFormRound {
  id: string;
  score: number;
  toPar: number | null;
  course: string | null;
  /** YYYY-MM-DD, a wall date. */
  date: string;
  holes: number | null;
  /** A practice round: shown as the last round, never in the average. */
  practice: boolean;
}

export interface ChPlayerForm {
  /** The newest finished round of any length; null when there are none. */
  last: ChFormRound | null;
  /** The newest 18-hole rounds an average counts (the rule Stats uses: no practice, no part rounds), oldest first, at most ten. */
  rounds: ChFormRound[];
}

export interface ChNextEvent {
  id: string;
  title: string;
  type: string;
  startsAt: string;
  /** The day to show it on, YYYY-MM-DD on the team's calendar: its first day, or today while it runs over several. */
  day: string;
  allDay: boolean;
  location: string | null;
  /** The player's own reply; null for a team's list, or when no reply was asked for. */
  reply: 'accepted' | 'maybe' | 'declined' | 'pending' | null;
}

/** Whose calendar: the team's as one player sees it, or the whole team's. */
export type ChNextFor = { teamId: string; playerId?: string };

type Db = SupabaseClient;

/** Enough to find ten counting rounds among practice and nine-hole ones. */
const ROUNDS_READ = 40;
export const FORM_ROUNDS = 10;
export const NEXT_EVENTS = 3;
/** Read past the three shown: some are another player's meeting, or over by the team's clock. */
const EVENTS_READ = 30;

function unread(action: string, error: unknown): null {
  const err = error instanceof Error ? error : new Error((error as { message?: string } | null)?.message || `${action} read failed`);
  chReport(err, { surface: 'messages.details', action, severity: 'low' });
  return null;
}

interface RoundRow {
  id: string;
  total_score: number | null;
  score_to_par: number | null;
  course_name: string | null;
  round_date: string;
  holes_played: number | null;
  round_type: string | null;
  front_nine: number | null;
  back_nine: number | null;
  total_putts: number | null;
}

/** Finished rounds as the card draws them: the newest one, and the 18-hole ones an average may be taken over. */
export function toPlayerForm(rows: readonly RoundRow[]): ChPlayerForm {
  const toRound = (r: RoundRow & { total_score: number }): ChFormRound => ({
    id: r.id,
    score: r.total_score,
    toPar: r.score_to_par,
    course: r.course_name?.trim() || null,
    date: r.round_date.slice(0, 10),
    holes: r.holes_played,
    practice: !countsInAverages(r),
  });
  const scored = rows.map(withCanonicalRoundTotal).filter((r): r is RoundRow & { total_score: number } => typeof r.total_score === 'number');
  const counted = scored.filter((r) => countsInAverages(r) && isScoreCountable(r) && (r.holes_played ?? 18) === 18);
  return { last: scored[0] ? toRound(scored[0]) : null, rounds: counted.slice(0, FORM_ROUNDS).reverse().map(toRound) };
}

/** A player's finished rounds, test rounds left out. Only a coach's Details asks; RLS answers for the players they coach. */
export async function loadPlayerForm(sb: Db, playerId: string): Promise<ChPlayerForm | null> {
  try {
    const { data, error } = await sb
      .from('golf_rounds')
      .select('id, total_score, score_to_par, course_name, round_date, holes_played, round_type, front_nine, back_nine, total_putts')
      .eq('player_id', playerId)
      .eq('is_test', false)
      .eq('status', 'completed')
      .not('total_score', 'is', null)
      .order('round_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(ROUNDS_READ);
    if (error) return unread('loadPlayerForm', error);
    return toPlayerForm((data ?? []) as RoundRow[]);
  } catch (err) {
    return unread('loadPlayerForm', err);
  }
}

interface EventRow {
  id: string;
  title: string;
  event_type: string;
  start_time: string;
  end_time: string | null;
  all_day: boolean | null;
  location: string | null;
  requires_rsvp: boolean | null;
  created_at: string | null;
}

/** The reply as Calendar words it (data/calendar.ts `rsvpOf`, a server module this can't import). */
export function replyOf(status: string | null | undefined): NonNullable<ChNextEvent['reply']> {
  if (status === 'accepted' || status === 'attending') return 'accepted';
  if (status === 'tentative' || status === 'maybe') return 'maybe';
  if (status === 'declined' || status === 'not_attending' || status === 'excused') return 'declined';
  return 'pending';
}

const NOBODY: ChAttendanceCounts = { invited: 0, accepted: 0, declined: 0, pending: 0, coachInvited: 0 };

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The day an event still to come is shown on, or null once it isn't: a timed one until it starts, an all-day one through its last
 * day. An all-day date is the date as written (`eventDaySpan`), never moved by a time zone.
 */
export function upcomingDay(e: Pick<EventRow, 'start_time' | 'end_time' | 'all_day'>, now: string, timeZone: string): string | null {
  if (!e.all_day && Date.parse(e.start_time) < Date.parse(now)) return null;
  const span = eventDaySpan(e, timeZone);
  if (!span) return null;
  const today = isoDay(now, getValidTimezone(timeZone));
  if (e.all_day && keyOf(span.last) < today) return null;
  const first = keyOf(span.first);
  return first < today ? today : first;
}

/**
 * Is it this player's, as Calendar decides it? A meeting only when they are on its list. Anything else when they have a row, when the
 * coach invited nobody (then it is the whole team's), or when its list was written before they joined; a count that couldn't be read
 * leaves nothing out.
 */
function isTheirs(e: EventRow, own: boolean, counts: ChAttendanceCounts | null, joinedAt: string | null): boolean {
  if (own) return true;
  if (e.event_type === 'meeting') return false;
  if (!counts || counts.coachInvited === 0) return true;
  return !joinedAt || !e.created_at || Date.parse(joinedAt) > Date.parse(e.created_at);
}

/**
 * The next few events still to come, soonest first. Classes are a player's own and never listed; neither is a cancelled or test
 * event. For a player, the events that are theirs, with their reply; for the team, all but a meeting with one person.
 */
export async function loadNextEvents(sb: Db, who: ChNextFor, now: string, timeZone: string): Promise<ChNextEvent[] | null> {
  try {
    const { playerId } = who;
    // A day early: an all-day date is stored as UTC midnight, which is before today began in the team's own zone.
    const from = `${isoDay(Date.parse(now) - 86_400_000, getValidTimezone(timeZone))}T00:00:00Z`;
    const { data, error } = await sb
      .from('golf_events')
      .select('id, title, event_type, start_time, end_time, all_day, location, requires_rsvp, created_at')
      .eq('team_id', who.teamId)
      .eq('is_test', false)
      .is('cancelled_at', null)
      .neq('event_type', CLASS_EVENT_TYPE)
      .or(`start_time.gte.${from},end_time.gte.${from}`)
      .order('start_time', { ascending: true })
      .limit(EVENTS_READ);
    if (error) return unread('loadNextEvents', error);
    const coming = ((data ?? []) as EventRow[]).flatMap((e) => {
      const day = upcomingDay(e, now, timeZone);
      return day ? [{ e, day }] : [];
    });
    if (!coming.length) return [];
    const ids = coming.map((c) => c.e.id);
    const [counts, own, member] = await Promise.all([
      loadAttendanceCounts(sb as Parameters<typeof loadAttendanceCounts>[0], ids),
      playerId ? sb.from('golf_event_attendance').select('event_id, status').eq('player_id', playerId).in('event_id', ids) : null,
      playerId ? sb.from('golf_team_members').select('joined_at').eq('team_id', who.teamId).eq('player_id', playerId).limit(1) : null,
    ]);
    if (own?.error) return unread('loadNextEvents', own.error);
    if (member?.error) return unread('loadNextEvents', member.error);
    // An event with no row in an answered count invites nobody.
    const countOf = (id: string) => (counts.kind === 'ok' ? (counts.byEvent.get(id) ?? NOBODY) : null);
    const mine = new Map(((own?.data ?? []) as Array<{ event_id: string; status: string | null }>).map((r) => [r.event_id, r.status]));
    const joinedAt = ((member?.data ?? []) as Array<{ joined_at: string | null }>)[0]?.joined_at ?? null;
    return coming
      .filter(({ e }) => (playerId ? isTheirs(e, mine.has(e.id), countOf(e.id), joinedAt) : e.event_type !== 'meeting' || (countOf(e.id)?.invited ?? 0) > 1))
      .sort((a, b) => a.day.localeCompare(b.day) || Number(!a.e.all_day) - Number(!b.e.all_day) || Date.parse(a.e.start_time) - Date.parse(b.e.start_time))
      .slice(0, NEXT_EVENTS)
      .map(({ e, day }) => ({
        id: e.id,
        title: e.title,
        type: e.event_type,
        startsAt: e.start_time,
        day,
        allDay: !!e.all_day,
        location: e.location?.trim() || null,
        // A reply is asked of someone on the list, or of everyone when there is no list.
        reply: playerId && e.requires_rsvp && (mine.has(e.id) || countOf(e.id)?.coachInvited === 0) ? replyOf(mine.get(e.id)) : null,
      }));
  } catch (err) {
    return unread('loadNextEvents', err);
  }
}
