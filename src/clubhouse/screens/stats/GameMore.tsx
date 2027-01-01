import { roundShares } from '../../lib/shares';
import { useContext, type ReactNode } from 'react';
import type { GolfStats } from '@/lib/utils/golf-stats-calculator-shots';
import type { ChPuttBand } from '../../data/stats-common';
import type { ChProfileExtra } from '../../data/stats-player';
import { changeInk, formatAvg, formatDistance, formatFixed, formatPct, formatSigned, formatToPar, NO_DATA } from '../../lib/format';
import { InlineNotice } from '../../ui/Notices';
import { Compare } from './charts';
import { ScoreMixBar } from './ScoreMixBar';
import { DataTable, Empty, MoreOpen, Panel, RoundLine, SectorGrid, Tiles, type Cell, type Tone } from './detail';
import { HBars } from './MiniCharts';
import { plural } from '../../lib/plural';
import { NoData } from '../../ui/NoData';
import { chanceRows } from './player-widgets';

/**
 * Game detail's "More detail": for each section the figures the production
 * player stats page shows below its headline (PARITY.md). Every figure is
 * GolfStats (the calculator production uses) or the window's own round, hole
 * and shot rows, over the same rounds as the section above it. A panel with
 * nothing behind it says so (CH-5317), never a zero.
 */

const pct = formatPct;
const num = formatFixed;
const ft = (v: number | null | undefined, d = 1) => (v == null ? NO_DATA : `${formatFixed(v, d)} ft`);
const tone = (v: number | null | undefined, ref: number | null | undefined, lowerIsBetter = false): Tone =>
  v == null || ref == null ? undefined : (lowerIsBetter ? v <= ref : v >= ref) ? 'gain' : 'loss';

const NOTHING = 'CH-5317';
const LINE = 'CH-5314';

/** A per-round line needs two rounds with the figure; with fewer it says what it needs. */
function ByRound({ points, unit, digits, label, what, lowerIsBetter = false, avg }: { points: Array<{ label: string; value: number; at?: string }>; unit: string; digits: number; label: string; what: string; lowerIsBetter?: boolean; /** The window's own figure (CH-12). */ avg?: number | null }) {
  return points.length >= 2 ? <RoundLine points={points} unit={unit} digits={digits} label={label} lowerIsBetter={lowerIsBetter} avg={avg} /> : <Empty code={LINE}>A line needs two rounds with {what}; this window has {points.length}.</Empty>;
}

/** A shot read that failed is said, not shown as none logged. */
function Shots({ error, code, what, onRetry, children }: { error: boolean; code: string; what: string; onRetry?: () => void; children: ReactNode }) {
  if (!error) return <>{children}</>;
  return <InlineNotice code={code} title={`${what} didn’t load.`} body="The rest of Game detail is correct. Try again." onRetry={onRetry} />;
}

