'use client';

import type { ReactNode } from 'react';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { SkelLine } from '../../../ui/States';
import { LargeTitle } from '../../../ui/LargeTitle';
import { Head } from '../parts';
import { FeatureWaiting, FormWaiting, PlanWaiting, ReadsWaiting, StrokesWaiting } from './WaitingCards';

/** The week's cards in the order YourWeek draws them: on a desk the top read across the page, then the left column, then the right; on a phone one stack.
 * No Last round in context: a player can't read teammates' rounds, so theirs never lands (coachhelm-file.ts). */
export const YOUR_WEEK_DESK_COLUMNS = [
  ['plan', 'form'],
  ['w', 'r', 'sg'],
] as const;
export const YOUR_WEEK_PHONE_ORDER = ['feat', 'w', 'plan', 'form', 'sg', 'r'] as const;

const CARDS: Record<string, () => ReactNode> = {
  feat: () => <FeatureWaiting key="feat" coach={false} />,
  plan: () => <PlanWaiting key="plan" title="Your plan" coach={false} />,
  form: () => <FormWaiting key="form" />,
  sg: () => <StrokesWaiting key="sg" />,
  w: () => <ReadsWaiting key="w" title="What’s working" rows={1} />,
  r: () => <ReadsWaiting key="r" title="Also worth knowing" rows={2} />,
};

/**
 * The player's CoachHelm Board ("Your week") in waiting, on the loaded page's own frame (YourWeek.tsx): the same `.ch-hf` main on
 * the canopy, the same `.dfile` measure and gutters, the head with its real title, then the
 * week's cards on its two columns (`.grid2`), in its order, each under its own head. It is the one skeleton of the Board: the route's
 * `loading.tsx`, the route's Suspense (`chained`: its blocks do not wait the busy delay a second time) and the switch all draw it,
 * and it crossfades with the week when the week lands (`data-ch-arrive`, RouteFrame). It drew the focus-and-list board before the
 * week replaced it, so the page changed shape when it landed.
 */
export function YourWeekSkeleton({ chained = false }: { chained?: boolean }) {
  const phone = useChPhone();
  return (
    <main
      className={'ch-hf' + (phone ? ' is-phone' : ' is-desk')}
      aria-busy="true"
      aria-label="Loading CoachHelm"
      data-ch-wait="your-week"
      data-skel={chained ? 'chained' : undefined}
      data-ch-arrive="crossfade"
      data-canopy={phone ? undefined : ''}
    >
      {phone && <PhoneTop start title="CoachHelm" heading={false} />}
      {/* The screen's one h1 while it loads, for the page outline (P013 D8). */}
      <h1 className="ch-sr-only">Your reads</h1>
      <div className="dfile" aria-hidden="true" inert>
        {phone ? (
          <div className="ch-hf-title ch-head--home">
            <LargeTitle as="p">Your reads</LargeTitle>
            <SkelLine line={20} bar={11} width={170} />
          </div>
        ) : (
          // The loaded head itself: the title is known, and the line under it holds its place.
          <Head title="Your reads" tight look="home">
            <SkelLine line={21} bar={12} width={180} />
          </Head>
        )}
        <div className="ch-hf-flow">
          <p className="ch-hf-ai">CoachHelm is AI and can be wrong. Check the numbers behind a read.</p>
          {phone ? (
            YOUR_WEEK_PHONE_ORDER.map((k) => CARDS[k]!())
          ) : (
            <>
            {CARDS.feat!()}
            <div className="grid2">
              {YOUR_WEEK_DESK_COLUMNS.map((col, i) => (
                <div className="col" key={i}>
                  {col.map((k) => CARDS[k]!())}
                </div>
              ))}
            </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
