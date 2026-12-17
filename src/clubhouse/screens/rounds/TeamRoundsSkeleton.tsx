import { Skeleton } from '../../ui/States';
import '../../styles/rounds.css';
import { LargeTitleSkeleton } from '../../ui/LargeTitle';

/**
 * Route loading for Team rounds (RD-004), in the footprints of the design's loading picture: the kicker and the title, then on
 * the phone the green feature block (172), a section title (18 tall, 40% wide) and two boards (210); on desktop the feature
 * block and the Practice block side by side (300 each, 1.5 to 1). No figures and no tools yet: the picture draws neither. Static:
 * no shimmer. The 150 ms wait and the 300 ms hold are the Skeleton's own (use-busy.ts, shell.css), the 180 ms fade the page's.
 */
export function TeamRoundsSkeleton() {
  return (
    <main className="ch-rd ch-trd" aria-busy="true" aria-label="Loading team rounds" data-ch-code="CH-11413" data-canopy="">
      <header className="ch-rd-h" data-canopy-head="tight">
        <div>
          <Skeleton width={200} height={13} />
          <div style={{ height: 10 }} />
          <LargeTitleSkeleton width={190} />
        </div>
      </header>
      <div className="ch-trb-sk-phone" aria-hidden="true">
        <Skeleton width="100%" height={172} radius={16} shape="feature" />
        <Skeleton width="40%" height={18} radius={6} />
        <Skeleton width="100%" height={210} radius={16} shape="solid" />
        <Skeleton width="100%" height={210} radius={16} shape="solid" />
      </div>
      <div className="ch-trb-top ch-trb-sk-desk" aria-hidden="true">
        <Skeleton width="100%" height={300} radius={16} shape="feature" />
        <Skeleton width="100%" height={300} radius={16} shape="solid" />
      </div>
    </main>
  );
}
