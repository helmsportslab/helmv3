'use client';

import { MessageSquare } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import type { ChPlayerRoster, ChTeammate } from '../../data/roster-player';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import { SearchField } from '../../ui/SearchField';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { formatHcp } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { useChSessionState } from '../../lib/session-state';
import { useChPhone } from '../../lib/use-phone';
import { coachMessageHref, TEAMMATES_ARRIVE, TeamRosterPhoneCrh } from './TeamRosterPhoneCrh';
import { RosterTeamCard } from './RosterTeamCard';
import { useHomeDayRollover } from '../home/use-day-rollover';
import { CLASS_NOT_SET, yearKeyOf, yearLineOf, type RosterClock } from './format';
import { classmatesOf, handicapPlace, sortTeammates, type TeamSort } from './team';
import '../../styles/roster.css';
import { SideScroll } from '../../ui/SideScroll';

/**
 * The player's Roster (owner, 2026-10-01: "the same thing as coach except they can't click"): the coach's screen
 * with nothing to open and nothing to do. No row is a link or a button, there is no invite, export, join
 * request, player panel or "needs a look", and a teammate shows what Fairway's player roster did (name, class year
 * and handicap), never scores. Search and the sort only change what this screen lists.
 */
function TeamDayRollover({ clock }: { clock: RosterClock }) {
  useHomeDayRollover(clock, !clock);
  return null;
}

export function TeamRoster({ data }: { data: ChPlayerRoster; }) {
  const router = useRouter();
  const phone = useChPhone();
  // REC-C15: the search and the order come back when the player returns, kept per team.
  const [q, setQ] = useChSessionState('q', '');
  const [sort, setSort] = useChSessionState<TeamSort>('sort', 'name');

  const { players } = data;
  // A joined player is always on their own roster, so a new team's first run is a roster of one (CH-3309).
  const solo = players.length === 1 && players[0]!.isYou;
  // The season stands once: on the card, or beside the team's name when there is no card.
  const carded = !data.playersError && players.length > 0;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sortTeammates(
      players.filter((p) => p.name.toLowerCase().includes(needle)),
      sort,
      data.clock,
    );
  }, [players, q, sort, data.clock]);

  if (phone) {
    return (
      <>
        <TeamDayRollover clock={data.clock} />
        <TeamRosterPhoneCrh data={data} onRetry={() => router.refresh()} />
      </>
    );
  }

  return (
    // The coach's page material (P003 #1): the framed head and the Ledger, so player and coach read as one product.
    <main className="ch-rs" data-canopy="" data-ch-crh="on">
      <TeamDayRollover clock={data.clock} />
      <header className="ch-rs-head" data-canopy-head="tight" data-canopy-tight-always="">
        <div>
          <span className="ch-rs-team">
            <span className="ch-rs-team__name">{carded ? data.teamName : [data.teamName, data.season].filter(Boolean).join(' · ')}</span>
          </span>
          <h1 className="ch-display">Roster</h1>
        </div>
      </header>

      {/* The season and who is on it beside who to ask: the same card the phone leads with. */}
      <div className="ch-rs-ptop">
        {carded && <RosterTeamCard viewer="player" season={data.season} players={players} classmates={classmatesOf(players)} place={handicapPlace(players)} clock={data.clock} />}
        <TeamCoaches coaches={data.coaches} onRetry={() => router.refresh()} />
      </div>

      {data.playersError ? (
        <InlineNotice
          code="CH-3210"
          title="The roster didn’t load"
          body="Your team is safe. Try again."
          onRetry={() => router.refresh()}
        />
      ) : players.length === 0 ? (
        // ROS-10 (CH-3307): players join themselves with the team's code, which their coach shares.
        <EmptyState size="page" next="none" code="CH-3307" shape="people" title="No one on the roster yet" body={TEAMMATES_ARRIVE} />
      ) : solo ? (
        <>
          {/* Nothing to search or sort for one row. */}
          <SectionBoundary surface="roster.team" label="The roster" code="CH-3211">
            <TeammateList rows={rows} q={q} onClearSearch={() => setQ('')} clock={data.clock} />
          </SectionBoundary>
          <p className="ch-rs-solo" data-ch-code="CH-3309">
            You’re the first one here. Teammates show up as they join.
          </p>
        </>
      ) : (
        <>
          <div className="ch-rs-bar">
            <SearchField className="ch-rs-search" value={q} onChange={setQ} placeholder="Search players by name" label="Search players" />
            <div className="ch-rs-bar__r">
              <Segmented<TeamSort>
                size="sm"
                label="Sort players"
                value={sort}
                onChange={setSort}
                options={[
                  { value: 'name', label: 'Name' },
                  { value: 'class', label: 'Class' },
                  { value: 'hcp', label: TERMS.handicap.long },
                ]}
              />
            </div>
          </div>

          <SectionBoundary surface="roster.team" label="The roster" code="CH-3211">
            <TeammateList rows={rows} q={q} onClearSearch={() => setQ('')} clock={data.clock} />
          </SectionBoundary>
        </>
      )}
    </main>
  );
}

