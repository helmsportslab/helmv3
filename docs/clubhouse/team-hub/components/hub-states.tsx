'use client';

/**
 * Team Hub "Next up": loading, failed and empty states (SPEC.md §8 and each tab's empty). Proposal: not compiled. Paths
 * are as they would be under src/clubhouse/screens/hub/. Copy from hub-copy.ts.
 */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/Button';
import { HUB_COPY, fill } from './hub-copy';
import { listInWords } from '../../lib/hub-tab-logic';

/** The filled forest icon square; `size` 'lg' for an empty state. */
export function HubIconSquare({ icon, size = 'md' }: { icon: LucideIcon; size?: 'md' | 'lg' }) {
  return (
    <span className={'ch-hub-sq' + (size === 'lg' ? ' ch-hub-sq--lg' : '')} aria-hidden>
      <Icon icon={icon} size={size === 'lg' ? 22 : 16} />
    </span>
  );
}

/** A tab's empty state: icon square, title, one line, an optional action. */
export function HubEmpty({ icon, title, line, action }: { icon: LucideIcon; title: string; line: string; action?: ReactNode }) {
  return (
    <div className="ch-hub-empty" role="status">
      <HubIconSquare icon={icon} size="lg" />
      <p className="ch-hub-empty__title">{title}</p>
      <p className="ch-hub-empty__line">{line}</p>
      {action ? <div className="ch-hub-empty__action">{action}</div> : null}
    </div>
  );
}

/** A quiet line inside a card (Waiting on, Your queue, Next 7 days). */
export function HubQuiet({ children }: { children: ReactNode }) {
  return <p className="ch-hub-quiet">{children}</p>;
}

/**
 * One card whose read failed: heading kept, notice, and Try again unless the page banner already carries the one
 * button (`banner` true).
 */
export function HubCardFailed({ heading, what, banner, onRetry }: { heading: string; what: string; banner: boolean; onRetry: () => void }) {
  return (
    <section className="ch-hub-card ch-hub-card--failed" aria-label={heading}>
      <h3 className="ch-hub-card__head">{heading}</h3>
      <p className="ch-hub-failed__line">{fill(HUB_COPY.states.cardFailed, { what })}</p>
      <p className="ch-hub-failed__rest">{HUB_COPY.states.restFine.text}</p>
      {banner ? null : (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {HUB_COPY.states.retry.text}
        </Button>
      )}
    </section>
  );
}

/** More than one read failed (CH-1209): one line under the header, one Try again. */
export function HubFailBanner({ failed, onRetry }: { failed: ReadonlyArray<string>; onRetry: () => void }) {
  if (failed.length < 2) return null;
  return (
    <div className="ch-hub-banner" role="alert" data-ch-code={HUB_COPY.states.bannerFailed.code}>
      <p>{fill(HUB_COPY.states.bannerFailed, { list: listInWords(failed) })}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {HUB_COPY.states.retry.text}
      </Button>
    </div>
  );
}

/** Skeletons shaped like the real cards. Shimmer in full motion, a pulse under Reduce Motion, still when off (CSS). */
export function HubSkeleton({ kind, rows = 3 }: { kind: 'focal' | 'list'; rows?: number }) {
  if (kind === 'focal') {
    return (
      <div className="ch-hub-card ch-hub-skel ch-hub-skel--focal" aria-hidden>
        <span className="ch-hub-skel__bar" style={{ width: '28%' }} />
        <span className="ch-hub-skel__bar ch-hub-skel__bar--lg" style={{ width: '62%' }} />
        <span className="ch-hub-skel__bar" style={{ width: '44%' }} />
        <span className="ch-hub-skel__rail" />
      </div>
    );
  }
  return (
    <div className="ch-hub-card ch-hub-skel" aria-hidden>
      <span className="ch-hub-skel__bar" style={{ width: '36%' }} />
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="ch-hub-skel__row">
          <span className="ch-hub-skel__sq" />
          <span className="ch-hub-skel__lines">
            <span className="ch-hub-skel__bar" style={{ width: `${70 - i * 12}%` }} />
            <span className="ch-hub-skel__bar ch-hub-skel__bar--sm" style={{ width: `${46 - i * 6}%` }} />
          </span>
        </span>
      ))}
    </div>
  );
}

/** The whole page while loading: one announcement for screen readers, cards shaped like the tab's. */
export function HubLoading({ phone }: { phone: boolean }) {
  return (
    <div className={'ch-hub-grid' + (phone ? ' is-phone' : '')} aria-busy="true">
      <span className="ch-sr-only" role="status">{HUB_COPY.states.loading.text}</span>
      <HubSkeleton kind="focal" />
      <HubSkeleton kind="list" rows={3} />
      <HubSkeleton kind="list" rows={4} />
    </div>
  );
}
