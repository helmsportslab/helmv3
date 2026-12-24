'use client';

import { completePracticeMakeup, setOwnWorkDone } from '@/app/golf/actions/practice-makeups';
import { isNoSignal } from './kept-scores';
import type { KeptTick, TickSend } from './kept-ticks';
import { chReport } from './track';

/**
 * Sends one kept tick for the person who marked it, as a kept score goes, its time with it: a "not done" older than the done
 * mark saved since is refused. Only a real refusal stops it from being sent again.
 */
export async function sendTick(writerId: string, t: KeptTick): Promise<TickSend> {
  const tick = { planId: t.planId, done: t.done, writerId, keptAt: t.keptAt, sentAt: Date.now() };
  const send = t.kind === 'makeup' ? completePracticeMakeup(tick) : setOwnWorkDone({ ...tick, blockId: t.blockId ?? '' });
  const r = await send.catch((err: unknown) => {
    if (isNoSignal(err)) throw err;
    chReport(err, { surface: 'practice.ownwork', action: 'practice.sendKept', severity: 'medium' });
    return null;
  });
  if (r?.success) return { status: 'sent' };
  // Someone else is signed in by now, or nobody: it stays here for whoever marked it.
  if (r?.notWriter) return { status: 'offline' };
  return !r || r.retry ? { status: 'later' } : { status: 'refused', error: r.error ?? 'Couldn’t mark it done. Try again.' };
}
