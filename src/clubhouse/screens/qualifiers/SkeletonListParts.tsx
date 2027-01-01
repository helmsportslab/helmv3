'use client';

import type { ReactNode } from 'react';
import { useClubhouseRole } from '../../shell/context';
import { Skeleton } from '../../ui/States';
import { ButtonWords, TitleWords, Words } from './SkeletonWords';
import { listLede } from './model';

// The skeletons' parts that depend on who reads them (the shell's role, as SkeletonCoachActions). Without a role (a
// test, the preview's coach) they draw the coach's.

/** The line over a player's title: the team and the season, not known yet. A coach's list has none. */
export function SkeletonListEyebrow() {
  if (useClubhouseRole() !== 'player') return null;
  return (
    <span className="ch-qf-eyebrow is-bare">
      <Words>Team, season</Words>
    </span>
  );
}

/** New qualifier's place: a coach's head has it, a player's has none. */
export function SkeletonListAction() {
  if (useClubhouseRole() === 'player') return null;
  return (
    <div className="ch-qf-head__act">
      <ButtonWords>New qualifier now</ButtonWords>
    </div>
  );
}

/** The lede is known before the read: the reader's own sentence. */
export function SkeletonLede() {
  return <p>{listLede(useClubhouseRole() !== 'player')}</p>;
}

/** What the last section holds, as the loaded list names it: Finished for a coach, Past for a player. */
export function SkeletonDoneHeading() {
  return <h2>{useClubhouseRole() === 'player' ? 'Past' : 'Finished'}</h2>;
}

/** A player's own standing under a qualifier (the list's Mine line); a coach has none. */
export function SkeletonMine() {
  if (useClubhouseRole() !== 'player') return null;
  return (
    <span className="ch-qf-mine ch-qf-you-line__me ch-num">
      <span className="ch-qf-mine__v">
        <Skeleton width={40} height={24} radius={4} />
        <Words>You’re 3rd, 2 of 3 rounds</Words>
      </span>
    </span>
  );
}

/** A highlight's way on: a coach's cards on the list have one. */
export function SkeletonGo() {
  if (useClubhouseRole() === 'player') return null;
  return (
    <span className="ch-qf-w__go">
      <Words>Leaderboard</Words>
    </span>
  );
}

/** Beside the finished qualifiers, a coach's card of who made the squads. */
export function SkeletonSeason() {
  if (useClubhouseRole() === 'player') return null;
  return (
    <section className="ch-tile ch-qf-w is-season" aria-hidden="true">
      <div className="ch-tile__head">
        <span className="ch-br-seat ch-br-seat--wash ch-br-seat--md" aria-hidden="true" /><h3 className="ch-tile__title"><Words>Squads made</Words>
        </h3>
      </div>
      <div className="ch-tile__body">
        <div className="ch-qf-sm">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="ch-qf-sm__r">
              <Skeleton width={28} height={28} radius={14} />
              <b>
                <Words>Player name</Words>
              </b>
              <Skeleton width="100%" height={4} radius={2} />
              <span className="ch-num">
                <Words>2</Words>
              </span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The rail's Selections card is a coach's while a squad is still open; a player sees it only once it is confirmed. */
export function SkeletonForCoach({ children }: { children: ReactNode }) {
  return useClubhouseRole() === 'player' ? null : <>{children}</>;
}

/** The first highlight on a qualifier: a coach's leads the page, a player's is one of three. */
export function SkeletonLeadTile({ children }: { children: ReactNode }) {
  return <section className={useClubhouseRole() === 'player' ? 'ch-tile ch-qf-w' : 'ch-tile ch-qf-w ch-br-frame'}>{children}</section>;
}

/** A coach's page (new, edit, selections) while it loads. A player who follows a link there sees none of its words. */
export function SkeletonCoachPage({ code, children }: { code: string; children: ReactNode }) {
  if (useClubhouseRole() !== 'player') return <>{children}</>;
  return (
    <main className="ch-qf" aria-busy="true" aria-label="Loading" data-ch-code={code} data-canopy="">
      <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
        <div>
          <TitleWords>
            <Words>Qualifiers</Words>
          </TitleWords>
        </div>
      </header>
    </main>
  );
}

/** A player's own rounds lead their qualifier; a coach's page opens on the field. */
export function SkeletonMyRounds() {
  if (useClubhouseRole() !== 'player') return null;
  return (
    <section className="ch-qf-prounds ch-scoreboard ch-qf-skel-rounds">
      <div className="ch-qf-prounds__head">
        <h2>Your rounds</h2>
      </div>
      <div className="ch-qf-prounds__big" aria-hidden="true">
        <b className="ch-num">
          <Words>+4</Words>
        </b>
        <span className="ch-num">
          <Words>148 strokes, 2 of 3 rounds</Words>
        </span>
      </div>
      <ol className="ch-qf-prounds__list" aria-hidden="true">
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i} className="ch-qf-prounds__r">
            <span className="ch-qf-prounds__n">R{i + 1}</span>
            <span className="ch-qf-prounds__m">
              <b>
                <Words>The course</Words>
              </b>
              <small>
                <Words>Sep 22</Words>
              </small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
