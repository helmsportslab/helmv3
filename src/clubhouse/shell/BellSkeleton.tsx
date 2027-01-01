'use client';

import { Skeleton } from '../ui/States';
import { BellViewSwitch } from './BellViewSwitch';

const row = (k: number) => (
  <div key={k} className="ch-bb__skel-row">
    <Skeleton width={48} height={48} radius={12} />
    <span>
      <Skeleton width="46%" height={12} />
      <Skeleton width="82%" height={12} />
      <Skeleton width="60%" height={12} />
    </span>
  </div>
);

/** The bell's list while its feed loads: drawn for the feed (BellBriefing) and for the cards themselves (BellPane). */
export function BellSkeleton() {
  return (
    <div role="status" className="ch-bb__skel" aria-busy="true" aria-label="Loading notifications" data-ch-code="CH-1401" data-shape="list">
      <div className="ch-bb__list ch-br-rim">{[0, 1, 2].map(row)}</div>
    </div>
  );
}

/** Up next holds about this many rows before the sheet ends. */
const MAX_NEXT = 5;

/**
 * The one-at-a-time view while it loads, on that view's own boxes (BellFocus): its top line, a segment for each of the
 * `count` the badges say are waiting, a card, Up next and the Keep row, so nothing moves as the cards land.
 */
export function BellCardSkeleton({ count, glass = false }: { count: number; glass?: boolean }) {
  return (
    <div role="status" className="ch-bf ch-bf-skel" aria-busy="true" aria-label="Loading notifications" data-ch-code="CH-1401" data-shape="card">
      {glass ? (
        <div className="ch-bf__top ch-gl-bhead">
          <h2>Notifications</h2>
          <span className="ch-bf__sp" />
          <BellViewSwitch view="focus" canFocus onPick={() => {}} />
        </div>
      ) : (
        <div className="ch-bf__top">
          <Skeleton width={48} height={14} />
        </div>
      )}
      <div className="ch-bf__segs" aria-hidden="true">
        {Array.from({ length: count }, (_, k) => (
          <i key={k} />
        ))}
      </div>
      <div className="ch-bf__mid">
        <div className="ch-bf__deck">
          <div className="ch-bf-card">
            <div className="ch-bf-card__who">
              <Skeleton width={40} height={40} radius={20} />
              <span className="ch-bf-skel__t">
                <Skeleton width="52%" height={14} />
                <Skeleton width="36%" height={12} />
              </span>
            </div>
            <span className="ch-bf-skel__hl">
              <Skeleton width="78%" height={16} />
              <Skeleton width="54%" height={16} />
            </span>
            <span className="ch-bf-card__acts">
              <Skeleton width={glass ? 88 : undefined} height={glass ? 44 : 46} radius={23} />
              <Skeleton width={glass ? 88 : undefined} height={glass ? 44 : 46} radius={23} />
            </span>
          </div>
        </div>
        <span className="ch-bf-skel__hint">
          <Skeleton width="62%" height={12} />
        </span>
        {count > 1 && (
          <div className="ch-bf__next">
            <span className="ch-bf-skel__h">
              <Skeleton width={56} height={12} />
            </span>
            <div className="ch-bf__nlist ch-br-rim">
              {Array.from({ length: Math.min(count - 1, MAX_NEXT) }, (_, k) => (
                <div key={k} className="ch-bf__nrow">
                  <Skeleton width={48} height={48} radius={12} />
                  <span className="ch-bf-skel__t">
                    <Skeleton width="44%" height={14} />
                    <Skeleton width="72%" height={12} />
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="ch-bf__bot">
        <Skeleton width={188} height={44} radius={22} />
      </div>
    </div>
  );
}
