'use client';

import { Ruler, TrendingUp } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useBackTo } from '../../../lib/back-to';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { SkelLine, Skeleton } from '../../../ui/States';
import { TileLoading } from '../../../ui/Tile';
import { Head } from '../parts';
import '../../../styles/coachhelm-gap.css';
import { readBack } from './read-back';

/** The green head's four known labels, with the lines each takes on a phone and on a desk. */
const ROWS = [
  ['What', 3, 1],
  ['Why', 3, 2],
  ['Next', 1, 1],
  ['When', 1, 1],
] as const;

/**
 * The page in waiting, in the loaded page's own shape (READ-S4): the green head with its four label rows, the actions, the tabs and
 * the first section under its real title, so nothing jumps when the words land. A route skeleton by its mark (RouteFrame): the page
 * crossfades in. `chained`: the route's Suspense draws it after `loading.tsx` in the same place, so its bars do not wait a second time.
 */
export function ReadSkeleton({ chained = false }: { chained?: boolean } = {}) {
  const skel = chained ? 'chained' : undefined;
  const phone = useChPhone();
  const params = useSearchParams();
  const back = readBack(params?.get('player') ?? null, params?.get('from'));
  const goBack = useBackTo(back.href);
  const dos = (
    <article className="ch-hd-dos ch-hr-dos">
      <header className="ch-hd-dos__h ch-br-frame ch-br-green">
        <div className="ch-hl-focus__k">
          <SkelLine width={120} line={27} bar={11} />
        </div>
        <div className="ch-hr-skelt">
          <SkelLine width="82%" line={phone ? 24 : 25} bar={18} />
        </div>
        <div className="ch-hr-gap">
          <div className="ch-gap">
            <SkelLine line={phone ? 62 : 74} bar={34} width={72} />
            <div className="ch-gap__l" />
            <SkelLine line={58} bar={16} width="100%" />
            <SkelLine line={20} bar={11} width="44%" />
          </div>
        </div>
        <dl className="ch-hd-read">
          {ROWS.map(([label, onPhone, onDesk]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {Array.from({ length: phone ? onPhone : onDesk }, (_, i, all = phone ? onPhone : onDesk) => (
                  <SkelLine key={i} width={i === all - 1 ? '52%' : '94%'} line={all > 2 ? 20 : 21} bar={11} />
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </header>
      <div className="ch-hl-cact">
        <Skeleton width={phone ? '100%' : 148} height={phone ? 44 : 36} radius={999} />
        <Skeleton width={phone ? '100%' : 96} height={phone ? 44 : 36} radius={999} />
      </div>
    </article>
  );
  const first = (
    <div className="ch-hr-sec ch-hr-card" data-ch-read-sec="measured">
      <TileLoading icon={Ruler} rank="rim" title="What was measured">
        <div className="ch-hr-body">
          <div className="ch-hd-meas">
            <SkelLine width="52%" line={phone ? 35 : 45} bar={28} />
            <SkelLine width="24%" line={18} bar={11} />
          </div>
          <div className="ch-hl-ev">
            <SkelLine width="38%" line={18} bar={11} />
            <div>
              {[0, 1, 2].map((i) => (
                <SkelLine key={i} width="100%" line={phone ? 43 : 36} bar={11} />
              ))}
            </div>
            <div className="ch-hl-ev__f">
              <SkelLine width={180} line={18} bar={11} />
            </div>
          </div>
          <SkelLine width="60%" line={20} bar={11} />
        </div>
      </TileLoading>
    </div>
  );
  if (phone) {
    return (
      <main className="ch-hl ch-hv ch-hr ch-hr-page is-phone" aria-busy="true" aria-label="Loading this read" data-skel={skel} data-ch-arrive="crossfade">
        <PhoneTop back={{ label: back.label, onBack: goBack }} title="Read" />
        <div aria-hidden="true" inert>
          {dos}
          <div className="ch-hr-tabs">
            <Skeleton width="100%" height={44} radius={999} />
          </div>
          {first}
        </div>
      </main>
    );
  }
  return (
    <main className="ch-hl ch-hv ch-hr ch-hr-page is-desk" aria-busy="true" aria-label="Loading this read" data-skel={skel} data-ch-arrive="crossfade" data-canopy="">
      {/* The loaded page's title is a player's name, which this cannot know yet: bars, with the page's one h1 said for the outline. */}
      <Head
        tight
        look="home"
        who={<SkelLine width={78} line={19} bar={11} />}
        title={
          <>
            <span className="ch-sr-only">Read</span>
            <SkelLine width={220} line={41} bar={26} />
          </>
        }
      >
        <SkelLine width={220} line={25} bar={12} />
      </Head>
      <div className="ch-hd" aria-hidden="true" inert>
        <div className="ch-hd-rail">
          {[1, 2].map((rows) => (
            <div key={rows} className="ch-hd-grp">
              <div className="ch-hd-grp__h">
                <SkelLine width="46%" line={24} bar={13} />
              </div>
              {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="ch-hr-skelit">
                  <SkelLine width="82%" line={20} bar={11} />
                  <SkelLine width="64%" line={20} bar={11} />
                  <SkelLine width="40%" line={20} bar={11} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="ch-hd-main">
          <div className="ch-hr-stack">
            {dos}
            <div className="ch-hr-sec ch-hr-card" data-ch-read-sec="moved">
              <TileLoading icon={TrendingUp} title="How it has moved">
                <div className="ch-hr-body">
                  <SkelLine width="38%" line={18} bar={11} />
                  <Skeleton width="100%" height={168} shape="solid" />
                  <SkelLine width="46%" line={20} bar={11} />
                </div>
              </TileLoading>
            </div>
            {first}
          </div>
        </div>
      </div>
    </main>
  );
}
