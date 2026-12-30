/**
 * One word per state for a qualifier or a tournament (30 Dec 2026), so nobody meets "Concluded", "Completed" and "Final"
 * for the same thing on two screens. Each screen maps its own status with `qualifierState` or `tournamentState`; the words
 * live here only.
 *
 * - `past`: play is over for the day it was set for and something is still open. It is never "Live". The coach is told the
 *   job; a player only the fact, because the player cannot close it.
 * - `finished`: closed. Not "Final": a round already started can still be sent in after a qualifier closes, so "Final" is
 *   kept for one round's or one card's score, and for standings the coach has confirmed.
 */
export type ChEventState = 'upcoming' | 'today' | 'live' | 'past' | 'finished';
export type ChEventViewer = 'coach' | 'player';

/**
 * A qualifier's state. `ended` is `endedLive(...) != null` (its last day is over and it is still open). One that has begun is
 * live every day until then, whether or not a score is in yet.
 */
export function qualifierState(q: { status: 'upcoming' | 'in_progress' | 'completed'; ended: boolean; startsToday: boolean }): ChEventState {
  if (q.status === 'completed') return 'finished';
  if (q.ended) return 'past';
  if (q.status === 'in_progress') return 'live';
  return q.startsToday ? 'today' : 'upcoming';
}

/**
 * A tournament's state, from what `eventShow` already decides: `live` only while a round is in play today, `past` as soon as
 * any earlier round is still open, `finished` once every round is final. Between two rounds it is `upcoming`: name the next
 * round beside it ("Round 2 tomorrow").
 */
export function tournamentState(show: 'upcoming' | 'today' | 'live' | 'needs_closing' | 'final'): ChEventState {
  if (show === 'needs_closing') return 'past';
  return show === 'final' ? 'finished' : show;
}

const WORD: Record<ChEventState, string> = {
  upcoming: 'Upcoming',
  today: 'Today',
  live: 'Live',
  past: 'Not final yet',
  finished: 'Finished',
};

export function eventStateWord(state: ChEventState, viewer: ChEventViewer): string {
  return state === 'past' && viewer === 'coach' ? 'Needs closing' : WORD[state];
}

/** The Badge tone that goes with the word: green in play, amber when it waits on this coach, quiet otherwise. */
export function eventStateTone(state: ChEventState, viewer: ChEventViewer): 'accent' | 'warning' | 'neutral' {
  if (state === 'live' || state === 'today') return 'accent';
  return state === 'past' && viewer === 'coach' ? 'warning' : 'neutral';
}
