'use client';

import { useEffect } from 'react';
import { forgetOpenRound, rememberOpenRound } from '@/lib/native/open-round';

export interface OpenRoundState {
  /** A round is being played: past setup, not posted. */
  playing: boolean;
  roundId: string | null;
  course: string;
  /** The hole's number on the card. */
  hole: number;
}

/**
 * Keeps the iPhone app's note of the open round and hole current, for the page it shows when it is opened with no
 * signal (src/lib/native/open-round.ts). Posting the round or leaving its screen drops the note; an app that is closed
 * or killed mid-round runs no cleanup, so the note is there next time, which is what it is for.
 */
export function useOpenRound({ playing, roundId, course, hole }: OpenRoundState): void {
  useEffect(() => {
    if (!playing) return;
    return () => void forgetOpenRound();
  }, [playing]);
  useEffect(() => {
    if (playing) rememberOpenRound({ roundId, course, hole });
  }, [playing, roundId, course, hole]);
}
