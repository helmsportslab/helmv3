'use client';

import { RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { completePracticeMakeup } from '@/app/golf/actions/practice-makeups';
import type { ChMyMakeup } from '../../data/practice-followup';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { InlineNotice } from '../../ui/Notices';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { isNoSignal } from '../../lib/kept-scores';
import { dropTick, keepTick, restoreTick, sameTick, tickDone, tickKey, useKeptTicks } from '../../lib/kept-ticks';
import { chReport } from '../../lib/track';
import { useChPhone } from '../../lib/use-phone';
import { useRefresh } from '../../lib/use-refresh';
import '../../styles/practice-followup.css';
import { KeptLine } from './KeptSender';

/**
 * RULES F4, the player's side: each make-up their coach sent, on Practice home ("Make-up · due Fri"), with what to do and
 * Mark done. There is no page of its own: the card is the make-up. `items` null: the read failed, so the section says the
 * make-ups didn't load (CH-17215) instead of leaving them off as if there were none.
 */
export function MakeupCards({ items, userId = null, preview = false }: { items: ChMyMakeup[] | null; /** Who is signed in; null keeps nothing on the phone. */ userId?: string | null; preview?: boolean }) {
  const phone = useChPhone();
  const { refresh, refreshing } = useRefresh();
  if (items === null) {
    return (
      <section className="ch-prc-sec" aria-labelledby="ch-prc-mk">
        <h2 id="ch-prc-mk">Make-ups</h2>
        <InlineNotice code="CH-17215" title="Your make-ups didn’t load" body="Any make-up your coach sent is still there. Try again." onRetry={refresh} retrying={refreshing} />
      </section>
    );
  }
  if (!items.length) return null;
  return (
    <section className="ch-prc-sec" aria-labelledby="ch-prc-mk">
      <h2 id="ch-prc-mk">Make-ups</h2>
      <div className={'ch-prc-mk' + (phone ? ' is-phone' : '')}>
        {items.map((m) => (
          <MakeupCard key={m.id} item={m} userId={userId} preview={preview} />
        ))}
      </div>
    </section>
  );
}

function MakeupCard({ item, userId, preview }: { item: ChMyMakeup; userId: string | null; preview: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const key = tickKey(userId);
  const tick = { kind: 'makeup' as const, planId: item.id, blockId: null };
  const ticks = useKeptTicks(key);
  const kept = ticks.kept.find((t) => sameTick(t, tick));
  const [opened] = useState(() => Date.now());
  // What a tap here has saved: over what the page read.
  const [saved, setSaved] = useState<{ done: boolean; at: number } | null>(null);
  const done = tickDone(ticks, tick, saved, opened, item.done);
  const [busy, setBusy] = useState(false);
  const mark = async (next: boolean) => {
    if (preview) return setSaved({ done: next, at: Date.now() });
    setBusy(true);
    // Off the phone while this one is out, so an older tick can't be sent over it.
    const before = dropTick(key, tick);
    const r = await completePracticeMakeup({ planId: item.id, done: next, writerId: userId ?? undefined }).catch((err: unknown) => {
      if (isNoSignal(err) && keepTick(key, { ...tick, done: next, label: item.title })) return null;
      chReport(err, { surface: 'practice.makeups', action: 'practice.makeupDone', severity: 'medium' });
      return { success: false as const, error: 'Couldn’t mark the make-up done. Try again.' };
    });
    setBusy(false);
    // Kept on this phone: the card reads as marked and says so. No haptic, because nothing is saved yet.
    if (!r) return;
    if (!r.success) {
      restoreTick(key, before);
      haptic('error');
      return toast({ tone: 'error', code: 'CH-17010', title: r.error ?? 'Couldn’t mark the make-up done. Try again.' });
    }
    // The write landed: its outcome is the key's one haptic, so the key itself stays silent (no feel).
    haptic('success');
    setSaved({ done: next, at: Date.now() });
    router.refresh();
  };
  return (
    <article className="art ch-prc-mk__card" data-done={done ? 'true' : undefined} aria-labelledby={`ch-mk-${item.id}`}>
      <header className="ch-prc-mk__h">
        <div>
          <span className="ch-prc-mk__k">Make-up · {item.due}</span>
          <h3 id={`ch-mk-${item.id}`}>{item.title.replace(/^Make-up · /, '')}</h3>
          <span className="ch-num ch-prc-fu__m">{item.minutes} min</span>
        </div>
        {done ? <Badge tone="positive">Done</Badge> : item.overdue ? <Badge tone="warning">Overdue</Badge> : null}
      </header>
      {!done && item.stops && item.stops.length > 0 && (
        <ol className="ch-prc-mk__stops">
          {item.stops.map((s) => (
            <li key={s.key}>
              <span className="ch-num ch-prc-fu__m">{s.minutes} min</span>
              <div>
                <div className="pl">{s.title}</div>
                {(s.line || s.place) && <div className="dr">{[s.line, s.place].filter(Boolean).join(' · ')}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {kept && <KeptLine />}
      {done ? (
        <Button data-ctl="CTL-P017-109" variant="ghost" size="sm" leftIcon={RotateCcw} busy={busy} onClick={() => void mark(false)} className="ch-prc-mk__go">
          Not done yet
        </Button>
      ) : (
        <Button data-ctl="CTL-P017-110" variant="primary" busy={busy} onClick={() => void mark(true)} className="ch-prc-mk__go">
          Mark done
        </Button>
      )}
    </article>
  );
}
