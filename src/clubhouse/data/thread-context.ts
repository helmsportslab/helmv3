import type { SupabaseClient } from '@supabase/supabase-js';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { chReport } from '../lib/track';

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
}

export interface ChPlayerForm {
  /** The newest finished round of any length; null when there are none. */
  last: ChFormRound | null;
  /** The newest 18-hole rounds, oldest first, at most ten. */
  rounds: ChFormRound[];
}

export interface ChNextEvent {
  id: string;
  title: string;
  type: string;
  startsAt: string;
  allDay: boolean;
  location: string | null;
  /** The player's own reply; null for a team's list, or when no reply was asked for. */
  reply: 'accepted' | 'maybe' | 'declined' | 'pending' | null;
}

/** Whose calendar: one player's invitations, or the whole team's events. */
export type ChNextFor = { playerId: string } | { teamId: string };

type Db = SupabaseClient;

const ROUNDS_READ = 20;
export const FORM_ROUNDS = 10;
export const NEXT_EVENTS = 3;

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
}

/** Finished rounds as the card draws them: the newest one, and the 18-hole ones an average may be taken over. */
export function toPlayerForm(rows: readonly RoundRow[]): ChPlayerForm {
  const rounds = rows
    .filter((r): r is RoundRow & { total_score: number } => typeof r.total_score === 'number')
    .map((r) => ({ id: r.id, score: r.total_score, toPar: r.score_to_par, course: r.course_name?.trim() || null, date: r.round_date.slice(0, 10), holes: r.holes_played }));
  return { last: rounds[0] ?? null, rounds: rounds.filter((r) => r.holes === 18).slice(0, FORM_ROUNDS).reverse() };
}

/** A player's finished rounds, test rounds left out. Only a coach's Details asks; RLS answers for the players they coach. */
export async function loadPlayerForm(sb: Db, playerId: string): Promise<ChPlayerForm | null> {
  try {
    const { data, error } = await sb
      .from('golf_rounds')
      .select('id, total_score, score_to_par, course_name, round_date, holes_played')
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
  all_day: boolean | null;
  location: string | null;
  requires_rsvp: boolean | null;
}

const EVENT = 'id, title, event_type, start_time, all_day, location, requires_rsvp';

/** The reply as Calendar words it (data/calendar.ts `rsvpOf`, a server module this can't import). */
export function replyOf(status: string | null | undefined): NonNullable<ChNextEvent['reply']> {
  if (status === 'accepted' || status === 'attending') return 'accepted';
  if (status === 'tentative' || status === 'maybe') return 'maybe';
  if (status === 'declined' || status === 'not_attending' || status === 'excused') return 'declined';
  return 'pending';
}

const toNext = (e: EventRow, reply: ChNextEvent['reply']): ChNextEvent => ({
  id: e.id,
  title: e.title,
  type: e.event_type,
  startsAt: e.start_time,
  allDay: !!e.all_day,
  location: e.location?.trim() || null,
  reply,
});

/** The next few events that have not started, soonest first. Classes are a player's own and never listed; neither is a cancelled or test event. */
export async function loadNextEvents(sb: Db, who: ChNextFor, now: string): Promise<ChNextEvent[] | null> {
  try {
    if ('teamId' in who) {
      const { data, error } = await sb
        .from('golf_events')
        .select(EVENT)
        .eq('team_id', who.teamId)
        .eq('is_test', false)
        .is('cancelled_at', null)
        .neq('event_type', CLASS_EVENT_TYPE)
        .gte('start_time', now)
        .order('start_time', { ascending: true })
        .limit(NEXT_EVENTS);
      if (error) return unread('loadNextEvents', error);
      return ((data ?? []) as EventRow[]).map((e) => toNext(e, null));
    }
    const { data, error } = await sb
      .from('golf_event_attendance')
      .select(`status, event:golf_events!inner(${EVENT})`)
      .eq('player_id', who.playerId)
      .eq('event.is_test', false)
      .is('event.cancelled_at', null)
      .neq('event.event_type', CLASS_EVENT_TYPE)
      .gte('event.start_time', now)
      .order('event(start_time)', { ascending: true })
      .limit(NEXT_EVENTS);
    if (error) return unread('loadNextEvents', error);
    return ((data ?? []) as unknown as Array<{ status: string | null; event: EventRow }>).map((r) => toNext(r.event, r.event.requires_rsvp ? replyOf(r.status) : null));
  } catch (err) {
    return unread('loadNextEvents', err);
  }
}
