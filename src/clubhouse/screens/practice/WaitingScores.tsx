'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isoDay, weekdayMonthDay } from '../../lib/dates';
import { dropKept, keptKey, restoreScore, sendStaleScore, useStaleScores, type StaleScore } from '../../lib/kept-scores';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { scoreSender } from './KeptSender';
import '../../styles/practice-followup.css';
import '../../styles/practice-scores.css';

const says = (s: StaleScore) => `${s.label?.drill ?? 'A drill score'}, ${s.label?.score ?? s.value}${s.label?.player ? ` for ${s.label.player}` : ''}`;
const idOf = (s: StaleScore) => `${s.planId}:${s.blockId}:${s.drillId}:${s.playerId}`;

/**
 * Drill scores kept on this phone with no signal that waited more than a week. They no longer send by themselves, and they
 * never go away unsaid: the person who entered them sends or deletes each one here. On Practice home it lists every plan's;
 * on a plan's own page (`planId`), that plan's. Nothing waiting draws nothing.
 */
export function WaitingScores({ userId, planId = null }: { userId: string; planId?: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const waiting = useStaleScores(userId, planId);
  const [busy, setBusy] = useState<string | null>(null);
  if (!waiting.length) return null;
  const send = async (s: StaleScore) => {
    const key = keptKey(userId, s.planId);
    if (!key || busy) return;
    setBusy(idOf(s));
    const r = await sendStaleScore(key, s, scoreSender(userId, s.planId));
    setBusy(null);
    if (r.status === 'sent') return router.refresh();
    toast({ tone: 'error', title: r.status === 'refused' ? `The score wasn’t saved. ${r.error}` : 'The score wasn’t sent. It’s still on this phone.' });
  };
  const remove = (s: StaleScore) => {
    const key = keptKey(userId, s.planId);
    dropKept(key, s);
    const { planId: _plan, ...score } = s;
    toast({ title: 'Score deleted', action: { label: 'Undo', run: () => restoreScore(key, score) } });
  };
  const one = waiting.length === 1;
  return (
    <section className="art ch-prc-own" aria-labelledby="ch-prc-waiting-h" data-ch="waiting-scores">
      <h2 id="ch-prc-waiting-h" className="ch-prc-score__title">
        {one ? 'A score was never sent' : `${plural(waiting.length, 'score')} were never sent`}
      </h2>
      <p className="ch-prc-note">
        {one ? 'It has been on this phone for more than a week, so it won’t send by itself. Send it or delete it.' : 'They have been on this phone for more than a week, so they won’t send by themselves. Send or delete each one.'}
      </p>
      <ul className="ch-prc-own__list">
        {waiting.map((s) => (
          <li key={idOf(s)} className="ch-prc-wait">
            <span className="ch-prc-wait__what">
              <b className="ch-num">{says(s)}</b>
              <span className="ch-prc-fu__m">Entered {weekdayMonthDay(isoDay(s.keptAt))}</span>
            </span>
            <span className="ch-prc-wait__act">
              <Button data-ctl="CTL-P017-264" variant="ghost" aria={{ label: `Delete ${says(s)}` }} disabled={busy === idOf(s)} onClick={() => remove(s)}>
                Delete
              </Button>
              <Button data-ctl="CTL-P017-265" aria={{ label: `Send ${says(s)}` }} busy={busy === idOf(s)} disabled={!!busy && busy !== idOf(s)} onClick={() => void send(s)}>
                Send
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
