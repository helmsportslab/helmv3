import { Skeleton } from '../../ui/States';
import { CarriedRoundHero } from './CarriedRoundHero';
import { SkelLine } from './skeleton-parts';

/**
 * Route loading for a round's review (CH-11406), in the loaded page's order and at its geometry (measured in WebKit at 390 and
 * 1440, 2026-11-11): the back link, the hero, the scorecard card with its actions under it, then the five figures.
 */
export function RoundReviewSkeleton() {
  return (
    <main className="ch-rv" aria-busy="true" aria-label="Loading the round" data-ch-code="CH-11406" data-canopy="">
      <div className="ch-rv-sk-desk">
        <span className="ch-rv-back" aria-hidden="true">
          <SkelLine h={18} w={66} sh={16} />
        </span>
        {/* The framed page head, line for line: the date line 18, the course in the 44px sans 47.5, the round's one line 21, the
            tee line 20; the score stands at the foot of its end. */}
        <header className="ch-rv-hero" aria-hidden="true" data-canopy-head="tight">
          <div className="ch-rv-hero__l">
            <SkelLine h={18} w={140} sh={10} />
            <SkelLine h={47.5} w={260} sh={36} />
            <SkelLine h={21} w={320} sh={12} />
            <SkelLine h={20} w={220} sh={12} />
          </div>
          <Skeleton width={67} height={94.3} radius={12} />
        </header>
        <div className="ch-rv-sk-card">
          <Skeleton width="100%" height={378} radius={16} shape="solid" />
          <span className="ch-rv-sk-act">
            <Skeleton width={124.5} height={36} radius={12} />
            <Skeleton width={86.7} height={36} radius={12} />
          </span>
        </div>
        <span className="ch-rv-sk-figsd">
          <Skeleton width="100%" height={93.2} radius={12} />
        </span>
      </div>
      {/* The phone (the Mobile clubhouse pass): the hero's feature card, the scorecard card where the page has it with Share
          card under it, then the five figures between hairlines in two rows. rounds.css shows the shape for the width. */}
      <div className="ch-rv-sk-phone">
        <CarriedRoundHero />
        <div className="ch-rv-sk-card">
          <Skeleton width="100%" height={580.2} radius={16} shape="solid" />
          <Skeleton width="100%" height={44} radius={12} />
        </div>
        <span className="ch-rv-sk-figs">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i}>
              <SkelLine h={13.2} w={46} sh={11} />
              <SkelLine h={24.2} w={40} sh={22} r={6} />
              <SkelLine h={13.2} w={30} sh={10} />
            </span>
          ))}
        </span>
      </div>
    </main>
  );
}
