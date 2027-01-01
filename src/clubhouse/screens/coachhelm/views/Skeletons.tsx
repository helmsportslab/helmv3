'use client';

import { Flag, Ruler, TrendingDown, TrendingUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { COACH_BOARD_HREF } from '../../../data/coachhelm-track-record-shape';
import { BrassSeat } from '../../../ui/Brass';
import { SkelLine, Skeleton } from '../../../ui/States';
import { LargeTitleSkeleton } from '../../../ui/LargeTitle';
import { TileLoading } from '../../../ui/Tile';
import { PLAYER_HELM_TAB_LABEL, type PlayerHelmView } from '../../../data/coachhelm-views-shape';
import { Head } from '../parts';
import { PlayerHelmTabs } from './PlayerHelmTabs';

/**
 * Route loading for the player's views, each in its own final shape and height (Standing's is CH-13470, the Deep dive's CH-13480), so nothing jumps
 * when the read lands. `coachhelm/loading.tsx` cannot see `?view=`, so the route wraps each view in its own Suspense
 * (routes/coachhelm.tsx) and these are the fallbacks.
 *
 * `coach`: a coach's view of one player (spec A), with the player's header: the "CoachHelm" eyebrow over the name, then the one line
 * (class and newest round), and the label says whose page it is. `first` is null until the route knows who the player is (the
 * address only names an id until the scope is checked), and the label says "this player" meanwhile.
 */
export interface ChSkeletonCoach {
  first: string | null;
}

/** "Loading your deep dive", or for a coach "Loading Jonah’s deep dive". */
const labelFor = (what: string, coach: ChSkeletonCoach | undefined) => `Loading ${coach ? (coach.first ? `${coach.first}’s` : 'this player’s') : 'your'} ${what}`;

/** The player's own title and line are known before the read, so they are drawn, not barred: each page's own `LINE` (page-lines.test). */
export const SKELETON_LINE: Partial<Record<PlayerHelmView, string>> = {
  standing: 'Against the Tour and your team',
  'deep-dive': 'Reads from your posted rounds',
};

function Chrome({ label, code, view, chained, coach, children }: { label: string; code: string; view: PlayerHelmView; chained?: boolean; coach?: ChSkeletonCoach; children: React.ReactNode }) {
  const phone = useChPhone();
  const router = useRouter();
  // A coach's view of one player draws its own strip, where the page puts it: the strip itself, held (inert, hidden from
  // assistive tech), at the view the address names, so it does not turn from a bar into the control when the read lands. The player's own switch is the route's, above the view (SwitchFrame, N13P-18), so it is not drawn here.
  const tabs = coach ? (
    <div className="ch-hv-sk-tabs">
      <PlayerHelmTabs active={view} coach held />
    </div>
  ) : null;
  return (
    <main className={'ch-hl ch-hv' + (phone ? ' is-phone' : '')} aria-busy="true" aria-label={label} data-skel={chained ? 'chained' : undefined} data-ch-code={code} data-canopy={phone ? undefined : ''}>
      {/* The screen's one h1 while it loads (P013 D8), where nothing below carries it: a player's phone, whose bar the route draws, and
          a coach's desktop page, titled by a name that is not known yet. A coach's phone bar carries its own. */}
      {(coach ? !phone : phone) && <h1 className="ch-sr-only">CoachHelm</h1>}
      {/* The phone's pushed bar, back key and all, stands from the first frame; the player's name joins it with the read. */}
      {phone && coach && <PhoneTop back={{ label: 'CoachHelm', onBack: () => router.push(COACH_BOARD_HREF) }} title={coach.first ?? 'CoachHelm'} />}
      {phone && tabs}
      {coach ? (
        // The player's header: the eyebrow, the name (the phone's large title, desktop's title line) and the one line, each at its
        // loaded line's height (19, 41, 21; the phone 41 and 20).
        <header className={'ch-hl-h ch-head--home' + (phone ? '' : ' has-aside')} data-canopy-head={phone ? 'tight' : ''}>
          {!phone && <SkelLine line={19} bar={12} width={72} />}
          {phone ? <LargeTitleSkeleton width={176} /> : <SkelLine line={41} bar={30} width={218} />}
          <SkelLine line={phone ? 20 : 21} bar={13} width={phone ? 240 : 264} />
          {!phone && <div className="ch-hl-h__aside">{tabs}</div>}
        </header>
      ) : (
        <Head look="home" phone={phone} tight title={PLAYER_HELM_TAB_LABEL[view]}>
          {SKELETON_LINE[view]}
        </Head>
      )}
      {children}
    </main>
  );
}

/** One part of the round in waiting: its name and figure, the bar either side of zero, and "Because". Heights are the loaded row's. */
function LadderRowSkeleton({ h, last }: { h: number; last?: boolean }) {
  return (
    <li className="ch-hs-sk__r" style={{ height: h, paddingBottom: last ? 0 : undefined }}>
      <span className="ch-hs-sk__l">
        <Skeleton width={96} height={14} />
        <Skeleton width={32} height={16} />
      </span>
      <Skeleton width="100%" height={8} radius={4} />
      <span className="ch-hs-sk__l">
        <Skeleton width={62} height={12} />
        <Skeleton width={96} height={12} />
      </span>
    </li>
  );
}

/** One stat in waiting: its name and gap, its track, and its three figures, side by side on a desk and stacked in a narrow column. */
function StatRowSkeleton({ h, stacked }: { h: number; stacked: boolean }) {
  return (
    <li className={'ch-hs-sk__r' + (stacked ? '' : ' is-wide')} style={{ height: h }}>
      <span className="ch-hs-sk__c">
        <Skeleton width="62%" height={14} />
        <Skeleton width="44%" height={11} />
      </span>
      <Skeleton width="100%" height={8} radius={4} />
      <Skeleton width="100%" height={36} radius={8} />
    </li>
  );
}

function GroupSkeleton({ title, rows, stacked, about = false }: { title: string; rows: readonly number[]; stacked: boolean; about?: boolean }) {
  return (
    <TileLoading title={title} className="ch-hs-g ch-hs-sk__g">
      <span className="ch-hs-g__p">
        <SkelLine line={20} bar={12} width={stacked ? '84%' : 420} />
        {stacked && !about && <SkelLine line={20} bar={12} width="58%" />}
      </span>
      <ul className="ch-hs-rows">
        {rows.map((h, i) => (
          <StatRowSkeleton key={i} h={h} stacked={stacked} />
        ))}
      </ul>
      {about && (
        <div className="ch-hs-about">
          <SkelLine line={44} bar={12} width={132} />
        </div>
      )}
    </TileLoading>
  );
}

/** Standing: the green board with the headline, the total and the parts of the game, Where strokes go beside Strokes gained and Worth the most, then the groups of stats, each card under its own title (CH-13470). */
export function StandingSkeleton({ chained, coach }: { chained?: boolean; coach?: ChSkeletonCoach } = {}) {
  const phone = useChPhone();
  return (
    <Chrome label={labelFor('standing', coach)} code="CH-13470" view="standing" chained={chained} coach={coach}>
      <div className="ch-hs-hero ch-scoreboard ch-sk-on-green ch-hs-sk__hero">
        <div className="ch-hs-hero__main">
          <span className="ch-hs-sk__c">
            <SkelLine line={20} bar={12} width={phone ? '34%' : 110} />
            <SkelLine line={phone ? 20 : 28} bar={12} width={phone ? '82%' : 290} />
          </span>
          <span>
            <SkelLine line={phone ? 28 : 34} bar={phone ? 20 : 24} width={phone ? '92%' : 330} />
            <SkelLine line={phone ? 28 : 34} bar={phone ? 20 : 24} width={phone ? '56%' : 210} />
          </span>
          <span>
            <SkelLine line={20} bar={12} width="96%" />
            <SkelLine line={20} bar={12} width="62%" />
          </span>
        </div>
        <div className="ch-hs-hero__tot">
          {[92, 64, 64].map((w, i) => (
            <span key={i}>
              <SkelLine line={18} bar={12} width={w} />
              <SkelLine line={i === 0 ? 44 : 34} bar={i === 0 ? 30 : 22} width={w} />
              <SkelLine line={16} bar={10} width={w + 16} />
            </span>
          ))}
        </div>
        <div className="ch-hs-parts">
          <SkelLine line={24} bar={12} width="100%" />
          <ul>
            {Array.from({ length: 7 }, (_, i) => (
              <li key={i} className="ch-hs-sk__l" style={{ height: phone ? 44 : 36 }}>
                <Skeleton width={i % 2 ? 72 : 96} height={12} />
                <Skeleton width="52%" height={10} radius={5} />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="ch-hs-pair">
        <TileLoading title="Where strokes go" icon={Flag} className="ch-hs-g ch-hs-ld ch-hs-sk__g">
          <span className="ch-hs-g__p">
            <SkelLine line={20} bar={12} width="84%" />
            {phone && <SkelLine line={20} bar={12} width="36%" />}
          </span>
          <ol className="ch-hs-rows">
            <LadderRowSkeleton h={119} />
            <LadderRowSkeleton h={119} />
            <LadderRowSkeleton h={94} />
            <LadderRowSkeleton h={107} last />
          </ol>
        </TileLoading>
        <div className="ch-hs-pair__c ch-tiles">
          <GroupSkeleton title="Strokes gained" rows={phone ? [207] : [190]} stacked about />
          <TileLoading title="Worth the most" icon={TrendingDown} rank="rim" className="ch-hs-g ch-hs-sk__g">
            <span className="ch-hs-g__p">
              <SkelLine line={20} bar={12} width="92%" />
              <SkelLine line={20} bar={12} width="58%" />
            </span>
            <ul className="ch-hs-rows">
              {[72, 72, 72].map((h, i) => (
                <StatRowSkeleton key={i} h={h} stacked />
              ))}
            </ul>
          </TileLoading>
        </div>
      </div>
      <GroupSkeleton title="Putting" rows={phone ? [241, 222, 172, 156] : [124, 124, 76, 60]} stacked={phone} />
      <GroupSkeleton title="Approach" rows={phone ? [238, 222, 206] : [123, 124, 108]} stacked={phone} />
    </Chrome>
  );
}

/** One area of the reads in waiting. Which areas have a read is not known yet, so the title is a bar on the card's head line. */
function AreaSkeleton({ title, rows, phone }: { title: number; rows: readonly number[]; phone: boolean }) {
  return (
    <div className="ch-tile ch-tile--flush ch-tile--list ch-hd-area">
      <span className="ch-tile__head">
        <Skeleton width={30} height={30} radius={8} />
        <Skeleton width={title} height={16} radius={6} />
      </span>
      <ul>
        {rows.map((h, i) => (
          <li key={i} className="ch-hd-sk__it" style={{ height: h }}>
            <span className="ch-hs-sk__c">
              <Skeleton width="86%" height={14} />
              {h > 80 && <Skeleton width="58%" height={14} />}
              <Skeleton width={phone ? '48%' : '42%'} height={11} />
              <Skeleton width="92%" height={6} radius={3} />
            </span>
            <Skeleton width={36} height={16} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Deep dive: the green board with its sentence and a column a part, the areas of reads and, on desktop, the open read beside them (CH-13480). */
export function DiveSkeleton({ chained, coach }: { chained?: boolean; coach?: ChSkeletonCoach } = {}) {
  const phone = useChPhone();
  return (
    <Chrome label={labelFor('deep dive', coach)} code="CH-13480" view="deep-dive" chained={chained} coach={coach}>
      <div className="ch-hd-sum ch-scoreboard ch-br-frame ch-sk-on-green">
        <div className="ch-hd-sum__w">
          <SkelLine line={28} bar={18} width={phone ? '94%' : '90%'} />
          <SkelLine line={28} bar={18} width="64%" />
          <SkelLine line={20} bar={12} width="82%" />
          <SkelLine line={20} bar={12} width="48%" />
          <div className="ch-hd-sum__f">
            {[64, 52].map((w) => (
              <span key={w} className="ch-hs-sk__c">
                <Skeleton width={w} height={12} />
                <Skeleton width={24} height={24} />
              </span>
            ))}
          </div>
        </div>
        <ul className="ch-hd-game">
          {[46, 84, 62, 58].map((h, i) => (
            <li key={i}>
              <span className="ch-hd-sk__col" style={{ height: phone ? 189 : 170 }}>
                <Skeleton width={phone ? 24 : 32} height={h} radius={2} />
                <Skeleton width={38} height={18} />
                <Skeleton width={56} height={12} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="ch-hd">
        <div className="ch-hd-side ch-tiles">
          <AreaSkeleton title={62} rows={phone ? [107, 107] : [130, 130]} phone={phone} />
          <AreaSkeleton title={148} rows={phone ? [90, 90, 90] : [96, 96, 96]} phone={phone} />
        </div>
        {!phone && (
          // The open read: its category and stance on the head line, the claim, then What, Why, Next and When, a coach's actions,
          // and What was measured.
          <div className="ch-hd-dos ch-hd-sk__dos">
            <div className="ch-hd-claim">
              <div className="ch-hd-dos__h">
                <span className="ch-hs-sk__l" style={{ height: 52 }}>
                  <Skeleton width={128} height={12} />
                  <Skeleton width={76} height={12} />
                </span>
                <SkelLine line={28} bar={20} width="56%" />
                <div className="ch-hd-read">
                  {[65, 46, 87, 34].map((h, i) => (
                    <div key={i} style={{ height: h }}>
                      <Skeleton width={34} height={12} />
                      <span className="ch-hs-sk__c">
                        <Skeleton width={i % 2 ? '34%' : '62%'} height={13} />
                        {i % 2 === 0 && <Skeleton width="48%" height={13} />}
                        {i === 2 && <Skeleton width="54%" height={13} />}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              {coach && (
                <span className="ch-hd-sk__acts">
                  <Skeleton width={156} height={38} radius={19} />
                  <Skeleton width={88} height={38} radius={19} />
                  <Skeleton width={136} height={38} radius={19} />
                </span>
              )}
            </div>
            <div className="ch-hd-parts">
              {([['What was measured', Ruler], ['How it has moved', TrendingUp]] as const).map(([t, icon]) => (
                <div key={t} className="ch-hd-sec is-half">
                  <div className="ch-hd-sec__h">
                    <BrassSeat icon={icon} />
                    <h3>{t}</h3>
                  </div>
                  <Skeleton width={124} height={36} radius={8} />
                  <Skeleton width="100%" height={12} />
                  <Skeleton width="100%" height={12} />
                  <Skeleton width="38%" height={12} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Chrome>
  );
}
