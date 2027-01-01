import { TERMS } from '../../lib/glossary';
import { filterFor, hasRange, rangeOf, type ChFilter } from '../../data/stats-filter';
import { WindowSwitch } from './WindowSwitch';
import { Skeleton, SkelLine } from '../../ui/States';
import '../../styles/stats.css';
import '../../styles/stats-redesign.css';
import '../../styles/stats-player.css';
import { LedgerDeskSkeleton } from './ledger/LedgerSkeleton';

/*
 * The desktop route loading for the bento, the layout /stats lands on (StatsTeam's and StatsPlayer's default `layout`). It is the
 * loaded desk's own frame: the head (.ch-shs-dhead), the control row with the real switch held still, then the cards in the same
 * grid (.ch-shs-desk__sum, .ch-shs-duo) in the same slots, so nothing jumps from an old board or profile into the bento when the
 * page lands (PLACEHOLDERS #10). Static blocks only: the cards and their titles are there at once, and the bars wait the busy
 * delay (ch-busy-wait), as the phone's skeleton does (ShsSkeleton.tsx).
 *
 * Heights: a card whose body is the phone's at the desk's half width keeps the phone's measured height (ShsSkeleton.tsx); the two
 * cards on one row of the player's bento take the taller one's, as the loaded row stretches them (align-items: stretch). The team's
 * Scoring average sets its figure beside the bars on a desk (.ch-shs-tscore at 600px and wider), so it is lower than the phone's,
 * and the player's is the phone's plus the desk's larger hero figure (56px over 44px).
 */

const still = () => {};

function Card({ title, height, feature = false, wide = false, go }: { title: string; height: number; /** The loaded card's own name, for a card the grid places by it. */ go?: string; feature?: boolean; /** Across both columns, as Strokes gained is loaded. */ wide?: boolean }) {
  return (
    <div className={'ch-shs-card ch-shs-skel-card' + (feature ? ' ch-shs-feature' : '')} data-ch-ground={feature ? 'paper' : undefined} data-go={go} data-ch-wide={wide ? '' : undefined} style={{ height: `calc(${height} * var(--ch-type-k))` }}>
      <div className="ch-shs-ah">
        <h3>{title}</h3>
        {!feature && <span className="ch-shs-skel ch-shs-skel--meta" aria-hidden="true" />}
      </div>
      {/* The green card waits plain: no bar, no sheen on the green. */}
      {feature ? null : (
        <>
          <span className="ch-shs-skel ch-shs-skel--v" aria-hidden="true" />
          <span className="ch-shs-skel ch-shs-skel--blk" aria-hidden="true" />
        </>
      )}
    </div>
  );
}

/** The desk's control row: the switch on the window the address names, held still, and the round filter's button beside it. */
function Controls({ filter }: { filter: ChFilter }) {
  return (
    <div className="ch-shs-dctl ch-br-seg" inert>
      <div className="ch-shs-ctl__row">
        <WindowSwitch value={rangeOf(filter)} span={filter.span ?? 'season'} onScope={still} custom={hasRange(filter)} />
        <div className="ch-sf" aria-hidden="true">
          <Skeleton width={78} height={30} radius={10} />
        </div>
      </div>
    </div>
  );
}

/** Season bests under the team's cards: the card's head, then its five rows (a label, the player, the figure). */
function BestsSkeleton() {
  return (
    <section className="ch-st-card">
      <div className="ch-st-card__head">
        <div>
          <h2>Season bests</h2>
          <SkelLine line={18} bar={12} width={180} />
        </div>
      </div>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="ch-best__r" aria-hidden="true">
          <span className="ch-best__k">
            <Skeleton width={80} height={12} />
          </span>
          <span className="ch-who">
            <Skeleton width={26} height={26} radius={13} />
            <span>
              <SkelLine line={19} bar={13} width={120} />
              <SkelLine line={18} bar={11} width={160} />
            </span>
          </span>
          <Skeleton width={36} height={15} />
        </div>
      ))}
    </section>
  );
}

