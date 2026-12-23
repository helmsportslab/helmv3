'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { completePracticeMakeup, setOwnWorkDone } from '@/app/golf/actions/practice-makeups';
import { recordDrillScore } from '@/app/golf/actions/practice-scores';
import { isNoSignal, keptKey, keptPlans, refusedScores, sendKeptScores, type KeptScore, type KeptSend } from '../../lib/kept-scores';
import { sendKeptTicks, tickKey, type KeptTick, type RefusedTick, type TickSend } from '../../lib/kept-ticks';
import { chReport } from '../../lib/track';
import { useToast } from '../../ui/Toast';
import '../../styles/practice-scores.css';

/** What a player reads under something kept on this phone. */
export function KeptLine() {
  return (
    <p className="ch-prc-score__keptline" role="status">
      Saved on this phone. It sends when you have signal.
    </p>
  );
}

/** Runs `drain` when the page opens, when the phone is back online and when the page comes back into view. */
export function useWhenConnected(drain: () => void): void {
  useEffect(() => {
    const go = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      drain();
    };
    const seen = () => {
      if (document.visibilityState === 'visible') go();
    };
    go();
    window.addEventListener('online', go);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('online', go);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [drain]);
}

/**
 * Sends one plan's kept scores, oldest first. keptAt goes with each, so a score entered since (another coach, another phone)
 * is never overwritten by this older one; sentAt is this phone's clock as it sends, which lets the server read keptAt on its own.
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

/** A kept tick said away from its own line: "Putting ladder, done". */
export const tickSays = (t: KeptTick) => `${t.label ?? (t.kind === 'makeup' ? 'A make-up' : 'Your own work')}, ${t.done ? 'done' : 'not done'}`;

/** What the server refused of a person's kept ticks, each by name: a tick is never dropped without them seeing it. */
const refusedWords = (refused: RefusedTick[]) => refused.map((t) => `“${tickSays(t)}” wasn’t saved. ${t.error}`).join(' ');

/**
 * PRAC-C6: sends everything a person kept on this phone with no signal, whichever practice it was for: scores, own work and
 * make-ups. It sits on both roles' Practice home and the player's plan page, so opening one is enough. What goes lands silently
 * (the tap already happened); what the server refuses is said once. `planId` is the plan on screen, whose score rows say
 * their own refusals.
 */
export function KeptSender({ userId, planId = null }: { userId: string; planId?: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const latest = useRef(toast);
  const alive = useRef(true);
  useEffect(() => {
    latest.current = toast;
  }, [toast]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const drain = useCallback(() => {
    void (async () => {
      let sent = 0;
      for (const plan of keptPlans(userId)) {
        const key = keptKey(userId, plan);
        const started = Date.now();
        sent += (await sendPlanScores(userId, plan)).length;
        const refused = refusedScores(key).filter((r) => r.refusedAt >= started);
        if (plan !== planId && alive.current && refused[0]) latest.current({ tone: 'error', title: `A score kept on this phone wasn’t saved. ${refused[0].error}` });
      }
      const ticks = await sendKeptTicks(tickKey(userId), (t) => sendTick(userId, t));
      // Said even when the player has moved on to another page: the tick is gone from this phone.
      if (ticks.refused.length) latest.current({ tone: 'error', code: 'CH-17010', title: refusedWords(ticks.refused) });
      // A refusal means the page is behind too: something was marked since it was read.
      if (alive.current && sent + ticks.sent + ticks.refused.length > 0) router.refresh();
    })();
  }, [userId, planId, router]);
  useWhenConnected(drain);
  return null;
}
