'use client';

import { History } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatClock } from '../lib/dates';
import { useChClock } from '../lib/use-clock';
import { Button } from './Button';
import { Icon } from './Icon';

/**
 * A draft this device kept, offered back when its form opens again (KB-3, KB-4; lib/use-local-draft.ts): what it is,
 * that nothing was sent or saved, and two answers. Continue (or "Use draft") is the primary; Start over drops it. Sits
 * at the top of the form it belongs to, in the inset well, so it reads as part of the form and never as an error.
 */
export function DraftOffer({
  title,
  body,
  useLabel = 'Continue',
  freshLabel = 'Start over',
  onUse,
  onFresh,
}: {
  title: string;
  body: ReactNode;
  useLabel?: string;
  freshLabel?: string;
  onUse: () => void;
  onFresh: () => void;
}) {
  return (
    <section className="ch-draft-offer" aria-label={title}>
      <Icon icon={History} size={16} className="ch-draft-offer__icon" />
      <div className="ch-draft-offer__txt">
        <p className="ch-draft-offer__title">{title}</p>
        <p className="ch-draft-offer__body">{body}</p>
      </div>
      <div className="ch-draft-offer__act">
        <Button data-ctl="CTL-P000-058" variant="ghost" size="sm" onClick={onFresh}>
          {freshLabel}
        </Button>
        <Button data-ctl="CTL-P000-059" variant="secondary" size="sm" feel="select" onClick={onUse}>
          {useLabel}
        </Button>
      </div>
    </section>
  );
}

/** The quiet line under a form's primary action once its draft is kept: "Draft kept on this device · 2:41 PM". */
export function DraftKept({ at, children }: { at: number | null; children?: ReactNode }) {
  const clock = useChClock();
  if (at == null) return null;
  return (
    <p className="ch-draft-kept">
      {children ?? <>Draft kept on this device · <span className="ch-num">{formatClock(at, undefined, clock)}</span></>}
    </p>
  );
}
