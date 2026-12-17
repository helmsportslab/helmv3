import { Skeleton } from '../../ui/States';
import '../../styles/rounds.css';
import { LargeTitleSkeleton } from '../../ui/LargeTitle';

/**
 * Route loading for Team rounds (RD-004), in the footprints of the page it becomes: the head and the season's four figures
 * (64 on the phone), the search (44) and the tools (44; 36 on desktop), the feature board (236), a section title (18) and a
 * board (200); on desktop the 340 wide Players rail of six 56 rows beside the main column. Static: no shimmer. The 150 ms wait
 * and the 300 ms hold are the Skeleton's own (use-busy.ts, shell.css), the 180 ms fade the page's.
 */
export function TeamRoundsSkeleton() {
  return (
    <main className="ch-rd ch-trd" aria-busy="true" aria-label="Loading team rounds" data-ch-code="CH-11413" data-canopy="">
      <header className="ch-rd-h" data-canopy-head="tight">
        <div>
          <Skeleton width={200} height={13} />
          <div style={{ height: 10 }} />
          <span className="ch-rd-sk-desk">
            <Skeleton width={190} height={36} radius={10} />
          </span>
          <LargeTitleSkeleton width={190} />
        </div>
        <span className="ch-rd-sk-desk">
          <Skeleton width={372} height={66} radius={12} />
        </span>
      </header>
      <span className="ch-rd-sk-phone ch-trb-sk-figs">
        <Skeleton width="100%" height={64} radius={12} shape="solid" />
      </span>
      <div className="ch-trb-sk-tools" aria-hidden="true">
        <span className="ch-skel ch-trb-sk-bar" />
        <span className="ch-skel ch-trb-sk-bar" />
      </div>
      <div className="ch-trb-split" aria-hidden="true">
        <div className="ch-trb-main">
          <Skeleton width="100%" height={236} radius={16} shape="solid" />
          <div className="ch-trb-sk-sec">
            <Skeleton width={160} height={18} radius={6} />
            <Skeleton width="100%" height={200} radius={16} shape="solid" />
          </div>
        </div>
        <div className="ch-trb-sk-rail ch-rd-sk-desk">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} width="100%" height={56} radius={10} shape="solid" />
          ))}
        </div>
      </div>
    </main>
  );
}
