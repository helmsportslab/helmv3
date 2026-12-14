'use client';

import { ArrowUpRight } from 'lucide-react';
import type { ChAskDigest } from '../../../data/coachhelm-chat-shape';
import { haptic } from '../../../lib/haptics';
import { Icon } from '../../../ui/Icon';

/**
 * The post-event digest at the top of Ask's home (coach only; CoachHelm Ask digests, owner request 11 Dec 2026). Two to six lines the
 * cron computed after a tournament or qualifier finished. A line puts its question in the message box and focuses it, the way a chart
 * mark's "Ask about this" does (`ch-ask-fill`): it never sends on its own, so the coach can edit the question first.
 */
export function fillAsk(question: string): void {
  window.dispatchEvent(new CustomEvent('ch-ask-fill', { detail: question }));
}

export function AskDigestCard({ digest }: { digest: ChAskDigest }) {
  const kind = digest.eventKind === 'qualifier' ? 'Qualifier' : 'Tournament';
  return (
    <section className="ch-ak-digest" aria-label={`${digest.eventName} digest`} data-ch="ask-digest" data-ch-code="CH-13901">
      <header>
        <b>{digest.eventName}</b>
        <small>
          {kind} digest · {digest.finishedLabel}
        </small>
      </header>
      <ul>
        {digest.lines.map((l) => (
          <li key={l.id}>
            <button data-ctl="CTL-P013-311"
              type="button"
              data-ch-ask-source=""
              aria-label={`${l.text} Ask: ${l.question}`}
              onClick={() => {
                haptic('select');
                fillAsk(l.question);
              }}
            >
              <span>{l.text}</span>
              <Icon icon={ArrowUpRight} size={16} />
            </button>
          </li>
        ))}
      </ul>
      <small className="ch-ak-digest__foot">Computed from your team&rsquo;s rounds · tap a line to ask about it</small>
    </section>
  );
}
