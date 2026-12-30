import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { BackStep } from './BackStep';
import { SectionHeader } from './Header';
import { Icon } from './Icon';

/**
 * The Ledger section (owner, 2026-10-07: "flush, not so card heavy"): a heading on the canvas over an engraved rule,
 * with a caption under it and the section's actions on the right; the body sits flush below, with no card. Keep a
 * card only for a real object inside it (a scorecard, a table that scrolls, a form, a dialog).
 */
export function Section({
  id,
  title,
  meta,
  actions,
  className,
  children,
}: {
  id?: string;
  title?: ReactNode;
  /** One caption under the heading: a count, a window, a source. */
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const head = title || actions;
  // The section's head is the header system's section level (dsx-08, ui/Header.tsx), keeping the `.ch-sec__*` hooks
  // that pages place it by.
  return (
    <section className={'ch-sec' + (className ? ` ${className}` : '')} aria-labelledby={id && title ? `${id}-t` : undefined}>
      {head && (
        <SectionHeader
          title={title}
          titleId={id && title ? `${id}-t` : undefined}
          meta={meta}
          toolbar={actions}
          slots={{ root: 'ch-sec__head', text: 'ch-sec__titles', title: 'ch-sec__title', meta: 'ch-sec__meta', end: 'ch-sec__actions' }}
        />
      )}
      {children}
    </section>
  );
}

/** The way back from a sub-screen, above its page head: a quiet link with the parent's name. */
export function BackLink({ href, onClick, className, children, 'data-ctl': ctl }: { href?: string; onClick?: () => void; className?: string; children: ReactNode; 'data-ctl'?: string }) {
  // CONS-29: the one desktop back: a link to the parent page, or a button that steps back inside one (a picker, a panel).
  const cls = 'ch-backlink' + (className ? ` ${className}` : '');
  const body = (
    <>
      <Icon icon={ChevronLeft} size={16} />
      {children}
    </>
  );
  return href ? (
    <BackStep href={href} className={cls} data-ctl={ctl}>
      {body}
    </BackStep>
  ) : (
    <button type="button" className={cls} data-ctl={ctl} onClick={onClick}>
      {body}
    </button>
  );
}
