import { HomeTile, TileBlock } from '../screens/home/HomeTile';
import { ScorecardStrip, type StripHole } from '../screens/home/ScorecardStrip';
import { TodaysPlan, TodaysPlanSkeleton } from '../screens/home/TodaysPlan';
import { PLAN_REASSURE } from '../screens/home/todays-plan-model';
import { HOME_PLAN_NOW, previewHomePractice, previewPlayerHomePractice } from './fixtures-home-practice';

/**
 * RD-002 (PR 1): the new Home parts on their own, before the page uses them. `/clubhouse-preview/home-parts`
 *   ?state=plan (default) | loading | quiet | tiles | strip | strip-empty   &plan=none | open | draft | published | updated | done | failed | unavailable   &viewer=player
 * `plan` is Today's plan's state (coach or player); `tiles` draws the shell in each body (ready, loading, failed, quiet, empty);
 * `strip` is the 18-hole strip with every kind of mark, `strip-empty` its empty mode. PR 2 reads `&plan=` on Home itself.
 */
const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
/** Under, over and level in every kind: an eagle, birdies, pars, bogeys, a double, and a hole not scored. */
const SCORES: Array<number | null> = [4, 5, 3, 3, 4, 6, 3, 4, 5, 4, 3, 5, 5, 3, 4, 3, 6, null];
const HOLES: StripHole[] = PAR.map((par, i) => ({ n: i + 1, par, score: SCORES[i]! }));

export function PreviewHomeParts({ state, plan, viewer }: { state?: string; plan?: string; viewer?: string }) {
  const who = viewer === 'player' ? 'player' : 'coach';
  const card =
    state === 'loading' ? (
      <TodaysPlanSkeleton />
    ) : state === 'quiet' ? (
      <HomeTile tile="plan" title="Today’s plan" mode="failed" what="Today’s plan" reassure={PLAN_REASSURE} quiet />
    ) : who === 'coach' ? (
      <TodaysPlan who="coach" practice={previewHomePractice(plan)} serverNow={HOME_PLAN_NOW} />
    ) : (
      <TodaysPlan who="player" practice={previewPlayerHomePractice(plan)} serverNow={HOME_PLAN_NOW} />
    );
  return (
    <main className="ch-h-main ch-h-parts" data-ch-screen="home-parts">
      {state === 'strip' || state === 'strip-empty' ? (
        <HomeTile tile="strip" title="Recent rounds" meta="11 more" href="/golf/dashboard/rounds">
          <ScorecardStrip holes={HOLES} empty={state === 'strip-empty'} />
        </HomeTile>
      ) : state === 'tiles' ? (
        <>
          <HomeTile tile="ready" title="Team scoring" meta="Last 10" href="/golf/dashboard/stats">
            <TileBlock h={28} w="40%" />
          </HomeTile>
          <HomeTile tile="loading" title="Team scoring" mode="loading">
            <TileBlock h={56} w="45%" />
            <TileBlock h={88} />
          </HomeTile>
          <HomeTile tile="failed" title="Today’s plan" mode="failed" what="Today’s plan" reassure={PLAN_REASSURE} />
          <HomeTile tile="quiet" title="Today’s plan" mode="failed" what="Today’s plan" reassure={PLAN_REASSURE} quiet />
          <HomeTile tile="empty" title="Team scoring" mode="empty" visual={<ScorecardStrip empty />} line="No rounds posted yet this season" sentence="The newest 18-hole round appears here, hole by hole, as soon as a player posts it." />
        </>
      ) : (
        card
      )}
    </main>
  );
}
