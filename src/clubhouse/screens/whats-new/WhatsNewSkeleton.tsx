'use client';

import { useChPhone } from '../../lib/use-phone';
import { PageHeader } from '../../ui/Header';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { PageLoading } from '../../ui/PageLoading';
import { Skeleton } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import '../../styles/whats-new.css';

/** A line of the loaded row with a bar for its words. The space keeps the line's own height, so it grows with Text Size. */
const Line = ({ width, bar = 11 }: { width: number | string; bar?: number }) => (
  <span className="ch-wn-line">
    {'\u00a0'}
    <Skeleton width={width} height={bar} />
  </span>
);

/** The updates in each day's card in waiting: a card with text under the title, and one without. */
const DAYS = [
  [2, 2, 0],
  [2, 2],
];

/**
 * Route loading for What's new: the loaded page with only its words missing. The head and its window are known; the filter is one
 * bar in its own place; each day is the same card over the same rows (the time leads on desktop, and opens the line under the title
 * on the phone).
 */
export function WhatsNewSkeleton() {
  const phone = useChPhone();
  return (
    <PageLoading
      name="what’s new"
      code="CH-13430"
      className={'ch-tiles-page ch-tiles ch-wn' + (phone ? ' is-phone' : '')}
      canopy={!phone}
      head={<PageHeader look="home" tight title="What’s new" eyebrow="Past 7 days" />}
    >
      <div className="ch-wn-tools ch-wn-tools--wait">
        <Skeleton width="100%" height={phone ? 44 : 36} radius={999} shape="solid" />
      </div>
      {DAYS.map((rows, i) => (
        <TileLoading key={i} title={<Line width={i ? 92 : 58} bar={16} />} meta={<Line width={60} />}>
          <LedgerList>
            {rows.map((lines, r) => (
              <LedgerRow
                key={r}
                lead={phone ? undefined : <Line width={52} />}
                title={<Line width={`${62 - (r % 3) * 9}%`} bar={13} />}
                meta={
                  <span className="ch-wn-meta">
                    <span className="ch-wn-who">
                      <Line width={`${48 + (r % 2) * 10}%`} />
                    </span>
                    {lines > 0 && (
                      <span className="ch-wn-detail">
                        <Line width="94%" />
                        <Line width="70%" />
                      </span>
                    )}
                  </span>
                }
              />
            ))}
          </LedgerList>
        </TileLoading>
      ))}
    </PageLoading>
  );
}