export function ScoringMore({ s, x, practiceExcluded = false, onRetry }: { s: GolfStats; x: ChProfileExtra; practiceExcluded?: boolean; onRetry?: () => void }) {
  const chances = chanceRows(x.holeSplits);
  const at = (v: { course: string; date: string } | null) => (v ? `${v.course} · ${v.date}` : null);
  // A 9-hole score and an 18-hole score are not the same best: with 9-hole rounds in the window each length has its own best and worst.
  const mixed = x.nineRounds > 0;
  const lengths: Array<{ label: string; best: number | null; worst: number | null; at: string | null; n: number }> = [
    // The course and date are the window's own best when it is the calculator's (it reads the newest 100 rounds with hole data), never another round's.
    { label: '18-hole', best: s.bestRound18, worst: s.worstRound18, at: x.bests.score?.value === s.bestRound18 ? at(x.bests.score) : null, n: s.roundsPlayed18 },
    { label: '9-hole', best: s.bestRound9, worst: s.worstRound9, at: x.bests9?.score && x.bests9.score.value === s.bestRound9 ? at(x.bests9.score) : null, n: s.roundsPlayed9 },
  ];
  const best = x.bests.score;
  const types: Array<[string, number | null, number]> = [
    ['Practice', s.practiceScoringAvg, s.practiceRounds],
    ['Qualifying', s.qualifyingScoringAvg, s.qualifyingRounds],
    ['Tournament', s.tournamentScoringAvg, s.tournamentRounds],
  ];
  const parMix = ([3, 4, 5] as const).map((p) => ({ p, d: s.scoringByPar[`par${p}` as const] }));
  return (
    <>
      <Panel title="Scoring numbers" wide>
        <Tiles
          label="Scoring numbers"
          items={[
            { label: 'Average to par', value: s.avgScoreToPar == null ? NO_DATA : formatToPar(s.avgScoreToPar, 2), sub: 'Per 18 holes' },
            ...(mixed
              ? lengths
                  .filter((l) => l.n > 0)
                  .flatMap((l) => [
                    { label: `Best ${l.label} round`, value: l.best == null ? NO_DATA : String(l.best), sub: l.at },
                    { label: `Worst ${l.label} round`, value: l.worst == null ? NO_DATA : String(l.worst) },
                  ])
              : [
                  { label: 'Best round', value: s.bestRound == null ? NO_DATA : String(s.bestRound), sub: best && best.value === s.bestRound ? `${best.course} · ${best.date}` : null },
                  { label: 'Worst round', value: s.worstRound == null ? NO_DATA : String(s.worstRound) },
                ]),
          ]}
        />
      </Panel>
      <Panel title="Outcomes by par" wide note="Share of that par’s holes, with the average to par a hole.">
        <div className="ch-gx-pars">
          {parMix.map(({ p, d }) =>
            d.total === 0 ? (
              <div key={p} className="ch-gx-pm is-empty" data-ch-code={NOTHING}>
                <b>Par {p}s</b>
                <span>No par {p} holes scored in this window.</span>
              </div>
            ) : (
              <div key={p} className="ch-gx-pm">
                <b>Par {p}s</b>
                <span className="ch-num">
                  {d.avgToPar == null ? <NoData /> : `${formatSigned(d.avgToPar, 2)} / hole`} · {d.total} holes
                </span>
                <ScoreMixBar counts={{ eagle: d.eagle, birdie: d.birdie, par: d.par, bogey: d.bogey, double: d.doublePlus }} label={`Par ${p}s`} compact />
              </div>
            ),
          )}
        </div>
      </Panel>
      {chances && (
        <Panel title="Taking the chances" anchor="chances">
          <Tiles label="Taking the chances" items={chances.map((c) => ({ label: c.label, value: c.pct == null ? <NoData /> : `${c.pct}%`, sub: c.needs ?? `${c.made} of ${c.of}`, empty: c.pct == null, code: NOTHING }))} />
        </Panel>
      )}
      <Panel title="By round type" anchor="round-type" note={`${mixed ? 'Average score per 18 holes, by round type.' : 'Average score of 18-hole rounds of each type in this window.'}${practiceExcluded ? ' Practice rounds are looked for before the round limit and do not count toward the scoring average.' : ''}`} how={mixed ? 'Each type’s rounds in this window: a 9-hole score counts as half a round.' : undefined}>
        <Tiles
          label="Scoring by round type"
          items={types.map(([l, avg, n]) => ({
            label: l,
            value: formatAvg(avg),
            sub: n ? `${plural(n, 'round')}` : 'No rounds',
            empty: n === 0,
            code: 'CH-5312',
          }))}
        />
      </Panel>
      <Panel title="Streaks and records">
        <Tiles
          label="Streaks and records"
          items={[
            { label: 'Most birdies in a round', value: String(s.mostBirdiesRound) },
            { label: 'Most birdies in a row', value: String(s.mostBirdiesRow) },
            { label: 'Most pars in a row', value: String(s.mostParsRow) },
            { label: 'Longest no-3-putt streak', value: String(s.longestNo3PuttStreak), sub: 'holes' },
            { label: 'Longest hole-out', value: formatDistance(s.longestHoleOut), empty: s.longestHoleOut == null, code: NOTHING },
          ]}
        />
      </Panel>
      <Panel title="Toughest holes" anchor="toughest" wide note="Average to par by course and hole." how={`A hole needs ${x.toughest?.minPlays ?? 3} plays on its course to be ranked.`}>
        <Shots error={x.holesError} code="CH-5209" what="Toughest holes" onRetry={onRetry}>
          {x.toughest && x.toughest.holes.length > 0 ? (
            <ol className="ch-gx-rank">
              {x.toughest.holes.map((h, i) => (
                <li key={`${h.course}#${h.hole}`}>
                  <span className="ch-gx-rank__n ch-num">{i + 1}</span>
                  <b>
                    Hole {h.hole} · Par {h.par}
                    <small className="ch-gx-rank__course">{h.course}</small>
                  </b>
                  <em className="ch-num">
                    {h.plays} plays · {h.doublePlus} double or worse
                  </em>
                  <span className={'ch-num ' + changeInk(h.avgToPar, true, 1)}>{formatSigned(h.avgToPar, 1)}</span>
                </li>
              ))}
            </ol>
          ) : x.toughest?.belowFloor ? (
            <Empty code="CH-5311">Need {x.toughest.minPlays}+ plays of a hole on one course before it can be ranked. No hole has been played that often in this window yet.</Empty>
          ) : (
            <Empty code={NOTHING}>No hole-by-hole scores in this window.</Empty>
          )}
        </Shots>
      </Panel>
    </>
  );
}

