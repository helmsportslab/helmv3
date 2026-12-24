'use client';

/**
 * Team Hub "Next up": the pieces every tab draws (docs/clubhouse/team-hub SPEC 1 and 8): the card, its head, the filled
 * icon square, faces, a quiet line and a failed card.
 */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from '../../../ui/Icon';
import { RefreshNotice } from '../../../ui/RefreshNotice';
import { initials } from '../../../lib/hub-tab-logic';


/** One card in a tab. Its first-view entrance is the page's shared cascade (RD-011, lib/cascade.ts); tabs crossfade. */
export function HubStep({ children, className, as: Tag = 'div' }: { order: number; children: ReactNode; className?: string; as?: 'div' | 'section' }) {
  return <Tag className={className}>{children}</Tag>;
}

/** The filled forest square with an ivory glyph; `soft` is the pale well a list row uses. */
export function HubSquare({ icon, soft = false, size = 'md' }: { icon: LucideIcon; soft?: boolean; size?: 'md' | 'lg' }) {
  return (
    <span className={'ch-hn-sq' + (soft ? ' is-soft' : '') + (size === 'lg' ? ' is-lg' : '')} aria-hidden="true">
      <Icon icon={icon} size={size === 'lg' ? 24 : 16} />
    </span>
  );
}

/** A card: its heading (an h2 or h3), an aside on the right, then the body. */
export function HubCard({
  title,
  label,
  aside,
  id,
  level = 2,
  className,
  children,
}: {
  title?: string;
  /** The section's name when it draws no heading of its own. */
  label?: string;
  aside?: ReactNode;
  id?: string;
  level?: 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <section className={'ch-hn-card' + (className ? ` ${className}` : '')} aria-labelledby={title ? id : undefined} aria-label={title ? undefined : label}>
      {title ? (
        <div className="ch-hn-card__h">
          <H id={id} tabIndex={-1}>
            {title}
          </H>
          {aside ? <div className="ch-hn-card__aside">{aside}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A quiet line inside a card (New copy, SPEC 3.2 and 3.3): nothing is wrong, nothing is waiting. */
export function HubQuiet({ icon, code, children }: { icon: LucideIcon; /** The catalog's empty-state code (catalog/hub.md). */ code?: string; children: ReactNode }) {
  return (
    <p className="ch-hn-quiet" data-ch-code={code}>
      <Icon icon={icon} size={18} />
      <span>{children}</span>
    </p>
  );
}

/** A load failure's title in the one failure voice (#2910): "[Thing] didn’t load." ("Couldn’t" is for writes). */
export function hubLoadFailed(what: string): string {
  return `${what.charAt(0).toUpperCase()}${what.slice(1)} didn’t load.`;
}

/** A card whose read failed keeps its heading and says so (SPEC 8); the page's notice carries Try again when covered. */
export function HubFailed({ title, id, code, what, covered }: { title: string; id: string; code: string; what: string; covered: boolean }) {
  return (
    <HubCard title={title} id={id}>
      <RefreshNotice code={code} title={hubLoadFailed(what)} body="Everything else on this page is up to date." covered={covered} />
    </HubCard>
  );
}

/**
 * A date or a time never breaks inside itself on a phone (A24): "Mon, Nov 3" and "12:00 PM" keep their spaces as U+00A0,
 * and a line may break only after the " · " or " – " between them (the space before a separator is U+00A0 too, so a
 * wrapped line never opens on one).
 */
export const keepTokens = (text: string) =>
  text
    .split(/( · | – )/)
    .map((part, i) => (i % 2 ? '\u00a0' + part.slice(1) : part.replace(/ /g, '\u00a0')))
    .join('');

/** Up to `max` faces, then "+N" (SPEC 4's read line). `onForest` draws them on the focal card. */
export function HubFaces({ names, max = 3, onForest = false }: { names: ReadonlyArray<string>; max?: number; onForest?: boolean }) {
  const shown = names.slice(0, max);
  const more = names.length - shown.length;
  return (
    <span className={'ch-hn-faces' + (onForest ? ' is-forest' : '')} aria-hidden="true">
      {shown.map((n, i) => (
        <i key={`${n}-${i}`}>{initials(n)}</i>
      ))}
      {more > 0 ? <i className="is-more">+{more}</i> : null}
    </span>
  );
}

/** One initials coin (Waiting on's rows). */
export function HubCoin({ name }: { name: string }) {
  return (
    <span className="ch-hn-coin" aria-hidden="true">
      {initials(name)}
    </span>
  );
}
