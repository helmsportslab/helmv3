'use client';

import { Skeleton } from '../../ui/States';
import { LargeTitle } from '../../ui/LargeTitle';
import { useClubhouseRole } from '../../shell/context';

/**
 * Route loading for Roster, in the reader's own shape: the coach's desktop page (the head with its two actions, the team
 * card and leaders, the toolbar, the table beside the player) or the player's (TeamRoster: the head with no actions, the
 * team's coaches, the toolbar and six teammate rows); on a phone, the list's rows (switched in CSS, since this renders on
 * the server). Join requests and Needs a look are drawn only when there are some, so the skeleton leaves them out and they
 * push the grid down when they come.
 */
export function RosterSkeleton() {
  // The coach's desktop page in the lane is its own shape (Roster.tsx); a player's is TeamRoster's list.
  const role = useClubhouseRole();
  const coachCrh = role !== 'player';
  return (
    <main className={'ch-rs' + ' ch-rsx' + (coachCrh ? ' ch-rsd' : '')} data-canopy={coachCrh ? undefined : ''} aria-busy="true" aria-label="Loading roster" data-ch-code="CH-3401" data-ch-crh="on">
      {coachCrh ? <RosterDeskSkeletonCrh /> : <TeamRosterDeskSkeleton />}
      {/* The phone page's own classes, so the eyebrow, the title, the sort and each row land where the loaded page puts them. */}
      <RosterPhoneSkeletonCrh title={coachCrh ? 'Can play' : 'Players'} />
    </main>
  );
}

/**
 * The player's desktop Roster in waiting (TeamRoster): the head with the team, the title and the count and no actions,
 * the team's coaches in their table (TeamCoaches), the toolbar, then six teammate rows in their final slots. Nothing of the
 * coach's page: no Export or Invite players, and no Where the team sits.
 */
function TeamRosterDeskSkeleton() {
  return (
    <div className="ch-rs-skel-desk">
      <header className="ch-rs-head" data-canopy-head="tight" data-canopy-tight-always="">
        <div>
          <Skeleton width={180} height={18} />
          <Skeleton width={130} height={40} radius={10} />
        </div>
      </header>
      <div className="ch-rs-ptop" aria-hidden="true">
      <div className="ch-rs-tcard ch-rs-tcard--skel is-player">
        <Skeleton width="44%" height={20} />
        <Skeleton width="100%" height={10} />
        <Skeleton width="70%" height={12} />
        <Skeleton width="52%" height={14} />
        <Skeleton width="38%" height={14} />
      </div>
      <div className="ch-rs-list ch-rs-list--team ch-rs-coaches ch-sheet">
        <div className="ch-rs-row ch-rs-row--head ch-well-soft">
          <span>
            <Skeleton width={40} height={10} />
          </span>
          <span>
            <Skeleton width={30} height={10} />
          </span>
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="ch-rs-row">
            <span className="ch-rs-who__cell">
              <span className="ch-rs-who ch-rs-who--static">
                <Skeleton width={40} height={40} radius={20} />
                <Skeleton width={i ? 120 : 150} height={14} />
              </span>
            </span>
            <span className="ch-rs-num2">
              <Skeleton width={i ? 110 : 80} height={13} />
            </span>
          </div>
        ))}
      </div>
      </div>
      <div className="ch-rs-bar">
        <Skeleton width={320} height={36} radius={10} />
        <Skeleton width={300} height={34} radius={12} />
      </div>
      {/* The teammates' list, one row each (#2955: desk Roster has one layout, the list): coin and name, class, handicap. */}
      <div className="ch-rs-list ch-rs-list--team ch-sheet" aria-hidden="true">
        <div className="ch-rs-row ch-rs-row--head ch-well-soft">
          <span>
            <Skeleton width={40} height={10} />
          </span>
          <span>
            <Skeleton width={30} height={10} />
          </span>
          <span className="r">
            <Skeleton width={50} height={10} />
          </span>
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="ch-rs-row">
            <span className="ch-rs-who__cell">
              <span className="ch-rs-who ch-rs-who--static">
                <Skeleton width={40} height={40} radius={20} />
                <Skeleton width={150 - (i % 3) * 20} height={14} />
              </span>
            </span>
            <span className="ch-rs-num2">
              <Skeleton width={i % 2 ? 110 : 80} height={13} />
            </span>
            <span className="r ch-rs-num2">
              <Skeleton width={32} height={13} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The lane's desktop page in waiting: the head, the green team card and three leaders, the toolbar, the table beside the player. */