/** Team stats on a desk while it loads (CH-4401): the head, the switch, Scoring average across the top, the team's game and its players side by side, then Season bests. */
export function StatsTeamBentoSkeleton({ filter = filterFor(), ledger = false }: { filter?: ChFilter; /** clubhouse_team_stats_ledger on: the ledger's own shape, then Team putting and Season bests as the page keeps them. */ ledger?: boolean }) {
  return (
    <main className="ch-st ch-st--shs" aria-busy="true" aria-label="Loading stats" data-ch-code="CH-4401" data-canopy="">
      <div className="ch-st-desk">
        <header className="ch-shs-dhead ch-head--home" data-canopy-head="tight">
          <div className="ch-shs-dhead__row">
            <div className="ch-shs-dhead__id">
              {/* The team and season over the title, and what the figures count under it. */}
              <span className="ch-shs-dhead__k">
                <SkelLine line={18} bar={12} width={150} />
              </span>
              <h1 className="ch-display">Team stats</h1>
              <p>
                <SkelLine line={20} bar={14} width={260} />
              </p>
            </div>
            <div className="ch-shs-dhead__act" aria-hidden="true">
              <Skeleton width={83} height={36} radius={12} />
            </div>
          </div>
        </header>
        <div className="ch-shs ch-shs--desk ch-shs--desk-team">
          <Controls filter={filter} />
          {ledger ? (
            <div className="ch-stl-keep">
              <LedgerDeskSkeleton />
              <Card title="Team putting" height={354} />
              <BestsSkeleton />
            </div>
          ) : (
          <div className="ch-shs-desk">
            <div className="ch-shs-desk__sum">
              <h2 className="ch-shs-sech">Overview</h2>
              <Card title="Scoring average" height={266} feature />
              <h2 className="ch-shs-sech">Team game</h2>
              <Card title="Strokes gained by leg" height={324} />
              <h2 className="ch-shs-sech">Players</h2>
              <Card title="Who gains and loses" height={279} />
              <BestsSkeleton />
            </div>
          </div>
          )}
        </div>
      </div>
    </main>
  );
}

/**
 * A player's stats on a desk while they load (CH-5403), their own or a coach's `?player=`: the head (for a coach the way back, the
 * player's name and three actions), the switch, Overview (the score, then Start here beside Strokes gained), the game's four
 * parts on two shared rows, the hole by hole cards, and Rounds beside Development.
 */
export function StatsPlayerBentoSkeleton({ filter = filterFor(), coach = false }: { filter?: ChFilter; /** A coach waiting on a player's page: the name is not known yet, and the game is not theirs. */ coach?: boolean }) {
  return (
    <main className="ch-st is-desk ch-st--shs" aria-busy="true" aria-label="Loading player stats" data-ch-code="CH-5403" data-canopy="">
      <header className="ch-shs-dhead" data-canopy-head="tight">
        {coach && (
          <div className="ch-st-back" aria-hidden="true">
            <Skeleton width={112} height={30} radius={10} />
          </div>
        )}
        <div className="ch-shs-dhead__row">
          <Skeleton width={40} height={40} radius={20} />
          <div className="ch-shs-dhead__id">
            {coach ? (
              <>
                {/* P004-D7: the page keeps its one h1 while it loads; the player's name is a bar until it is known. */}
                <h1 className="ch-sr-only">Player stats</h1>
                <SkelLine line={47.5} bar={36} width={240} />
              </>
            ) : (
              <h1 className="ch-display">My stats</h1>
            )}
            <p>
              <SkelLine line={20} bar={14} width={280} />
            </p>
          </div>
          {coach && (
            <div className="ch-shs-dhead__act" aria-hidden="true">
              <Skeleton width={108} height={36} radius={10} />
              <Skeleton width={132} height={36} radius={10} />
              <Skeleton width={118} height={36} radius={10} />
            </div>
          )}
        </div>
      </header>
      <div className="ch-shs ch-shs--desk ch-shs-player ch-num">
        <Controls filter={filter} />
        <div className="ch-shs-desk">
          <div className="ch-shs-desk__sum">
            <h2 className="ch-shs-sech">Overview</h2>
            <Card title="Scoring average" height={coach ? 414 : 382} feature />
            <Card title="Start here" height={393} go="start" />
            <Card title="Strokes gained" height={393} go="sg" />
            <Card title="At a glance" height={264} />
            <Card title="What changed" height={148} />
            <h2 className="ch-shs-sech">{coach ? 'Game' : 'Your game'}</h2>
            <div className="ch-shs-duo">
              <div className="ch-shs-duo__col">
                <Card title="Off the tee" height={320} />
                <Card title="Approach" height={435} />
              </div>
              <div className="ch-shs-duo__col">
                <Card title={TERMS.shortGame.long} height={320} />
                <Card title="Putting" height={435} />
              </div>
            </div>
            <h2 className="ch-shs-sech">Hole by hole</h2>
            <div className="ch-shp-pair">
              <Card title="Taking the chances" height={316} />
              <Card title="By par" height={316} />
              <Card title="Toughest holes" height={280} />
              <Card title="By kind of round" height={280} />
            </div>
            <div className="ch-shs-duo">
              <div className="ch-shs-duo__col">
                <h2 className="ch-shs-sech">Rounds</h2>
                <Card title="Round by round" height={382} />
              </div>
              <div className="ch-shs-duo__col">
                <h2 className="ch-shs-sech">Development</h2>
                <Card title="Goals and focus areas" height={382} />
                {/* A coach's Add focus area under the goals, where the loaded page keeps it. */}
                {coach && <Skeleton width={136} height={30} radius={10} />}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
