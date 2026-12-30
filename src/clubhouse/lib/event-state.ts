/**
 * One word per state for a qualifier or a tournament (30 Dec 2026), so a coach never meets "Concluded", "Completed" and
 * "Final" for the same thing on two screens. Each screen maps its own status onto a state; the words live here only.
 *
 * - `past`: the last day has gone and the coach has not finished it. It is never "Live". The coach is told the job, a
 *   player only the fact, because the player cannot close it.
 * - `finished`: the coach has closed it. Not "Final": a round already started can still be sent in after that, so
 *   "Final" is kept for one round's or one card's score, and for standings the coach has confirmed.
 */
export type ChEventState = 'upcoming' | 'today' | 'live' | 'past' | 'finished';
export type ChEventViewer = 'coach' | 'player';

const WORD: Record<ChEventState, string> = {
  upcoming: 'Upcoming',
  today: 'Today',
  live: 'Live',
  past: 'Past last day',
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
