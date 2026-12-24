/**
 * Finished holes that are kept on this phone and have not reached the server yet (RND-C6).
 *
 * Finishing a hole used to hold the player on it until the server answered, so a dead spot on the course stopped the
 * round. Now the player goes on as soon as this phone holds the hole, and the hole waits here until a save carries it.
 * Every save sends the whole round, so any later save that lands clears the holes it carried; while a hole waits and
 * nothing else is being saved, it is sent again when the connection returns and every `RESEND_MS`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HoleStats } from '@/lib/types/golf';

/** How long the player waits for the server's answer on a finished hole before going on without it. */
export const HOLE_ANSWER_WAIT_MS = 3_000;
/** How long one save may take before it counts as lost and the next one may start. */
export const SAVE_TRY_LIMIT_MS = 20_000;
/** How often a waiting hole is sent again when no `online` event comes first. */
export const WAITING_HOLE_RESEND_MS = 20_000;

/**
 * What became of a finished hole's save.
 * `saved`: the server has it. `waiting`: it did not get through, and sending it again can work.
 * `refused`: sending it again can't work (the round changed elsewhere, was discarded or finished, or a hole is wrong).
 */
export type HoleSaveOutcome = 'saved' | 'waiting' | 'refused';

/** Shared by a finished hole's screen and its save: once the player has gone on, the save starts no further try. */
export interface HoleHandoff {
  left: boolean;
}

/**
 * Rejects when `work` has not settled within `ms`. It rejects as a `TimeoutError`, which `isUnreadableWriteFailure`
 * already reads as "the write may have landed", so a late landing is taken as this phone's own and not another device's.
 */
export function withinTryLimit<T>(work: Promise<T>, ms: number = SAVE_TRY_LIMIT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error('The save took too long');
      error.name = 'TimeoutError';
      reject(error);
    }, ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

type RoundHoles = ReadonlyArray<HoleStats | null | undefined>;

export interface WaitingHoles {
  /** The holes waiting, as positions in the round, lowest first. */
  waiting: number[];
  /** Keep a finished hole here until a save carries it. */
  hold: (holeIndex: number) => void;
  /** A save landed: every hole it carried as it stands now (`current`) is no longer waiting. */
  landed: (sent: RoundHoles, current: RoundHoles) => void;
  /** Whether any hole is waiting, read at call time. */
  any: () => boolean;
  /** How many holes are waiting, read at call time. */
  count: () => number;
}

/**
 * `send` carries the whole round as it stands and says what became of it; `canSend` is false while nothing may be
 * written (submitting, discarded, left, blocked, offline). Both are read at call time. `connected` is the connection
 * probe's answer: when it comes back, waiting holes go out.
 */
export function useWaitingHoles({
  send,
  canSend,
  connected = true,
}: {
  send: () => Promise<HoleSaveOutcome>;
  canSend: () => boolean;
  connected?: boolean;
}): WaitingHoles {
  const [waiting, setWaiting] = useState<number[]>([]);
  const held = useRef(new Set<number>());
  const sending = useRef(false);
  // A refused hole is not sent on its own again: the player has to act first, and finishing a hole starts it afresh.
  const refused = useRef(false);
  const latest = useRef({ send, canSend });
  latest.current = { send, canSend };

  const publish = useCallback(() => setWaiting([...held.current].sort((a, b) => a - b)), []);

  const hold = useCallback((holeIndex: number) => {
    held.current.add(holeIndex);
    refused.current = false;
    publish();
  }, [publish]);

  const landed = useCallback((sent: RoundHoles, current: RoundHoles) => {
    if (held.current.size === 0) return;
    let changed = false;
    // The same object, not only the same hole: an edit made after this save was built has not landed.
    for (const index of [...held.current]) {
      if ((sent[index] ?? null) === (current[index] ?? null)) changed = held.current.delete(index) || changed;
    }
    if (changed) publish();
  }, [publish]);

  const any = useCallback(() => held.current.size > 0, []);
  const count = useCallback(() => held.current.size, []);

  const resend = useCallback(async () => {
    if (held.current.size === 0 || sending.current || refused.current || !latest.current.canSend()) return;
    sending.current = true;
    try {
      if ((await latest.current.send()) === 'refused') refused.current = true;
    } catch {
      // It stays waiting; the next turn sends it again.
    } finally {
      sending.current = false;
    }
  }, []);

  const isWaiting = waiting.length > 0;
  useEffect(() => {
    if (!isWaiting) return;
    const go = () => void resend();
    const timer = window.setInterval(go, WAITING_HOLE_RESEND_MS);
    window.addEventListener('online', go);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', go);
    };
  }, [isWaiting, resend]);

  const wasConnected = useRef(connected);
  useEffect(() => {
    if (connected && !wasConnected.current) void resend();
    wasConnected.current = connected;
  }, [connected, resend]);

  return { waiting, hold, landed, any, count };
}
