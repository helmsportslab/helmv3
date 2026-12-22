import { DISTANCE_BANDS, DISTANCE_LIES, type DistanceLie } from './distance-report';
import type { DistanceStats } from './screen-loaders';

/**
 * The holes behind one cell of the strokes-to-hole-out table ("Which shots were they?", Ask accuracy plan section 8,
 * "Ask this number"): each hole the calculator counted into that cell, with its round, its course and the strokes the
 * average was made from, worst first. The values are the calculator's own (`approachCellHoles`, pushed beside the values
 * `approachCells` counts), so they add up to the cell exactly; `reconciles` says so, and a read that does not is not shown
 * as the cell's contents. Pure: no database, no model.
 */

/** The longest list sent to the model; the rest are counted, not listed. */
export const CELL_HOLES_CAP = 40;

export interface CellHole {
  round_id: string;
  date: string;
  course: string | null;
  hole: number;
  strokes: number;
  /** On a team read: whose hole it was. */
  player?: string;
}

export interface CellHoles {
  band: string;
  from_yards: number;
  to_yards: number;
  lie: DistanceLie;
  n: number;
  mean: number | null;
  holes: CellHole[];
  /** Holes in the cell beyond the cap, not listed. */
  more: number;
  /** The listed and unlisted holes together are the cell's own count and sum. False: do not present the list as the cell. */
  reconciles: boolean;
}

export type CellRequest = { from_yards: number; to_yards: number; lie: DistanceLie };

/** `whose`: on a team read, the player a round belongs to. */
export function cellHolesOf(stats: DistanceStats, req: CellRequest, whose?: (roundId: string) => string | undefined): CellHoles | { error: string } {
  const band = DISTANCE_BANDS.find((b) => b.from_yards === req.from_yards && b.to_yards === req.to_yards);
  if (!band) return { error: `There is no ${req.from_yards} to ${req.to_yards} yard row; the rows are ${DISTANCE_BANDS.map((b) => `${b.from_yards} to ${b.to_yards}`).join(', ')}.` };
  if (!DISTANCE_LIES.includes(req.lie)) return { error: `There is no ${req.lie} column.` };
  const cell = stats.approachCells?.[band.key]?.[req.lie];
  const held = stats.approachCellHoles?.[band.key]?.[req.lie];
  if (!cell || cell.n === 0) return { band: band.label, from_yards: band.from_yards, to_yards: band.to_yards, lie: req.lie, n: 0, mean: null, holes: [], more: 0, reconciles: true };
  if (!held) return { band: band.label, from_yards: band.from_yards, to_yards: band.to_yards, lie: req.lie, n: cell.n, mean: Math.round((cell.sum / cell.n) * 100) / 100, holes: [], more: cell.n, reconciles: false };
  const rounds = stats.approachCellRounds ?? {};
  const all = [...held].sort((a, b) => b.s - a.s || (rounds[a.r]?.date ?? '').localeCompare(rounds[b.r]?.date ?? '') || a.h - b.h);
  const total = held.reduce((s, h) => s + h.s, 0);
  return {
    band: band.label,
    from_yards: band.from_yards,
    to_yards: band.to_yards,
    lie: req.lie,
    n: cell.n,
    mean: Math.round((cell.sum / cell.n) * 100) / 100,
    holes: all.slice(0, CELL_HOLES_CAP).map((h) => ({ round_id: h.r, date: rounds[h.r]?.date ?? '', course: rounds[h.r]?.course ?? null, hole: h.h, strokes: h.s, ...(whose?.(h.r) ? { player: whose(h.r) } : {}) })),
    more: Math.max(0, all.length - CELL_HOLES_CAP),
    reconciles: held.length === cell.n && Math.abs(total - cell.sum) < 1e-9,
  };
}

export function cellHolesLines(c: CellHoles): string[] {
  const where = `${c.band} yards from the ${c.lie}`;
  if (c.n === 0) return [`No holes are counted in ${where}.`];
  if (!c.reconciles) return [`${where}: ${c.n} shots, average ${c.mean}. The holes behind this cell were not part of this read, so none are listed.`];
  return [
    `The ${c.n} holes behind ${where} (average ${c.mean} strokes to hole out), most strokes first:`,
    ...c.holes.map((h) => `  ${h.date}${h.player ? `, ${h.player}` : ''}${h.course ? `, ${h.course}` : ''}, hole ${h.hole}: ${h.strokes} strokes [round ${h.round_id}]`),
    ...(c.more ? [`  and ${c.more} more, none worse than the last one listed.`] : []),
    'Each is the strokes from the approach to the hole, penalties included; it does not say why the hole went the way it did.',
  ];
}
