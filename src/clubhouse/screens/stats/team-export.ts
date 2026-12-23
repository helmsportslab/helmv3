import { chCsvName, csvRound, type ChCsvFile, type ChCsvValue } from '../../lib/csv';
import type { ChTeamStats } from '../../data/stats-team';
import { isFiltered, rangeOf, type ChFilter } from '../../data/stats-filter';
import { SIGNAL_Z } from '../../lib/stats-signal';
import { LEGS_LIST } from './legs';

/**
 * Team Stats' export (CTL-P004-019; stats audit 2026-12-02, S9): the team's row, then one row a player, through the shared spreadsheet-safe CSV
 * (lib/csv.ts). Each row says what its figures are, so a file read later stands on its own:
 *   From, To            the first and last round dates of the window the page was on
 *   Rounds              every round in the window (the scoring average reads these)
 *   Rounds with SG      the rounds the strokes gained columns average (a round posted as a total only, or one whose strokes gained the
 *                       estimate rule left out, has none)
 *   SG change           newer rounds less older, strokes gained a round; Change against says which rounds, since the team's is against
 *                       the window before and a player's is the newer half of the window against its older half
 *   Normal swing        two standard errors of that change: one smaller than this is not a change to act on
 *   Baseline            what zero is
 *   Estimated SG        whether strokes gained estimated from the scorecard is counted ("Counted") or left out ("Left out")
 * Figures are bare numbers (two decimals for strokes gained, one for the scoring average), so a spreadsheet sums and sorts them.
 */
export interface TeamCsvRow {
  rounds: number;
  avg: number | null;
  sgRounds: number;
  legs: ReadonlyArray<number | null>;
  total: number | null;
  change: number | null;
  changeSe: number | null;
  /** What the change is against, as the page says it. */
  against: string | null;
}

/** The team's row from the page's own figures: its change is the headline's, or the weeks' halves when no window came before. */
export function teamCsvRow(data: Pick<ChTeamStats, 'figures' | 'roundCount' | 'sgRounds' | 'legTotals' | 'team'>): TeamCsvRow | undefined {
  // The page's head builds this, outside every section's own boundary: figures that are not a list leave the row out, never crash the page.
  if (!Array.isArray(data.figures)) return undefined;
  const sg = data.figures.find((f) => f.key === 'sg');
  const halves = sg?.delta == null ? data.team.sgHalves : null;
  return {
    rounds: data.roundCount,
    avg: data.figures.find((f) => f.key === 'score')?.value ?? null,
    sgRounds: data.sgRounds,
    legs: data.legTotals,
    total: data.team.sgMean,
    change: sg?.delta ?? halves?.delta ?? null,
    changeSe: (sg?.delta != null ? sg.se : halves?.se) ?? null,
    against: sg?.delta != null ? sg.context.replace(/^vs /i, '').replace(/^./, (c) => c.toUpperCase()) : halves ? 'Older weeks' : null,
  };
}

export function teamStatsCsv(
  grid: ChTeamStats['grid'],
  opts: { teamName: string; filter: ChFilter; meta?: ChTeamStats['exportMeta']; team?: TeamCsvRow },
): ChCsvFile {
  const head = ['Player', 'From', 'To', 'Rounds', 'Scoring avg', 'Rounds with SG', ...LEGS_LIST.map((l) => `SG ${l}`), 'SG total', 'SG change', 'Normal swing', 'Change against', 'Baseline', 'Estimated SG'];
  const meta = opts.meta;
  const estimated = meta ? (meta.estimated === 'include' ? 'Counted' : 'Left out') : null;
  const swing = (se: number | null | undefined) => (se == null ? null : csvRound(SIGNAL_Z * se, 2));
  const line = (g: Omit<TeamCsvRow, 'sgRounds'> & { name: string; sgRounds: number | null }): ChCsvValue[] => [
    g.name,
    meta?.from ?? null,
    meta?.to ?? null,
    g.rounds,
    csvRound(g.avg, 1),
    g.sgRounds,
    ...g.legs.map((v) => csvRound(v, 2)),
    csvRound(g.total, 2),
    csvRound(g.change, 2),
    swing(g.changeSe),
    g.change == null ? null : g.against,
    meta?.baseline ?? null,
    estimated,
  ];
  const rows = [
    ...(opts.team ? [line({ ...opts.team, name: 'Team' })] : []),
    ...grid.map((g) => line({ ...g, sgRounds: g.sgRounds ?? null, changeSe: g.changeSe ?? null, against: 'Their older rounds' })),
  ];
  return { name: chCsvName(opts.teamName, 'stats', rangeOf(opts.filter), isFiltered(opts.filter) ? 'filtered' : null), head, rows };
}