export function TeeMore({ s, x, onRetry }: { s: GolfStats; x: ChProfileExtra; onRetry?: () => void }) {
  const type = [
    { label: 'Par 4', value: s.fairwayPctPar4 },
    { label: 'Par 5', value: s.fairwayPctPar5 },
    { label: 'Driver', value: s.fairwayPctDriver },
    { label: 'Other clubs', value: s.fairwayPctNonDriver },
  ];
  const club: Array<[string, number | null, number | null]> = [
    ['Driver', s.missLeftPctDriver, s.missRightPctDriver],
    ['Other clubs', s.missLeftPctNonDriver, s.missRightPctNonDriver],
  ];
  return (
    <>
      <Panel title="Fairways by tee type" note="Fairway rate on par 4 and par 5 tee shots, and by the club used.">
        {type.some((r) => r.value != null) ? <Compare unit="%" max={100} rows={type} /> : <Empty code={NOTHING}>No par 4 or par 5 tee shots are logged in this window.</Empty>}
      </Panel>
      <Panel title="Tee miss by club" note="Share of the lateral misses, by the club used off the tee.">
        {club.some(([, l, r]) => l != null || r != null) ? (
          <DataTable label="Tee miss by club" cols={['Club', 'Left', 'Right']} rows={club.map(([l, a, b]) => ({ key: l, head: l, cells: [pct(a), pct(b)] }))} />
        ) : (
          <Empty code={NOTHING}>No tee misses with a direction are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Where tee shots finish" wide note="Shots with no direction logged count as center.">
        <Shots error={x.sprayError} code="CH-5212" what="Where shots finish" onRetry={onRetry}>
          {x.spray && x.spray.driving.shots > 0 ? <SectorGrid g={x.spray.driving} unit="tee shots" sides /> : <Empty code="CH-5315">No tee shots with a finish are logged in this window.</Empty>}
        </Shots>
      </Panel>
      <Panel title="Fairways by round" wide>
        <ByRound points={x.series.fairway} unit="%" digits={0} label="Fairways hit by round" what="fairway holes" avg={x.series.avg?.fairway} />
      </Panel>
    </>
  );
}

/** The approach bands the calculator keeps (each lies, each cell an average; the counts behind them are `approachCells`, which the screen does not print). Ask's distance report quotes the first four. */
export const APPROACH_ROWS = [
  ['50–75', '30_75', 'Eff30_75', 'Prox30_75'],
  ['75–100', '75_100', 'Eff75_100', 'Prox75_100'],
  ['100–125', '100_125', 'Eff100_125', 'Prox100_125'],
  ['125–150', '125_150', 'Eff125_150', 'Prox125_150'],
  ['150–175', '150_175', 'Eff150_175', 'Prox150_175'],
  ['175–200', '175_200', 'Eff175_200', 'Prox175_200'],
  ['200–225', '200_225', 'Eff200_225', 'Prox200_225'],
  ['225+', '225_plus', 'Eff225Plus', 'Prox225Plus'],
] as const;

export function ApproachMore({ s, x, onRetry }: { s: GolfStats; x: ChProfileExtra; onRetry?: () => void }) {
  const eff = (k: string) => (s as unknown as Record<string, { fairway: number | null; rough: number | null; sand: number | null }>)[`approach${k}`]!;
  const prox = (k: string) => (s as unknown as Record<string, number | null>)[`approach${k}`] ?? null;
  const effRows = APPROACH_ROWS.map(([label, , e, p]) => ({ label, e: eff(e), p: prox(p) }));
  const hasEff = effRows.some((r) => r.e.fairway != null || r.e.rough != null || r.e.sand != null || r.p != null);
  const miss = s.approachMissByBand ?? {};
  const missRows = APPROACH_ROWS.filter(([, k]) => miss[k]);
  return (
    <>
      <Panel title="Approach numbers" wide>
        <Tiles
          label="Approach numbers"
          items={[
            { label: 'GIR per round', value: num(s.girPerRound), sub: 'Per 18 holes' },
            { label: 'Proximity · green hit', value: ft(s.approachProximityWhenHitGreen), sub: 'When the green is found' },
            { label: 'Proximity · green missed', value: ft(s.approachProximityWhenMissedGreen), sub: 'When it is missed' },
            { label: 'GIR · par 3', value: pct(s.girPctPar3) },
            { label: 'GIR · par 4', value: pct(s.girPctPar4) },
            { label: 'GIR · par 5', value: pct(s.girPctPar5) },
          ]}
        />
      </Panel>
      <Panel title="Strokes to hole out" wide note="Strokes to hole out by distance and lie, and the finish on greens hit." how="Averages only: the calculator keeps no count per cell.">
        {hasEff ? (
          <DataTable
            label="Strokes to hole out by distance and lie"
            cols={['Yards to the pin', 'Fairway', 'Rough', 'Sand', 'Finish · green hit']}
            rows={effRows.map((r) => ({ key: r.label, head: r.label, cells: [num(r.e.fairway, 2), num(r.e.rough, 2), num(r.e.sand, 2), ft(r.p)] }))}
          />
        ) : (
          <Empty code={NOTHING}>No approaches of 50 yards or more are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Misses by distance" wide note="Where missed greens finish, by the distance they were hit from." how="A miss that was short and left counts on both axes, so a row can add to more than 100%.">
        {missRows.length ? (
          <DataTable
            label="Missed greens by distance"
            cols={['Yards to the pin', 'Missed greens', 'Short', 'Long', 'Left', 'Right']}
            rows={missRows.map(([label, k]) => {
              const m = miss[k]!;
              return { key: label, head: label, cells: [String(m.total), pct(m.short), pct(m.long), pct(m.left), pct(m.right)] };
            })}
          />
        ) : (
          <Empty code={NOTHING}>No missed greens with a direction are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Greens by round" wide>
        <ByRound points={x.series.gir} unit="%" digits={0} label="Greens in regulation by round" what="greens in regulation" avg={x.series.avg?.gir} />
      </Panel>
      <Panel title="Where approaches finish" wide note="Every approach shot, including lay-ups." how="Shots with no direction logged count as center.">
        <Shots error={x.sprayError} code="CH-5212" what="Where shots finish" onRetry={onRetry}>
          {x.spray && x.spray.approach.shots > 0 ? <SectorGrid g={x.spray.approach} unit="approaches" /> : <Empty code="CH-5315">No approach shots with a finish are logged in this window.</Empty>}
        </Shots>
      </Panel>
    </>
  );
}

export function ShortMore({ s }: { s: GolfStats }) {
  /** Inside a pushed detail (the Stats redesign's cards) the comparisons read as the page's rows; a closed "More detail" keeps its tables. */
  const asRows = useContext(MoreOpen);
  const lie = s.atgEffByDistanceLie ?? {};
  const eff: Array<[string, number | null, { fairway: number | null; rough: number | null; sand: number | null } | undefined]> = [
    ['0–10 yds', s.atgEfficiency0_10, lie['0_10']],
    ['10–20 yds', s.atgEfficiency10_20, lie['10_20']],
    ['20–50 yds', s.atgEfficiency20_30, lie['20_30']],
  ];
  const hasEff = s.atgEfficiencyAvg != null || eff.some(([, a, l]) => a != null || l?.fairway != null || l?.rough != null || l?.sand != null);
  const dir = (['short', 'long', 'left', 'right'] as const).map((k) => [k, s.scramblingByMissDirection?.[k]] as const).filter(([, v]) => v);
  const prox: Array<{ label: string; value: number | null }> = [
    { label: 'Overall', value: s.atgProximityAvg },
    { label: 'Fairway', value: s.atgProximityByLie?.fairway ?? null },
    { label: 'Rough', value: s.atgProximityByLie?.rough ?? null },
    { label: 'Sand', value: s.atgProximityByLie?.sand ?? null },
  ];
  const cap = (k: string) => k[0]!.toUpperCase() + k.slice(1);
  /**
   * In a detail, a lie's strokes against the same distance over every lie: fewer is the gain, more the loss, and within
   * 0.05 of it untoned. Colour only; the figure is the calculator's.
   */
  const lieCell = (v: number | null | undefined, all: number | null | undefined): Cell | string =>
    !asRows || v == null || all == null || Math.abs(v - all) < 0.05 ? num(v, 2) : { v: num(v, 2), tone: v < all ? 'gain' : 'loss' };
  const made = (m: number, n: number, p: number | null) => (asRows && p != null ? { value: pct(p), sub: `${m} of ${n}` } : { value: `${m} of ${n}`, sub: undefined });
  const sand = made(s.sandSavesMade, s.sandSaveAttempts, s.sandSavePercentage);
  const ud = made(s.scramblesMade, s.scrambleAttempts, s.scramblingPercentage);
  return (
    <>
      <Panel title="Short-game numbers" wide>
        <Tiles
          label="Short-game numbers"
          items={[
            { label: 'Strokes to hole out', value: num(s.atgEfficiencyAvg, 2), sub: 'From a chip or pitch' },
            { label: 'Finish after the chip', value: ft(s.atgProximityAvg), sub: 'Chips that reached the green' },
            { label: 'Sand saves', value: s.sandSaveAttempts ? sand.value : NO_DATA, sub: s.sandSaveAttempts ? sand.sub : undefined, empty: !s.sandSaveAttempts, code: NOTHING },
            { label: 'Up and downs', value: s.scrambleAttempts ? ud.value : NO_DATA, sub: s.scrambleAttempts ? ud.sub : undefined, empty: !s.scrambleAttempts, code: NOTHING },
          ]}
        />
      </Panel>
      <Panel
        title="Strokes to hole out from around the green"
        wide
        note="Strokes to hole out from a chip within 50 yards, by distance and lie."
        how={`Averages only.${asRows ? ' Green is fewer strokes than the All lies figure for that distance, amber more.' : ''}`}
      >
        {hasEff ? (
          <DataTable
            label="Strokes to hole out from around the green by distance and lie"
            cols={['Distance', 'All lies', 'Fairway', 'Rough', 'Sand']}
            keyCol={0}
            rows={[
              ...eff.map(([label, all, l]) => ({ key: label, head: label, cells: [num(all, 2), lieCell(l?.fairway, all), lieCell(l?.rough, all), lieCell(l?.sand, all)] })),
              {
                key: 'all',
                head: 'All distances',
                total: true,
                cells: [num(s.atgEfficiencyAvg, 2), lieCell(s.atgEffFairway, s.atgEfficiencyAvg), lieCell(s.atgEffRough, s.atgEfficiencyAvg), lieCell(s.atgEffSand, s.atgEfficiencyAvg)],
              },
            ]}
          />
        ) : (
          <Empty code={NOTHING}>No chips or pitches within 50 yards are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Up and down by where the green was missed" how="A miss that was short and left counts on both axes, so shares can add to more than 100%.">
        {dir.length && asRows ? (
          // Each miss against the player's own up-and-down rate over every chance: the tick, and green at or above it.
          <HBars
            wide
            tourKey={s.scramblingPercentage != null}
            tickKey={s.scramblingPercentage != null ? `All chances, ${pct(s.scramblingPercentage)}` : undefined}
            rows={dir.map(([k, v]) => ({
              label: cap(k),
              sub: v!.shareOfMisses == null ? null : `${pct(v!.shareOfMisses)} of misses`,
              value: v!.pct,
              tour: s.scramblingPercentage,
              valueSub: `${v!.made} of ${v!.attempts}`,
            }))}
          />
        ) : dir.length ? (
          <DataTable
            label="Up and down by the direction of the missed green"
            cols={['Missed', 'Up and down', 'Chances', 'Share of misses']}
            rows={dir.map(([k, v]) => ({ key: k, head: cap(k), cells: [pct(v!.pct), String(v!.attempts), pct(v!.shareOfMisses)] }))}
          />
        ) : (
          <Empty code={NOTHING}>No scrambles with a known miss direction are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Finish after the chip" note="Average distance left by chips and pitches that reached the green." how="A holed chip counts 0.">
        {prox.some((r) => r.value != null) && asRows ? (
          // Each lie against the overall finish: shorter is the gain.
          <HBars
            wide
            lowerIsBetter
            tourKey={s.atgProximityAvg != null}
            tickKey={`Overall, ${ft(s.atgProximityAvg)}`}
            scale={Math.max(1, ...prox.map((r) => r.value ?? 0))}
            format={(v) => ft(v)}
            rows={prox.map((r, i) => ({ ...r, tour: i ? s.atgProximityAvg : null }))}
          />
        ) : prox.some((r) => r.value != null) ? (
          <Compare unit=" ft" rows={prox} />
        ) : (
          <Empty code={NOTHING}>No chips finished on the green in this window.</Empty>
        )}
      </Panel>
    </>
  );
}

/** The nine bands' keys in the calculator's own fields, in order. */
const BANDS = [
  ['0–3 ft', '0_3', '0_3', 'puttEff0_5', 'puttProximity0_5'],
  ['3–5 ft', '3_5', '3_5', 'puttEff0_5', 'puttProximity0_5'],
  ['5–10 ft', '5_10', '5_10', 'puttEff5_10', 'puttProximity5_10'],
  ['10–15 ft', '10_15', '10_15', 'puttEff10_15', 'puttProximity10_15'],
  ['15–20 ft', '15_20', '15_20', 'puttEff15_20', 'puttProximity15_20'],
  ['20–25 ft', '20_25', '20_25', 'puttEff20_25', 'puttProximity20Plus'],
  ['25–30 ft', '25_30', '25_30', 'puttEff25_30', 'puttProximity20Plus'],
  ['30–35 ft', '30_35', '30_35', 'puttEff30_35', 'puttProximity20Plus'],
  ['35+ ft', '35_plus', '35Plus', 'puttEff35Plus', 'puttProximity20Plus'],
] as const;

const BREAKS = [
  ['left_to_right', 'Left to right'],
  ['straight', 'Straight'],
  ['right_to_left', 'Right to left'],
  ['multiple', 'Multiple'],
] as const;

/** The least putts a band or cell needs before it is graded or named a practice target (production's floors). */
const GRADE_MIN = 10;
const TARGET_MIN = 8;

export function PuttingMore({ s, x, sixBands }: { s: GolfStats; x: ChProfileExtra; sixBands: ChPuttBand[] | null }) {
  const rec = s as unknown as Record<string, number | null>;
  const nine = x.puttBandsNine;
  const hasPutts = s.totalPutts > 0;
  // First putts from each band are shares of one whole, so they are rounded together and add to 100 (it read 102%).
  const firstShares = roundShares(BANDS.map(([, key]) => s.firstPuttDistanceByBand?.[key] ?? 0));
  const rows = BANDS.map(([label, key, field, effKey, proxKey], i) => {
    const b = nine?.[i];
    // Shot-level counts when they loaded (every band has an exact count); the calculator's own rate otherwise (counts only for the first five).
    const rate = b ? (b.attempts ? (b.made / b.attempts) * 100 : null) : (rec[`puttMakePct${field}`] ?? null);
    const n = b ? b.attempts : i < 5 ? (rec[`puttMakeCount${field}`] ?? 0) : null;
    const graded = b && b.bench != null && b.attempts >= GRADE_MIN && rate != null;
    const share = s.firstPuttDistanceByBand?.[key];
    const leave = s.approachPuttAvgLeaveByBand?.[key];
    const make: Cell = { v: pct(rate), tone: graded ? tone(rate, b.bench) : undefined };
    return {
      key,
      head: label,
      cells: [make, n == null ? NO_DATA : String(n), share == null ? NO_DATA : `${firstShares[i]}%`, leave == null ? NO_DATA : ft(leave), num(rec[effKey], 2), ft(rec[proxKey])],
    };
  });
  const cell = (brk: (typeof BREAKS)[number][0], field: string) => {
    const bb = s.puttingByBreak[brk] as unknown as Record<string, number | null>;
    const p = bb[`makePct${field}`];
    const n = bb[`count${field}`] ?? 0;
    return { p, n: Number(n) };
  };
  // The make rate is the figure; the putts behind it sit under it. A rate from fewer putts than a practice target needs is greyed.
  const breakCell = (p: number | null | undefined, n: number): Cell | string =>
    n > 0 && p != null ? { v: `${Math.round(p)}%`, sub: plural(n, 'putt'), dim: n < TARGET_MIN } : NO_DATA;
  const breakRows = BANDS.map(([label, key, field]) => ({
    key,
    head: label,
    cells: BREAKS.map(([k]) => {
      const { p, n } = cell(k, field);
      return breakCell(p, n);
    }),
  }));
  const breakTotal = BREAKS.reduce((a, [k]) => a + s.puttingByBreak[k].totalPutts, 0);
  const missRows = BREAKS.map(([k, label]) => ({ k, label, b: s.puttingByBreak[k] })).filter(({ b }) => b.missShortPct != null || b.missLowPct != null || b.missHighPct != null);
  let target: { band: string; brk: string; p: number; n: number } | null = null;
  for (const [label, , field] of BANDS)
    for (const [k, brkLabel] of BREAKS) {
      const { p, n } = cell(k, field);
      if (p != null && n >= TARGET_MIN && (!target || p < target.p)) target = { band: label, brk: brkLabel, p, n };
    }
  const tour = (sixBands ?? []).filter((b) => b.bench != null);
  return (
    <>
      <Panel title="Putting numbers" wide>
        <Tiles
          label="Putting numbers"
          items={[
            { label: 'Putts per round', value: num(s.puttsPerRound), sub: 'Per 18 holes' },
            { label: 'Putts per hole', value: num(s.puttsPerHole, 2), sub: 'Every hole played' },
            { label: 'One-putts', value: String(s.onePuttsTotal), sub: 'Holes won with one putt' },
            { label: 'Average leave', value: ft(s.approachPuttAvgLeave), sub: 'After a putt; a holed putt is 0' },
          ]}
        />
      </Panel>
      <Panel
        title="Putting by distance"
        wide
        note="Make rate by distance, from putts logged with a distance."
        how="The first two bands share one figure for strokes to hole out and for the finish after a miss, and the four bands past 20 feet share one figure for the finish."
      >
        {hasPutts ? (
          <DataTable label="Putting by distance" cols={['Distance', 'Make', 'Putts', 'First putts from here', 'Average leave', 'Strokes to hole out', 'Finish after a miss']} rows={rows} />
        ) : (
          <Empty code={NOTHING}>No putts are logged in this window.</Empty>
        )}
      </Panel>
      <Panel
        title="Make rate by break and distance"
        wide
        note="Each make rate has the putts behind it underneath."
        how={`A rate from fewer than ${TARGET_MIN} putts is greyed. Putts with no break logged are left out.`}
      >
        {breakTotal > 0 ? (
          <DataTable
            label="Make rate by break and distance"
            cols={['Distance', ...BREAKS.map(([, l]) => l)]}
            rows={[
              ...breakRows,
              {
                key: 'all',
                head: 'All distances',
                total: true,
                cells: BREAKS.map(([k]) => {
                  const b = s.puttingByBreak[k];
                  return breakCell(b.overallMakePct, b.totalPutts);
                }),
              },
            ]}
          />
        ) : (
          <Empty code={NOTHING}>No putts with a break are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Short, low and high misses by break" note="Share of the missed putts on each break." how="Low is a miss that didn’t break enough; high broke too much.">
        {missRows.length ? (
          <DataTable label="Putt misses by break" cols={['Break', 'Short', 'Low', 'High']} rows={missRows.map(({ k, label, b }) => ({ key: k, head: label, cells: [pct(b.missShortPct), pct(b.missLowPct), pct(b.missHighPct)] }))} />
        ) : (
          <Empty code={NOTHING}>No missed putts with a break are logged in this window.</Empty>
        )}
      </Panel>
      <Panel title="Practice target">
        {target ? (
          <p className="ch-gx-target">
            <b className="ch-num">{target.band}</b> putts breaking <b>{target.brk.toLowerCase()}</b> are converting at <b className="ch-num">{Math.round(target.p)}%</b> ({target.n} putts), the weakest target with enough putts to read.
          </p>
        ) : (
          <Empty code={NOTHING}>No distance and break has {TARGET_MIN} putts yet, so there is no reliable practice target.</Empty>
        )}
      </Panel>
      <Panel title="Against the Tour" wide note="Each band against the Tour average for its distance." how="A band is graded once it has 10 putts. Putts inside 3 feet have no published Tour average; the last three bands are graded against the 25+ foot average.">
        {tour.length ? (
          <DataTable
            label="Make rate by distance against the Tour"
            cols={['Distance', 'You', 'Tour', 'Putts', 'Against the Tour']}
            rows={tour.map((b) => {
              const you = b.attempts ? (b.made / b.attempts) * 100 : null;
              const verdict = !b.attempts ? 'No putts yet' : b.attempts < GRADE_MIN ? `Under ${GRADE_MIN} putts` : you! >= b.bench! ? 'At or above the Tour' : 'Below the Tour';
              const t: Tone = b.attempts >= GRADE_MIN ? tone(you, b.bench) : undefined;
              return { key: b.label, head: b.label, cells: [{ v: pct(you), tone: t }, pct(b.bench), String(b.attempts), { v: verdict, tone: t }] };
            })}
          />
        ) : (
          <Empty code={NOTHING}>No Tour averages or no putts with a distance to set against them in this window.</Empty>
        )}
      </Panel>
      <Panel title="Putts by round" wide>
        <ByRound points={x.series.putts} unit="" digits={0} label="Putts by round" what="putts" lowerIsBetter avg={x.series.avg?.putts} />
      </Panel>
    </>
  );
}
