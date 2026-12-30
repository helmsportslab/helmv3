'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LiveShareResult } from '@/app/golf/actions/round-live';
import { SHARE_COPY } from '../../../live/copy';
import type { LiveShare } from '../../../live/model';
import type { LiveSharePorts } from '../../../live/share-ports';
import { chReport } from '../../../lib/track';
import { useToast } from '../../../ui/Toast';

/** How long Start waits for the level to be set before the round opens anyway, with the notice. */
export const START_SHARE_WAIT_MS = 8_000;

type Failure = Extract<LiveShareResult, { success: false }>;
/** What a send came to: null when nobody sees the round at any other level, 'lost' when the request was dropped. */
type Outcome = Failure | 'lost' | null;

export interface StartShare {
  /** The level setup showed as Start was pressed; null where it drew no choice (nothing is sent then). */
  choose: (level: LiveShare | null) => void;
  /** Sets that level on the round Start opened. Never rejects and never holds the round longer than the wait. */
  settle: (roundId: string) => Promise<void>;
  /** The ports for the round's own Sharing sheet: a change made there replaces whatever Start was still trying to set. */
  ports: LiveSharePorts;
}

/**
 * The level round setup showed, set on the round itself before it opens (CH-16689). The database holds a setup choice
 * only for a round it is about to make; a round it already had (saved earlier with no shots, and picked up again by the
 * same start) keeps its own level, so the player could be shown one level while the round stayed at another. The newest
 * choice always wins: one from the Sharing sheet waits for a send still on its way and ends the notice's Try again.
 */
export function useStartShare(ports: LiveSharePorts): StartShare {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const chosen = useRef<LiveShare | null>(null);
  /** The newest choice's number: an older one's answer, or its Try again, does nothing. */
  const turn = useRef(0);
  const sending = useRef<Promise<void> | null>(null);
  const notice = useRef<AbortController | null>(null);
  /** Moves when the round's level changed after it opened, so the Sharing row reads it again. */
  const [landed, setLanded] = useState(0);

  const nextTurn = useCallback(() => {
    notice.current?.abort();
    notice.current = null;
    turn.current += 1;
    return turn.current;
  }, []);
  useEffect(() => () => void nextTurn(), [nextTurn]);

  /** One at a time, in the order they were made. */
  const send = useCallback<LiveSharePorts['setShare']>(
    (roundId, share, remember) => {
      const run = () => ports.setShare(roundId, share, remember);
      const request = sending.current ? sending.current.then(run) : run();
      const done = request.then(
        () => undefined,
        () => undefined,
      );
      sending.current = done;
      void done.then(() => {
        if (sending.current === done) sending.current = null;
      });
      return request;
    },
    [ports],
  );

  const apply = useCallback(
    async (roundId: string, share: LiveShare): Promise<void> => {
      const mine = nextTurn();
      const sent: Promise<Outcome> = send(roundId, share, false).then(
        // `unseen`: the round is on nobody's live view (no team, or too old for one), so there is nothing to warn about.
        (r) => (r.success || r.unseen ? null : r),
        (error: unknown) => {
          chReport(error, { surface: 'rounds.start', action: 'rounds.setLiveShare', severity: 'medium' });
          return 'lost' as const;
        },
      );
      let timer: ReturnType<typeof setTimeout> | undefined;
      const outcome = await Promise.race([
        sent,
        new Promise<'waiting'>((resolve) => {
          timer = setTimeout(() => resolve('waiting'), START_SHARE_WAIT_MS);
        }),
      ]);
      clearTimeout(timer);
      if (turn.current !== mine) return;
      if (outcome === null) {
        setLanded((n) => n + 1);
        return;
      }
      const refusal = typeof outcome === 'string' ? null : outcome;
      // Too many changes on this round, or sharing not there: the same request can only be refused again.
      const final = refusal !== null && refusal.code !== 'CH-16664';
      const shown = new AbortController();
      notice.current = shown;
      toastRef.current({
        tone: 'error',
        title: SHARE_COPY.startFailed,
        body: final ? refusal.error : SHARE_COPY.startHint(share),
        code: 'CH-16689',
        reported: outcome === 'lost',
        signal: shown.signal,
        action: final
          ? undefined
          : {
              label: 'Try again',
              run: () => {
                if (turn.current === mine) void apply(roundId, share);
              },
            },
      });
      if (outcome !== 'waiting') return;
      void sent.then((late) => {
        if (late !== null || turn.current !== mine) return;
        shown.abort();
        setLanded((n) => n + 1);
      });
    },
    [nextTurn, send],
  );

  const choose = useCallback((level: LiveShare | null) => {
    chosen.current = level;
  }, []);
  const settle = useCallback(
    async (roundId: string) => {
      if (chosen.current !== null) await apply(roundId, chosen.current);
    },
    [apply],
  );
  const wrapped = useMemo<LiveSharePorts>(
    () => ({
      ...ports,
      setShare: async (roundId, share, remember) => {
        nextTurn();
        const result = await send(roundId, share, remember);
        // Refused: what the round is at may be what Start's own send left, which the sheet hasn't read.
        if (!result.success) setLanded((n) => n + 1);
        return result;
      },
    }),
    // `landed` is what makes these new ports, which is what makes the Sharing row read the level again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ports, nextTurn, send, landed],
  );
  return { choose, settle, ports: wrapped };
}
