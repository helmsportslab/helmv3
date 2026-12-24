'use client';

import { useCallback, useEffect, useRef } from 'react';
import { endLiveRound, showLiveRound, type LiveRound } from '@/lib/native/live-round';
import { playOrder } from '@/lib/golf/round-session/play-order';
import type { HoleStats } from '@/lib/types/golf';
import type { ChRoundSession } from './session';

/** The round as the Lock Screen card says it, from the holes this phone has scored. */
export function liveRoundOf(
  session: Pick<ChRoundSession, 'round' | 'holes' | 'currentHoleIndex' | 'startHole'>,
  roundId: string,
  saved: { at: number; unsaved: number },
  phase: LiveRound['phase'],
): LiveRound {
  const { holes } = session;
  const scored = playOrder(holes.length, session.startHole ?? 1)
    .map((i) => holes[i])
    .flatMap((h) => (h && h.score != null ? [{ hole: h.number, strokes: h.score, par: h.par }] : []));
  const current = holes[session.currentHoleIndex] ?? holes[holes.length - 1];
  return {
    roundId,
    course: session.round.course,
    holeCount: holes.length,
    phase,
    hole: current?.number ?? 1,
    par: current?.par ?? 4,
    toPar: scored.reduce((sum, h) => sum + h.strokes - h.par, 0),
    thru: scored.length,
    strokes: scored.reduce((sum, h) => sum + h.strokes, 0),
    recent: scored,
    savedAt: saved.at,
    unsaved: saved.unsaved,
  };
}

/**
 * Keeps the iPhone's Lock Screen card on the round being scored (lib/native/live-round.ts; nothing on the web or a
 * build without it). `onHoleComplete` is the session's own, passed through unchanged; it only notes whether that hole
 * reached the server, so the card never claims a save that didn't happen.
 */
export function useLiveRound(session: ChRoundSession, roundId: string | null) {
  const latest = useRef(session);
  latest.current = session;
  const saved = useRef<{ at: number; waiting: Set<number> }>({ at: Date.now(), waiting: new Set() });
  const opened = useRef<string | null>(null);

  const card = useCallback(
    (id: string, phase: LiveRound['phase']) =>
      liveRoundOf(latest.current, id, { at: saved.current.at, unsaved: saved.current.waiting.size }, phase),
    [],
  );

  const playing = !session.completedRoundId;
  const current = roundId ? liveRoundOf(session, roundId, { at: 0, unsaved: 0 }, 'playing') : null;
  // What a change on the card looks like: the hole, the score and the holes not yet saved.
  const shown = current ? `${current.hole}:${current.par}:${current.thru}:${current.toPar}:${current.strokes}` : '';

  const show = useCallback(() => {
    if (!roundId) return;
    const open = opened.current !== roundId;
    opened.current = roundId;
    void showLiveRound(card(roundId, 'playing'), { open });
  }, [roundId, card]);

  useEffect(() => {
    if (playing) show();
  }, [playing, shown, show]);

  useEffect(() => {
    if (!playing && roundId) void endLiveRound({ final: card(roundId, 'posted') });
  }, [playing, roundId, card]);

  const onHoleComplete = useCallback(
    async (holeIndex: number, stats: HoleStats): Promise<boolean> => {
      saved.current.waiting.add(holeIndex);
      let ok = false;
      try {
        ok = await latest.current.onHoleComplete(holeIndex, stats);
        return ok;
      } finally {
        if (ok) {
          saved.current.waiting.delete(holeIndex);
          saved.current.at = Date.now();
        }
        show();
      }
    },
    [show],
  );

  return {
    onHoleComplete,
    /** Save for later landed: the card says the round isn't posted. */
    savedForLater: useCallback(() => {
      if (roundId) void endLiveRound({ final: card(roundId, 'notPosted') });
    }, [roundId, card]),
    /** The round was discarded: the card leaves at once. */
    discarded: useCallback(() => {
      if (roundId) void endLiveRound({ roundId });
    }, [roundId]),
  };
}
