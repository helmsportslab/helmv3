'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isoDay, weekdayMonthDay } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { dropKept, keptKey, restoreScore, sendStaleScore, useStaleScores, type StaleScore } from '../../lib/kept-scores';
import { dropTick, restoreTick, sendStaleTick, tickKey, useKeptTicks, type KeptTick } from '../../lib/kept-ticks';
import { scoreSender } from '../../lib/send-kept-scores';
import { sendTick } from '../../lib/send-kept-ticks';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { useToast } from '../../ui/Toast';
import { tickSays } from './KeptSender';
import '../../styles/practice-followup.css';
import '../../styles/practice-scores.css';

/** One thing that waited: a score, or a line of own work marked done or not done. */
interface Waiting {
  id: string;
  what: 'score' | 'mark';
  says: string;
  keptAt: number;
  send: () => Promise<{ status: string; error?: string }>;
  remove: () => void;
  restore: () => void;
}

const scoreSays = (s: StaleScore) => `${s.label?.drill ?? 'A drill score'}, ${s.label?.score ?? s.value}${s.label?.player ? ` for ${s.label.player}` : ''}`;

function scoreRow(userId: string, waiting: StaleScore): Waiting {
  const { planId, ...score } = waiting;
  const key = keptKey(userId, planId)!;
  return {
    id: `${planId}:${score.blockId}:${score.drillId}:${score.playerId}`,
    what: 'score',
    says: scoreSays(waiting),
    keptAt: score.keptAt,
    send: () => sendStaleScore(key, score, scoreSender(userId, planId)),
    remove: () => dropKept(key, score),
    restore: () => restoreScore(key, score),
  };
}

function tickRow(userId: string, tick: KeptTick): Waiting {
  const key = tickKey(userId)!;
  return {
    id: `${tick.kind}:${tick.planId}:${tick.blockId ?? ''}`,
    what: 'mark',
    says: tickSays(tick),
    keptAt: tick.keptAt,
    send: () => sendStaleTick(key, tick, (t) => sendTick(userId, t)),
    remove: () => void dropTick(key, tick),
    restore: () => restoreTick(key, tick),
  };
}

/** "A score was never sent", "3 scores were never sent", and once a mark is among them, what it is instead. */
function heading(list: Waiting[]): string {
  const scores = list.every((w) => w.what === 'score');
  if (list.length === 1) return scores ? 'A score was never sent' : 'Something you marked was never sent';
  return `${plural(list.length, scores ? 'score' : 'thing')} were never sent`;
}

/**
 * Drill scores and own work kept on this phone with no signal that waited more than a week. They no longer send by
 * themselves, and they never go away unsaid: the person who made them sends or deletes each one here. On Practice home it
 * lists every plan's; on a plan's own page (`planId`), that plan's. Nothing waiting draws nothing.
 */
export function WaitingScores({ userId, planId = null }: { userId: string; planId?: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const scores = useStaleScores(userId, planId);
  const ticks = useKeptTicks(tickKey(userId)).stale.filter((t) => !planId || t.planId === planId);
  const [busy, setBusy] = useState<string | null>(null);
  const waiting = [...scores.map((s) => scoreRow(userId, s)), ...ticks.map((t) => tickRow(userId, t))].sort((a, b) => a.keptAt - b.keptAt);
  if (!waiting.length) return null;
  const send = async (w: Waiting) => {
    if (busy) return;
    setBusy(w.id);
    const r = await w.send();
    setBusy(null);
    if (r.status === 'sent') return router.refresh();
    const it = w.what === 'score' ? 'The score' : `“${w.says}”`;
    haptic('error');
    toast({ tone: 'error', title: r.status === 'refused' ? `${it} wasn’t saved. ${r.error ?? ''}`.trim() : `${it} wasn’t sent. It’s still on this phone.` });
    // A refused mark means the page is behind: that line was marked since it was read.
    if (r.status === 'refused' && w.what === 'mark') router.refresh();
  };
  const remove = (w: Waiting) => {
    w.remove();
    toast({ title: w.what === 'score' ? 'Score deleted' : 'Deleted', action: { label: 'Undo', run: w.restore } });
  };
  return (
    <section className="art ch-prc-own" aria-labelledby="ch-prc-waiting-h" data-ch="waiting-scores">
      <h2 id="ch-prc-waiting-h" className="ch-prc-score__title">
        {heading(waiting)}
      </h2>
      <p className="ch-prc-note">
        {waiting.length === 1 ? 'It has been on this phone for more than a week, so it won’t send by itself. Send it or delete it.' : 'They have been on this phone for more than a week, so they won’t send by themselves. Send or delete each one.'}
      </p>
      <ul className="ch-prc-own__list">
        {/* One sent or deleted leaves in place and the rest close up; Undo brings it back the same way. */}
        <ListPresence>
        {waiting.map((w) => (
          <PresenceRow as="li" key={w.id} className="ch-prc-wait">
            <span className="ch-prc-wait__what">
              <b className="ch-num">{w.says}</b>
              <span className="ch-prc-fu__m">
                {w.what === 'score' ? 'Entered' : 'Marked'} {weekdayMonthDay(isoDay(w.keptAt))}
              </span>
            </span>
            <span className="ch-prc-wait__act">
              <Button data-ctl="CTL-P017-264" variant="ghost" aria={{ label: `Delete ${w.says}` }} disabled={busy === w.id} onClick={() => remove(w)}>
                Delete
              </Button>
              <Button data-ctl="CTL-P017-265" aria={{ label: `Send ${w.says}` }} busy={busy === w.id} disabled={!!busy && busy !== w.id} onClick={() => void send(w)}>
                Send
              </Button>
            </span>
          </PresenceRow>
        ))}
        </ListPresence>
      </ul>
    </section>
  );
}
