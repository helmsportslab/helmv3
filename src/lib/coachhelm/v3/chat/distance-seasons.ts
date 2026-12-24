import { MIN_SHOTS_PER_CELL, ONE_SHOT_SHARE, rangeOf, round2, statOf, withinPlayers, type Cell, type WithinPlayers } from './distance-influence';
import { DISTANCE_BANDS, DISTANCE_LIES, SHORT_BANDS, distanceReportOf, type DistanceLie } from './distance-report';
import { readFigure, type Measurement } from './provenance';
import type { DistanceStats } from './screen-loaders';

/**
 * This season's strokes-to-hole-out table against last season's, cell by cell. Both averages are the ones the Stats page shows for each
 * season (`distanceReportOf`); what is added is the change, and how much it can bear, by the rules `distance-influence.ts` holds a lie to:
 * too few shots on either side is "thin", a change whose range includes zero, or that one shot or a different set of players explains,
 * is "tentative", and only one that passes every check is "steady". Pure: no database, no model.
 */

export type ChangeVerdict = 'steady' | 'tentative' | 'thin';
export interface SeasonChange {
  area: 'approach' | 'around_green' | 'green_hit';
  band: string;
  from_yards: number;
  to_yards: number;
  /** Null for feet left on green hits, which the page does not split by lie. */
  lie: DistanceLie | null;
  unit: 'strokes' | 'feet';
  this_season: number;
  last_season: number;
  n_this: number;
  n_last: number;
  /** This season minus last. Lower is better in every cell, so a minus is an improvement. */
  change: number;
  range95: { low: number; high: number } | null;
  /** On a team read: the same change inside each player with shots in both seasons. */
  same_players?: WithinPlayers | null;
  verdict: ChangeVerdict;
  reasons: string[];
}
export interface SeasonChanges {
  cells: SeasonChange[];
  /** Cells with a shot in only one of the two seasons: nothing to set them against. */
  one_season_only: number;
}

/** One player's two seasons, for the check inside each player. */
export type PlayerSeasons = { now: DistanceStats | null; last: DistanceStats | null };

export function seasonChangesOf(now: DistanceStats, last: DistanceStats, players?: readonly PlayerSeasons[]): SeasonChanges {
  const cells: SeasonChange[] = [];
  let oneOnly = 0;
  const a = distanceReportOf(now);
  const b = distanceReportOf(last);
  const read = (where: Pick<SeasonChange, 'area' | 'band' | 'from_yards' | 'to_yards' | 'lie' | 'unit'>, shown: { now: number | null; last: number | null }, cellOf: (s: DistanceStats) => Cell | undefined) => {
    const x = statOf(cellOf(now));
    const y = statOf(cellOf(last));
    if (!x || !y || shown.now === null || shown.last === null) {
      if (x || y) oneOnly += 1;
      return;
    }
    const change = round2(shown.now - shown.last);
    const range95 = rangeOf(x, y);
    const within = players ? withinPlayers(players.map((p) => [p.now ? cellOf(p.now) : undefined, p.last ? cellOf(p.last) : undefined] as const)) : null;
    const reasons: string[] = [];
    let verdict: ChangeVerdict = 'steady';
    if (x.n < MIN_SHOTS_PER_CELL || y.n < MIN_SHOTS_PER_CELL) verdict = 'thin';
    else {
      if (!range95) reasons.push('the page keeps no spread for this cell, so chance is not ruled out');
      else if (range95.low <= 0 && range95.high >= 0) reasons.push('the range includes zero');
      // The season that reads worse, without its single worst shot.
      const [worse, other] = change >= 0 ? [cellOf(now), y] : [cellOf(last), x];
      if (change !== 0 && worse?.max !== undefined && worse.n >= 2) {
        const left = (worse.sum - worse.max) / (worse.n - 1) - other.mean;
        if (left <= 0) reasons.push('without one shot the change is gone');
        else if (left < Math.abs(change) * (1 - ONE_SHOT_SHARE)) reasons.push('one shot is more than half of the change');
      }
      if (within && change !== 0) {
        const share = within.diff / change;
        if (share <= 0) reasons.push('inside each player the change is gone');
        else if (share < 1 - ONE_SHOT_SHARE) reasons.push('most of the change is which players hit the shots');
      } else if (players && !within) reasons.push('no player has shots here in both seasons');
      if (reasons.length) verdict = 'tentative';
    }
    cells.push({ ...where, this_season: shown.now, last_season: shown.last, n_this: x.n, n_last: y.n, change, range95, ...(players ? { same_players: within } : {}), verdict, reasons });
  };
  DISTANCE_BANDS.forEach((band, i) => {
    const at = { band: band.label, from_yards: band.from_yards, to_yards: band.to_yards };
    for (const lie of DISTANCE_LIES) read({ area: 'approach', ...at, lie, unit: 'strokes' }, { now: a.rows[i]!.strokes[lie].value, last: b.rows[i]!.strokes[lie].value }, (s) => s.approachCells?.[band.key]?.[lie]);
    read({ area: 'green_hit', ...at, lie: null, unit: 'feet' }, { now: a.rows[i]!.proximity_green_hit.value, last: b.rows[i]!.proximity_green_hit.value }, (s) => s.approachCells?.[band.key]?.greenHit);
  });
  SHORT_BANDS.forEach((band, i) => {
    for (const lie of DISTANCE_LIES) read({ area: 'around_green', band: band.label, from_yards: band.from_yards, to_yards: band.to_yards, lie, unit: 'strokes' }, { now: a.short_game[i]!.strokes[lie].value, last: b.short_game[i]!.strokes[lie].value }, (s) => s.atgCells?.[band.key]?.[lie]);
  });
  return { cells, one_season_only: oneOnly };
}

