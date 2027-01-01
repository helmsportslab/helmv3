import type { ChRosterPlayer } from '../../data/roster';
import { formatSigned, partsThatAddUp } from '../../lib/format';
import { byLastName } from '../../lib/name-order';
import { SG_LEG_LABEL, sgExtremeWords } from '../../lib/sg';
import { rebuiltHref } from '../../shell/nav';
import type { GolfGlyphName } from '../../ui/golf-glyphs';
import { ROSTER_EARLY_FLOOR } from './format';

export type RosterPart = keyof ChRosterPlayer['sgLegs'];

/** The four parts in playing order, each with its glyph and the Game detail section that explains it (`#gm-<section>`). */
export const ROSTER_PARTS: ReadonlyArray<{ key: RosterPart; label: string; glyph: GolfGlyphName; section: string }> = [
  { key: 'tee', label: SG_LEG_LABEL.tee, glyph: 'tee', section: 'tee' },
  { key: 'approach', label: SG_LEG_LABEL.approach, glyph: 'target', section: 'approach' },
  { key: 'around', label: SG_LEG_LABEL.around, glyph: 'chip', section: 'short' },
  { key: 'putting', label: SG_LEG_LABEL.putting, glyph: 'putt', section: 'putting' },
];

/** A part of a player's game on their statistics, over the last ten rounds the figure reads. */
export const partHref = (playerId: string, section: string): string | null => {
  const base = rebuiltHref(`/golf/dashboard/stats?player=${playerId}&window=last10&from=roster&tab=game`, 'coach');
  return base ? `${base}#gm-${section}` : null;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type PartRow = (typeof ROSTER_PARTS)[number] & {
  value: number | null;
  /** "Gains most", "Least behind" or "Loses most": only the two ends are named, and only when they print differently. */
  word: string | null;
  best: boolean;
};

/** A player's four parts as printed, so they add up to the total beside them, with the two ends named. Null with no figure at all. */
export function partRows(p: Pick<ChRosterPlayer, 'sgLegs' | 'sgPerRound'>): PartRow[] | null {
  const legs = partsThatAddUp(p.sgPerRound, p.sgLegs);
  const known = ROSTER_PARTS.flatMap((x) => (legs[x.key] == null ? [] : [{ key: x.key, value: Math.round(legs[x.key]! * 10) / 10 }]));
  if (known.length === 0) return null;
  const hi = Math.max(...known.map((k) => k.value));
  const lo = Math.min(...known.map((k) => k.value));
  // One of a kind only: two parts level at the top are not "the" best.
  const only = (v: number) => hi !== lo && known.filter((k) => k.value === v).length === 1;
  const wordFor = (v: number) => {
    if (only(hi) && v === hi) return cap(sgExtremeWords('gains', v, false).words.replace(/^is /, ''));
    if (only(lo) && v === lo) return cap(sgExtremeWords('loses', v, false).words.replace(/^is /, ''));
    return null;
  };
  return ROSTER_PARTS.map((x) => {
    const v = known.find((k) => k.key === x.key)?.value ?? null;
    return { ...x, value: v, word: v == null ? null : wordFor(v), best: v != null && v === hi && only(hi) };
  });
}

export type TeamPart = (typeof ROSTER_PARTS)[number] & {
  /** Everyone level with the best as printed, by last name. */
  leaders: ChRosterPlayer[];
  value: number;
  /** Every active player's figure, lowest first: the dots on the rail. */
  all: number[];
};

/**
 * Who leads each part of the game among the active players with a figure and the roster's three counting rounds. A part with fewer
 * than two such players compares nobody, so it is left out. Null when the figures did not load.
 */
export function teamParts(players: readonly ChRosterPlayer[], statsError = false): TeamPart[] | null {
  if (statsError) return null;
  const pool = players.filter((p) => p.status === 'active' && p.rounds >= ROSTER_EARLY_FLOOR);
  // As each player's own panel prints them, so a leader's figure here is the one on their page.
  const printed = new Map(pool.map((p) => [p.id, partsThatAddUp(p.sgPerRound, p.sgLegs)]));
  return ROSTER_PARTS.flatMap((x) => {
    const at = (p: ChRosterPlayer) => printed.get(p.id)?.[x.key] ?? null;
    const known = pool.filter((p) => at(p) != null);
    if (known.length < 2) return [];
    const all = known.map((p) => at(p)!).sort((a, b) => a - b);
    const value = all[all.length - 1]!;
    const leaders = known.filter((p) => formatSigned(at(p)) === formatSigned(value)).sort(byLastName);
    return [{ ...x, leaders, value, all }];
  });
}