function RosterDeskSkeletonCrh() {
  return (
    <div className="ch-rs-skel-desk">
      <header className="ch-rs-head">
        <div>
          <Skeleton width={180} height={14} />
          <Skeleton width={150} height={40} radius={10} />
          <Skeleton width={340} height={15} />
        </div>
        <div className="ch-rs-head__act">
          <Skeleton width={92} height={36} radius={10} />
          <Skeleton width={130} height={36} radius={10} />
        </div>
      </header>
      <div className="ch-rs-top" aria-hidden="true">
        <div className="ch-rs-tcard ch-rs-tcard--skel">
          <Skeleton width="44%" height={14} />
          <Skeleton width="30%" height={12} />
          <Skeleton width="100%" height={10} />
          <Skeleton width="70%" height={12} />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="ch-rs-ldr" style={{ width: 'auto', cursor: 'default' }}>
            <Skeleton width={90} height={13} />
            <Skeleton width={72} height={30} radius={8} />
            <Skeleton width={130} height={16} />
            <Skeleton width={52} height={20} />
          </div>
        ))}
      </div>
      <div className="ch-rs-bar">
        <Skeleton width={320} height={36} radius={10} />
        <Skeleton width={360} height={34} radius={12} />
      </div>
      <div className="ch-rs-body has-peek" aria-hidden="true">
        <div className="ch-rs-main">
        <div className="ch-rs-list">
          <div className="ch-rs-headband">
            <Skeleton width={56} height={13} />
            <Skeleton width={180} height={13} />
          </div>
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="ch-rs-sk-row">
              <Skeleton width={40} height={40} radius={20} />
              <span className="ch-rs-sk-row__b">
                <Skeleton width={130} height={15} />
                <Skeleton width={110} height={12} />
              </span>
              <Skeleton width={84} height={20} />
              <Skeleton width={120} height={14} />
            </div>
          ))}
        </div>
        <div className="ch-rs-best">
          <Skeleton width={230} height={22} />
          <div className="ch-rs-best__g ch-rs-sk-best">
            {[0, 1, 2, 3].map((i) => (
              <span key={i}>
                <Skeleton width="46%" height={28} />
                <Skeleton width="60%" height={28} />
                <Skeleton width="100%" height={10} />
              </span>
            ))}
          </div>
        </div>
        </div>
        <div className="ch-rs-peek ch-rs-sk-peek">
          <Skeleton width={84} height={84} radius={42} />
          <Skeleton width={170} height={20} />
          <Skeleton width={150} height={26} radius={13} />
          <Skeleton width="100%" height={36} radius={18} />
          <Skeleton width="100%" height={168} radius={12} />
          <Skeleton width="100%" height={140} radius={12} />
          <Skeleton width="100%" height={200} radius={12} />
        </div>
      </div>
    </div>
  );
}

/**
 * Behind the lane's flag (06 7.8): a green block with ivory bars for the team card, then the list's card under its title
 * (the coach's Active, the player's Players) and its rows. No spinner, no sweep.
 */
function RosterPhoneSkeletonCrh({ title }: { title: string }) {
  // The coach's page has its two leader cards and their rule between the season card and the sort.
  const coach = title === 'Can play';
  return (
    <div className="ch-rsm-skel ch-rsm-page">
      {/* What is already known stays: the title is the real word, and the list is named. Only the figures wait. */}
      <div className="ch-rsm-head" aria-hidden="true">
        <LargeTitle as="p" hidden>Roster</LargeTitle>
        <Skeleton width={150} height={22} />
      </div>
      <div className={'ch-rs-tcard ch-rs-tcard--skel' + (coach ? ' is-coach' : ' is-player')} aria-hidden="true">
        <Skeleton width="44%" height={14} />
        <Skeleton width="30%" height={12} />
        <Skeleton width="100%" height={10} />
        <Skeleton width="70%" height={12} />
      </div>
      {coach && (
        <div className="ch-rsx-sec is-tight" aria-hidden="true">
          <div className="ch-rs-ldrs">
            <Skeleton width={208} height={146} radius={14} />
            <Skeleton width={208} height={146} radius={14} />
          </div>
          <Skeleton width="78%" height={16} />
        </div>
      )}
      {/* The sort, at its loaded height, then the list's card under its title. */}
      <div className="ch-rsx-sort ch-rsx-sort--skel" aria-hidden="true">
        <Skeleton width="100%" height={44} radius={12} />
      </div>
      <div className="ch-rsx-sec is-tight is-roll">
        <div className="ch-surface ch-surface--card" aria-hidden="true">
          <div className="ch-surface__head">
            <div>
              <h2 className="ch-surface__title">{title}</h2>
              {coach && (
                <div className="ch-surface__sub">
                  <Skeleton width={210} height={14} />
                </div>
              )}
            </div>
          </div>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="ch-group__row" data-two-line="">
              <Skeleton width={32} height={32} radius={16} />
              <span className="ch-rsx-row__b">
                <Skeleton width={`${52 - i * 5}%`} height={13} />
                <Skeleton width={`${70 - i * 7}%`} height={11} />
              </span>
              <Skeleton width={34} height={16} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
