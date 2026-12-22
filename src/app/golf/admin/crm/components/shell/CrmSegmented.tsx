'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SEGMENTED_TABLIST_CLASS, segmentedTabClass } from '../../page-contracts';

export interface CrmSegOption<V extends string> {
  id: V;
  label: ReactNode;
  /** Shown after the label when it is more than zero. */
  count?: number;
  /** What the count means, for a screen reader: "waiting". */
  countLabel?: string;
}

/**
 * The CRM's one toggle (crm-clubhouse.css, .crm-seg). `tabs` swaps the panel under it, `choice` sets a value. Either way
 * it is one Tab stop, and the arrows, Home and End move the choice (WAI-ARIA tabs and radio group).
 */
export function CrmSegmented<V extends string>({
  label,
  value,
  options,
  onChange,
  kind = 'tabs',
  className,
}: {
  label: string;
  value: V;
  options: ReadonlyArray<CrmSegOption<V>>;
  onChange: (value: V) => void;
  kind?: 'tabs' | 'choice';
  className?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabs = kind === 'tabs';

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const last = options.length - 1;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (index === last ? 0 : index + 1)
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (index === 0 ? last : index - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null;
    const option = next === null ? undefined : options[next];
    if (next === null || !option) return;
    e.preventDefault();
    onChange(option.id);
    refs.current[next]?.focus();
  };

  return (
    <div role={tabs ? 'tablist' : 'radiogroup'} aria-label={label} className={cn(SEGMENTED_TABLIST_CLASS, className)}>
      {options.map((option, i) => {
        const on = option.id === value;
        return (
          <Button
            key={option.id}
            ref={(el) => { refs.current[i] = el; }}
            // In a form, a button without a type saves it.
            type="button"
            variant="ghost"
            role={tabs ? 'tab' : 'radio'}
            aria-selected={tabs ? on : undefined}
            aria-checked={tabs ? undefined : on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(option.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={segmentedTabClass(on)}
          >
            {option.label}
            {!!option.count && (
              <span className="crm-seg__n">
                {option.count}
                {option.countLabel && <span className="sr-only"> {option.countLabel}</span>}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