const signed = (v: number): string => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(2);
const whereOf = (c: SeasonChange): string => (c.area === 'green_hit' ? `${c.band} yd, feet left on green hits` : c.area === 'around_green' ? `${c.band} yd around the green, ${c.lie}` : `${c.band} yd ${c.lie}`);

/** One line a cell that can be read, with both seasons, both counts and the verdict; thin cells are counted, not listed. */
export function seasonChangeLines(s: SeasonChanges): string[] {
  const shown = s.cells.filter((c) => c.verdict !== 'thin');
  const thin = s.cells.length - shown.length;
  return [
    shown.length ? 'This season against last season (a minus is better: fewer strokes, or fewer feet left):' : 'This season against last season: no cell has enough shots in both seasons to compare.',
    ...shown.map((c) => `  ${whereOf(c)}: ${c.this_season.toFixed(2)} this season (${c.n_this} shots), ${c.last_season.toFixed(2)} last season (${c.n_last}), change ${signed(c.change)}${c.range95 ? `, range ${signed(c.range95.low)} to ${signed(c.range95.high)}` : ''}${c.same_players ? `, inside the ${c.same_players.players} ${c.same_players.players === 1 ? 'player' : 'players'} with both ${signed(c.same_players.diff)}` : ''}: ${c.verdict}${c.reasons.length ? ` (${c.reasons.join('; ')})` : ''}`),
    ...(thin ? [`  ${thin} more ${thin === 1 ? 'cell has' : 'cells have'} fewer than ${MIN_SHOTS_PER_CELL} shots in one of the seasons, too few to compare.`] : []),
    ...(s.one_season_only ? [`  ${s.one_season_only} ${s.one_season_only === 1 ? 'cell has' : 'cells have'} shots in only one of the seasons.`] : []),
  ];
}

type Scope = { entity: Measurement['entity']; window_start: string | null; window_end: string | null };
/** The changes as measurements, thin ones left out, so a change in an answer can be checked against its cell. */
export function seasonChangeMeasurements(s: SeasonChanges, scope: Scope): Measurement[] {
  return s.cells
    .filter((c) => c.verdict !== 'thin')
    .map((c) => {
      const at = `${c.area === 'around_green' ? 'short_' : ''}${c.from_yards}_${c.to_yards}`;
      return readFigure({
        metric_id: c.area === 'green_hit' ? `proximity_green_hit_${at}_season_change` : `strokes_to_finish_${at}_${c.lie}_season_change`,
        metric_label: `${c.area === 'green_hit' ? 'Feet left on green hits' : 'Strokes to finish'} from ${c.band} yards${c.area === 'around_green' ? ' around the green' : ''}${c.lie ? `, ${c.lie}` : ''}, this season against last (${c.verdict})`,
        unit: c.unit, value: c.change, ...scope, sample_size: Math.min(c.n_this, c.n_last), sample_unit: 'attempts',
        direction: 'lower_better', source: 'shots', method: 'stats_calculator_season_change',
      });
    });
}
