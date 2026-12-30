'use client';

import { useEffect, useState } from 'react';
import { CH_DUR } from '../../lib/motion';
import { replyLock, type ChCalEvent, type ChRsvp } from './model';

/**
 * CAL-12: the player's own answer on an event's row, kept as a mark until the event starts: Going in green, Maybe and
 * Can't make it neutral. "pending" while their reply is owed or once it is past (the Reply badge says the former). Null
 * for a coach, an event that doesn't ask for replies, a cancelled one, or one the player isn't asked to.
 */
export function myAnswer(
  e: Pick<ChCalEvent, 'rsvpRequired' | 'cancelled' | 'people' | 'openReply' | 'rsvp' | 'startIso' | 'allDay' | 'date' | 'start' | 'span'>,
  viewerId: string | null,
  now: { date: string; hour: number; ms?: number },
): ChRsvp | null {
  if (!viewerId || !e.rsvpRequired || e.cancelled) return null;
  const answer = e.rsvp[viewerId] ?? 'pending';
  if (answer === 'pending' && !e.people.includes(viewerId) && !e.openReply) return null;
  // The mark stays until the event starts, past any reply deadline.
  if (replyLock({ ...e, rsvpDeadline: null }, now) === 'started') return null;
  return answer;
}

/**
 * CAL-12: rows whose player answer changed since the last render (a reply confirmed by the re-read), mapped to the answer
 * they had before, for the reveal's 525 ms (`CH_DUR.reveal`), then empty again. Never on first paint, and only for the
 * keys given (the viewer's own answers), so other players' replies arriving on the same read never land. The hold is a
 * timer, as the changed wash's: under Reduce Motion and Animations off the swap still shows; only its fade goes.
 */
export function useAnswerLandings(answers: ReadonlyMap<string, ChRsvp>): ReadonlyMap<string, ChRsvp> {
  const sig = [...answers].map(([k, v]) => `${k}=${v}`).join('|');
  const [seen, setSeen] = useState(sig);
  const [prev, setPrev] = useState(answers);
  const [landing, setLanding] = useState<ReadonlyMap<string, ChRsvp>>(() => new Map());
  if (seen !== sig) {
    const next = new Map<string, ChRsvp>();
    for (const [k, v] of answers) {
      const was = prev.get(k);
      if (was !== undefined && was !== v) next.set(k, was);
    }
    setSeen(sig);
    setPrev(answers);
    if (next.size) setLanding(next);
  }
  useEffect(() => {
    if (!landing.size) return;
    const t = window.setTimeout(() => setLanding(new Map()), CH_DUR.reveal * 1000);
    return () => window.clearTimeout(t);
  }, [landing]);
  return landing;
}
