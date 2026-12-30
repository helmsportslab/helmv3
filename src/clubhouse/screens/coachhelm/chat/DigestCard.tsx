'use client';

import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useState } from 'react';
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

export function AskDigestCard({ digest, show, onPick = fillAsk }: { digest: ChAskDigest; /** How many lines show before "N more" (option A's home); all of them when absent, or when only one would be left over. */ show?: number; /** What a line's tap does with its question: the home's sheet closes first, so the box can take the words. */ onPick?: (question: string) => void }) {
  const [all, setAll] = useState(false);
  const folded = !all && show !== undefined && digest.lines.length > show + 1;
  const lines = folded ? digest.lines.slice(0, show) : digest.lines;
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
        {lines.map((l) => (
          <li key={l.id}>
            <button data-ctl="CTL-P013-311"
              type="button"
              data-ch-ask-source=""
              aria-label={`${l.text} Ask: ${l.question}`}
              onClick={() => {
                haptic('select');
                onPick(l.question);
              }}
            >
              <span>{l.text}</span>
              <Icon icon={ArrowUpRight} size={16} />
            </button>
          </li>
        ))}
        {folded && (
          <li>
            <button
              data-ctl="CTL-P013-344"
              type="button"
              className="ch-ak-digest__more"
              aria-expanded={false}
              onClick={() => {
                haptic('select');
                setAll(true);
              }}
            >
              <span>{digest.lines.length - lines.length} more</span>
              <Icon icon={ChevronDown} size={16} />
            </button>
          </li>
        )}
      </ul>
      <small className="ch-ak-digest__foot">Computed from your team&rsquo;s rounds · tap a line to ask about it</small>
    </section>
  );
}
