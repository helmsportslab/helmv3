import { Skeleton } from '../ui/States';

/** The view that is coming: the one-at-a-time card while something is unread, else the list. */
export type BellShape = 'card' | 'list';

const LINES = ['46%', '82%', '60%'] as const;

/** The bell while its feed loads: drawn for the feed (BellBriefing) and for the cards themselves (BellPane). */
export function BellSkeleton({ shape = 'list' }: { shape?: BellShape }) {
  return (
    <div role="status" className="ch-bb__skel" aria-busy="true" aria-label="Loading notifications" data-ch-code="CH-1401" data-shape={shape}>
      {shape === 'card' && (
        <div className="ch-bb__list ch-bb__skel-card">
          <div className="ch-bb__skel-row">
            <Skeleton width={40} height={40} radius={20} />
            <span>
              <Skeleton width="46%" height={12} />
              <Skeleton width="30%" height={12} />
            </span>
          </div>
          <Skeleton width="88%" height={16} />
          <Skeleton width="64%" height={16} />
          <span className="ch-bb__skel-acts">
            <Skeleton height={44} radius={22} />
            <Skeleton height={44} radius={22} />
          </span>
        </div>
      )}
      <div className={shape === 'card' ? 'ch-bb__skel-next' : 'ch-bb__list'}>
        {(shape === 'card' ? [0, 1] : [0, 1, 2]).map((k) => (
          <div key={k} className="ch-bb__skel-row">
            <Skeleton width={shape === 'card' ? 28 : 40} height={shape === 'card' ? 28 : 40} radius={20} />
            <span>
              {(shape === 'card' ? LINES.slice(0, 2) : LINES).map((w) => (
                <Skeleton key={w} width={w} height={12} />
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