/**
 * The team's coaches above the players (wave 7): name and role in the roster's own Ledger (CH-3808), and Message (ROS-9: a
 * player starts a conversation with a coach from here; teammates' rows stay plain text). Left out when the team has none on
 * record; when they didn't load, it says so (REC-C47).
 */
function TeamCoaches({ coaches, onRetry }: { coaches: ChPlayerRoster['coaches']; onRetry: () => void }) {
  if (coaches === null) return <InlineNotice title="Coaches didn’t load" body={FAILURE_COPY.shown} onRetry={onRetry} />;
  if (!coaches?.length) return null;
  return (
    <SideScroll className="ch-rs-list ch-rs-list--team ch-rs-coaches ch-sheet" role="table" aria-label="Coaches" data-ch-code="CH-3808">
      <div className="ch-rs-row ch-rs-row--head ch-well-soft" role="row">
        <span role="columnheader">Coach</span>
        <span role="columnheader">Role</span>
        <span role="columnheader">
          <span className="ch-sr-only">Message</span>
        </span>
      </div>
      {coaches.map((c) => (
        <div key={c.id} role="row" className="ch-rs-row">
          <span role="cell" className="ch-rs-who__cell">
            <span className="ch-rs-who ch-rs-who--static">
              <Avatar name={c.name} size="lg" />
              <span>
                <b>{c.name}</b>
              </span>
            </span>
          </span>
          <span role="cell" className="ch-rs-num2">
            {c.role}
          </span>
          <span role="cell" className="ch-rs-coach__msg">
            {coachMessageHref(c.userId) && (
              <Button data-ctl="CTL-P003-063" size="sm" variant="ghost" leftIcon={MessageSquare} href={coachMessageHref(c.userId)!} aria={{ label: `Message ${c.name}` }}>
                Message
              </Button>
            )}
          </span>
        </div>
      ))}
    </SideScroll>
  );
}

/**
 * The teammates, one row each: plain text, never a control (CH-3807). Desk Roster has one layout, the list (#2955
 * retired the Team view card grid). Its own component so the boundary contains it.
 */
function TeammateList({ rows, q, onClearSearch, clock }: { rows: ChTeammate[]; q: string; onClearSearch: () => void; clock?: RosterClock }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        kind="filtered"
        code="CH-3302"
        title={`No players match “${q.trim()}”`}
        body="Search matches player names."
        action={<Button data-ctl="CTL-P003-051" onClick={onClearSearch}>Show everyone</Button>}
      />
    );
  }
  return (
    <SideScroll className="ch-rs-list ch-rs-list--team ch-sheet" role="table" aria-label="Roster" data-ch-code="CH-3807">
      <div className="ch-rs-row ch-rs-row--head ch-well-soft" role="row">
        <span role="columnheader">Player</span>
        <span role="columnheader">Class</span>
        <span role="columnheader" className="r">
          Handicap
        </span>
      </div>
      {rows.map((p) => (
        <div key={p.id} role="row" className={'ch-rs-row' + (p.isYou ? ' is-you' : '')}>
          <span role="cell" className="ch-rs-who__cell">
            <span className="ch-rs-who ch-rs-who--static">
              <Avatar name={p.name} id={p.id} size="lg" year={yearKeyOf(p.gradYear, clock)} />
              <span>
                <b>{p.name}</b>
                {p.isYou && <span className="ch-rsx-chip is-you">You</span>}
              </span>
            </span>
          </span>
          <span role="cell" className="ch-rs-num2">
            {yearLineOf(p.gradYear, clock) ?? CLASS_NOT_SET}
          </span>
          <span role="cell" className="r ch-num ch-rs-num2">
            {formatHcp(p.handicap)}
          </span>
        </div>
      ))}
    </SideScroll>
  );
}
