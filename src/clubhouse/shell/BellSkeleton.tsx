import { Skeleton } from '../ui/States';

/** The bell's list while it loads: drawn for the feed (BellBriefing) and for the cards themselves (BellPane). */
export function BellSkeleton() {
  return (
    <div role="status" className="ch-bb__skel" aria-busy="true" aria-label="Loading notifications" data-ch-code="CH-1401">
      <span className="ch-bb__skel-brief" />
      <div className="ch-bb__list">
        {[0, 1, 2].map((k) => (
          <div key={k} className="ch-bb__skel-row">
            <Skeleton width={40} height={40} radius={20} />
            <span>
              <Skeleton width="46%" height={12} />
              <Skeleton width="82%" height={12} />
              <Skeleton width="60%" height={12} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
