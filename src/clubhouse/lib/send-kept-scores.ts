'use client';

import { recordDrillScore } from '@/app/golf/actions/practice-scores';
import { isNoSignal, keptKey, sendKeptScores, type KeptScore, type KeptSend } from './kept-scores';
import { chReport } from './track';

/**
 * Sends one plan's kept scores, oldest first: from Practice (KeptSender, Run) and before a sign-out (unsent-work). keptAt goes
 * with each, so a score entered since (another coach, another phone) is never overwritten by this older one; sentAt is this
 * phone's clock as it sends, which lets the server read keptAt on its own.
 * writerId is who entered them: the server saves a score only while that person is the one signed in, whatever this page thinks,
 * and otherwise it and the rest wait here for them. Only a real refusal (CH-17112, the server's own reason) stops a score from
 * being sent again: any other failure keeps it for the next try.
 */
export function sendPlanScores(writerId: string | null | undefined, planId: string): Promise<Array<KeptScore & { id: string }>> {
  return sendKeptScores(keptKey(writerId, planId), scoreSender(writerId, planId));
}

/** The send itself, for one of a plan's kept scores. */
export function scoreSender(writerId: string | null | undefined, planId: string): (score: KeptScore) => Promise<KeptSend> {
  return async (k) => {
    const r = await recordDrillScore({ planId, blockId: k.blockId, drillId: k.drillId, playerId: k.playerId, value: k.value, format: k.format, keptAt: k.keptAt, sentAt: Date.now(), writerId: writerId ?? '' }).catch((err: unknown) => {
      if (isNoSignal(err)) throw err;
      chReport(err, { surface: 'practice.scores', action: 'practice.sendKept', severity: 'medium' });
      return null;
    });
    if (r?.success) return { status: 'sent', id: r.id };
    // Someone else is signed in by now, or nobody: it stays here for its writer, like one with no signal.
    if (r?.notWriter) return { status: 'offline' };
    return r?.code === 'CH-17112' ? { status: 'refused', error: r.error ?? 'Couldn’t save the score.' } : { status: 'later' };
  };
}
