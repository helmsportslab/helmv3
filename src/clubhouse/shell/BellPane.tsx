'use client';

import type { ComponentProps } from 'react';
import { chLater, useChLater } from '../lib/later';
import { InlineNotice } from '../ui/Notices';
import { BellCardSkeleton, BellSkeleton } from './BellSkeleton';
import type { BellSheet } from './BellSheet';

type BellSheetProps = ComponentProps<typeof BellSheet>;

/** The bell's cards and list: fetched apart from the page (lib/later.ts), since every page carries the bell itself. */
export const bellCards = chLater<BellSheetProps>('bell', () => import('./BellSheet').then((mod) => mod.BellSheet));

/**
 * What the bell's panel holds. Nearly always the cards, fetched while the page sat idle; opened sooner than that, the
 * same loading list the cards themselves start on, and if they can't be fetched the same words and Try again.
 */
export function BellPane(props: BellSheetProps) {
  const { Part, failed, retry } = useChLater(bellCards, props.open);
  if (Part) return <Part {...props} />;
  if (!failed && props.expect)
    return (
      <div className="ch-bs" data-view="list" data-glass={props.glass || undefined}>
        <div className="ch-bs__view">
          <BellCardSkeleton count={props.expect} glass={props.glass} />
        </div>
      </div>
    );
  return (
    <div className="ch-bs" data-view="list" data-glass={props.glass || undefined}>
      <div className="ch-bs__view">
        <div className="ch-bb">
          <header className={props.glass ? 'ch-bb__head ch-gl-bhead' : 'ch-bb__head'}>
            <h2>Notifications</h2>
          </header>
          {failed && props.open ? (
            <div className="ch-bb__plate">
              <InlineNotice code="CH-1201" title="Notifications didn’t load" body="Nothing you saved is lost." onRetry={retry} />
            </div>
          ) : (
            <BellSkeleton />
          )}
        </div>
      </div>
    </div>
  );
}
