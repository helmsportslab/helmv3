'use client';

import { useState } from 'react';
import { setOwnWorkDone } from '@/app/golf/actions/practice-own-work';
import type { ChOwnWorkItem } from '../../data/practice-followup';
import { Checkbox } from '../../ui/Checkbox';
import { useToast } from '../../ui/Toast';
import { isNoSignal } from '../../lib/kept-scores';
import { dropTick, keepTick, restoreTick, tickDone, tickKey, useKeptTicks } from '../../lib/kept-ticks';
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
  const kept = ticks.kept.filter((t) => t.kind === 'own' && t.planId === planId);
  const [opened] = useState(() => Date.now());
  // The tap being saved now, and what taps here have saved: over what the page read.
  const [pending, setPending] = useState<{ blockId: string; done: boolean } | null>(null);
  const [marked, setMarked] = useState<Record<string, { done: boolean; at: number }>>({});
  const isDone = (i: ChOwnWorkItem) => (pending?.blockId === i.blockId ? pending.done : tickDone(ticks, { kind: 'own', planId, blockId: i.blockId }, marked[i.blockId], opened, i.done));
  if (!items.length) return null;
  const count = items.filter(isDone).length;
  const mark = async ({ blockId, line }: ChOwnWorkItem, next: boolean) => {
    const tick = { kind: 'own' as const, planId, blockId };
    const saved = () => setMarked((m) => ({ ...m, [blockId]: { done: next, at: Date.now() } }));
    if (preview) return saved();
    setPending({ blockId, done: next });
    // Off the phone while this one is out, so an older tick can't be sent over it.
    const before = dropTick(key, tick);
    const r = await setOwnWorkDone({ planId, blockId, done: next, writerId: userId ?? undefined }).catch((err: unknown) => {
      if (isNoSignal(err) && keepTick(key, { ...tick, done: next, label: line })) return null;
      chReport(err, { surface: 'practice.ownwork', action: 'practice.ownWorkDone', severity: 'medium' });
      return { success: false as const, error: 'Couldn’t mark it done. Try again.' };
    });
    setPending(null);
    if (r?.success) saved();
    if (r && !r.success) {
      restoreTick(key, before);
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
            <Checkbox checked={isDone(i)} disabled={pending?.blockId === i.blockId} onChange={(next) => void mark(i, next)}>
              {i.line}
            </Checkbox>
          </li>
        ))}
      </ul>
      {kept.length > 0 && <KeptLine />}
    </section>
  );
}
