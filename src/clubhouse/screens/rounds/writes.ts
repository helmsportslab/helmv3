'use client';

import { deleteInProgressRound } from '@/app/golf/actions/round-partial';
import { endLiveRound } from '@/lib/native/live-round';
import { forgetOpenRound } from '@/lib/native/open-round';
import { deleteOfflineRound } from '@/lib/offline/indexed-db';
import { clearEmergencySave, markRoundDiscarded } from '@/lib/utils/emergency-save';
import { chReport } from '../../lib/track';
import type { ServerResult } from '../../lib/use-action';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';

/**
 * Every Rounds library write, as the page calls it. The live set is the
 * action the legacy library's Discard uses, unchanged (one write path per
 * behaviour). Preview and tests pass their own set.
 */
export interface ChRoundsWrites {
  discard(roundId: string, playerId: string): Promise<ServerResult>;
}

export const LIVE_ROUNDS_WRITES: ChRoundsWrites = {
  async discard(roundId, playerId) {
    const res = await deleteInProgressRound(roundId);
    if (res.success) {
      // The device's emergency copy goes too, or the next New round would offer to restore a round that no longer exists.
      clearEmergencySave(roundId, playerId);
      // A round screen open in another tab must not re-create it on its next save, and a failed-submit entry queued
      // for it must not sync it back (swap audit R-4, R-10).
      markRoundDiscarded(roundId, playerId);
      // The iPhone app's no-signal page would go on saying this round is saved.
      void forgetOpenRound();
      void endLiveRound({ roundId });
      // The discard mark above keeps the queue from syncing it back, so a copy left in the queue is reported, not fatal.
      void Promise.resolve()
        .then(() => deleteOfflineRound(roundId))
        .catch((err: unknown) => chReport(err, { surface: 'rounds.library', action: 'rounds.discard.deleteOffline', severity: 'medium' }));
      // The sections held from before still list the round (A21).
      invalidatePrefetchTabs();
    }
    return res;
  },
};
