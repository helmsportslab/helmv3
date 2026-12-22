'use client';

import { useState } from 'react';
import { setOwnWorkDone } from '@/app/golf/actions/practice-makeups';
import type { ChOwnWorkItem } from '../../data/practice-followup';
import { Checkbox } from '../../ui/Checkbox';
import { useToast } from '../../ui/Toast';
import { isNoSignal } from '../../lib/kept-scores';
import { dropTick, keepTick, tickKey, useKeptTicks } from '../../lib/kept-ticks';
import { chReport } from '../../lib/track';
import { KeptLine } from './KeptSender';
import '../../styles/practice-followup.css';

/**
 * RULES F3: the player's own Own work lines on their plan page, each with a check. A tap marks it at once and puts it back if
 * the save fails, with a toast. With no signal the tick is kept on this phone and sent later (PRAC-C6). Only the player's own lines ever reach here (the read is their own rows).
 */
export function OwnWorkCheck({ planId, items, userId = null, preview = false }: { planId: string; items: ChOwnWorkItem[]; /** Who is signed in; null keeps nothing. */ userId?: string | null; preview?: boolean }) {
  const toast = useToast();
  const key = tickKey(userId);
  const ticks = useKeptTicks(key);
  const mine = (t: { kind: string; planId: string }) => t.kind === 'own' && t.planId === planId;
  const kept = ticks.kept.filter(mine);
  const refused = ticks.refused.filter(mine);
  // What was marked here since the page opened, over what the server said. A kept tick is one too, so once it is sent it stays.
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const news = kept.filter((k) => marked[k.blockId ?? ''] !== k.done);
  if (news.length) setMarked((m) => ({ ...m, ...Object.fromEntries(news.map((k) => [k.blockId, k.done])) }));
  const isDone = (i: ChOwnWorkItem) => (refused.some((r) => r.blockId === i.blockId) ? i.done : (marked[i.blockId] ?? i.done));
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;
  const count = items.filter(isDone).length;
  const mark = async (blockId: string, next: boolean) => {
    const tick = { kind: 'own' as const, planId, blockId };
    dropTick(key, tick);
    setMarked((m) => ({ ...m, [blockId]: next }));
    if (preview) return;
    setBusy(blockId);
    const r = await setOwnWorkDone({ planId, blockId, done: next }).catch((err: unknown) => {
      if (isNoSignal(err) && keepTick(key, { ...tick, done: next })) return null;
      chReport(err, { surface: 'practice.ownwork', action: 'practice.ownWorkDone', severity: 'medium' });
      return { success: false as const, error: 'Couldn’t mark it done. Try again.' };
    });
    setBusy(null);
    if (r && !r.success) {
      setMarked((m) => ({ ...m, [blockId]: !next }));
      toast({ tone: 'error', code: 'CH-17010', title: r.error ?? 'Couldn’t mark it done. Try again.' });
    }
  };
  return (
    <section className="art ch-prc-own" aria-labelledby="ch-prc-own-h">
      <header className="ch-prc-own__h">
        <h2 id="ch-prc-own-h">Your own work</h2>
        <span className="ch-num" aria-live="polite">
          {count} of {items.length} done
        </span>
      </header>
      <ul className="ch-prc-own__list">
        {items.map((i) => (
          <li key={i.blockId} data-done={isDone(i) ? 'true' : undefined}>
            <Checkbox checked={isDone(i)} disabled={busy === i.blockId} onChange={(next) => void mark(i.blockId, next)}>
              {i.line}
            </Checkbox>
          </li>
        ))}
      </ul>
      {kept.length > 0 && <KeptLine />}
    </section>
  );
}
