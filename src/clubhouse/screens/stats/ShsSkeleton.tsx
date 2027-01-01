import { TERMS } from '../../lib/glossary';
import { filterFor, hasRange, rangeOf, type ChFilter } from '../../data/stats-filter';
import { WindowSwitch } from './WindowSwitch';
import { LargeTitleSkeleton } from '../../ui/LargeTitle';
import '../../styles/stats-redesign.css';
import '../../styles/stats-player.css';
import { LedgerPhoneSkeleton } from './ledger/LedgerSkeleton';

/** Reserve the populated layout at default text size. Overview measured at 390px in Chromium, variable data can reflow. */
const SECTIONS: ReadonlyArray<{ name: string; cards: ReadonlyArray<{ title: string; height: number; feature?: boolean }> }> = [
  {
    name: 'Overview',
    cards: [
      { title: 'Start here', height: 381 },
      { title: 'Scoring average', height: 750, feature: true },
      { title: 'Strokes gained', height: 475 },
      { title: 'At a glance', height: 566 },
      { title: 'What changed', height: 254 },
    ],
  },
  {
    name: 'Your game',
    cards: [
      { title: 'Off the tee', height: 330 },
      { title: 'Approach', height: 466 },
      { title: TERMS.shortGame.long, height: 369 },
      { title: 'Putting', height: 526 },
    ],
  },
  {
    name: 'Hole by hole',
    cards: [
      { title: 'Taking the chances', height: 268 },
      { title: 'By par', height: 316 },
      { title: 'Toughest holes', height: 262 },
      { title: 'By kind of round', height: 286 },
    ],
  },
  { name: 'Rounds', cards: [{ title: 'Round by round', height: 388 }] },
  { name: 'Development', cards: [{ title: 'Goals and focus areas', height: 310 }] },
];

const TEAM_SECTIONS: typeof SECTIONS = [
  { name: 'Overview', cards: [{ title: 'Scoring average', height: 354, feature: true }] },
  { name: 'Team game', cards: [{ title: 'Strokes gained by leg', height: 344 }] },
  { name: 'Players', cards: [{ title: 'Who gains and loses', height: 299 }] },
];

/**
 * The loading page: the real switch on the choice the address names, held still; titles and section names show; meta, figure and body
 * are bars; the green card is plain (criteria 93 to 96).
 */
export function ShsPlayerSkeleton({ filter, coach = false }: { filter?: ChFilter; /** A coach waiting on a player's page: the game is not theirs, and the player's name is not known yet. */ coach?: boolean }) {
  return <Skeleton sections={coach ? SECTIONS.map((s) => (s.name === 'Your game' ? { ...s, name: 'Game' } : s)) : SECTIONS} filter={filter} head={coach} />;
}

/** Team Stats' (today's CH-4401 stays on the container). */
export function ShsTeamSkeleton({ filter, ledger = false }: { filter?: ChFilter; /** clubhouse_team_stats_ledger on: the ledger's own shape. */ ledger?: boolean }) {
  return <Skeleton sections={TEAM_SECTIONS} code="CH-4401" filter={filter} ledger={ledger} />;
}

const still = () => {};

function Skeleton({ sections, code, filter = filterFor(), head = false, ledger = false }: { sections: typeof SECTIONS; code?: string; filter?: ChFilter; ledger?: boolean; /** A coach's view of a player opens with the player's head (the avatar, the name as the page's large title, the facts): its block stands here so the switch and the cards do not drop 85px when the page lands. */ head?: boolean }) {
  const team = sections === TEAM_SECTIONS;
  const body = (
    <>
      {head && (
        <div className="ch-shs-skel-head" aria-hidden="true">
          <span className="ch-shs-skel ch-shs-skel--av" />
          <span className="ch-shs-skel-head__id">
            <LargeTitleSkeleton width={170} />
            <span className="ch-shs-skel-head__facts">
              <span className="ch-shs-skel" />
            </span>
          </span>
        </div>
      )}
      <div className="ch-shs-ctl ch-br-seg" inert>
        <div className="ch-shs-ctl__row">
          {/* The control is known before the figures are: it is drawn as itself, so nothing changes shape when they land. */}
          <WindowSwitch value={rangeOf(filter)} span={filter.span ?? 'season'} onScope={still} custom={hasRange(filter)} />
          <span className="ch-sf__open ch-shs-skel-f" />
        </div>
      </div>
      <div className="ch-shs-sheet ch-shs-is-loading">
        {ledger ? <LedgerPhoneSkeleton /> : sections.map((s) => (
          <section key={s.name} className="ch-shs-skel-sec">
            <h2 className="ch-shs-sech">{s.name}</h2>
            {s.cards.map((c) => (
              <div key={c.title} className={'ch-shs-card ch-shs-skel-card' + (c.feature ? ' ch-shs-feature' : '')} data-go={c.title === 'Start here' ? 'start' : c.title === 'Strokes gained' ? 'sg' : undefined} data-ch-ground={c.feature ? 'paper' : undefined} style={{ height: `calc(${c.height} * var(--ch-type-k))` }}>
                <div className="ch-shs-ah">
                  <h3>{c.title}</h3>
                  {!c.feature && <span className="ch-shs-skel ch-shs-skel--meta" aria-hidden="true" />}
                </div>
                {/* The green card waits plain: no bar, no sheen on the green. */}
                {c.feature ? null : (
                  <>
                    <span className="ch-shs-skel ch-shs-skel--v" aria-hidden="true" />
                    <span className="ch-shs-skel ch-shs-skel--blk" aria-hidden="true" />
                  </>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
  // The player page's styles hang on `.ch-shs-player` inside the page, so the loading page nests it the way the loaded one does.
  return (
    <main className={team ? 'ch-st is-phone ch-shs' : 'ch-st is-phone'} aria-busy="true" aria-label="Loading stats" data-ch-code={code}>
      {team ? body : <div className="ch-shs ch-shs-player ch-num ch-br-seg">{body}</div>}
    </main>
  );
}
