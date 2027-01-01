import type { ChTeamLegs } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import type { ChLeg } from '../../data/stats-team';
import type { GolfGlyphName } from '../../ui/golf-glyphs';
import { formatFixed } from '../../lib/format';

/**
 * The team's game (coach) and Your game (player): the four parts of the game against the Tour. One scale for all four, strokes
 * gained a round, so a part's bar can be set beside another's; the plain stat and the Tour's own mark are said in words beside it.
 * Pure: every figure is the loader's, and a part that is missing says so and is never a zero.
 */
export interface GamePerson {
  id: string;
  name: string;
  /** How many more share the place. */
  more: number;
  value: number;
}

export interface GameRow {
  key: string;
  leg: ChLeg;
  label: string;
  glyph: GolfGlyphName;
  /** "Fairways 61%", or what the figure still needs. */
  stat: string;
  /** "Tour 66%"; null with no mark for it. */
  tour: string | null;
  /** Strokes gained a round; null while there are too few hole-by-hole rounds. */
  sg: number | null;
  gains: GamePerson | null;
  loses: GamePerson | null;
}

const GLYPH: Record<string, GolfGlyphName> = { tee: 'tee', approach: 'target', around: 'chip', short: 'chip', putting: 'putt' };
const LEG: Record<string, ChLeg> = { tee: 'Off the tee', approach: 'Approach', around: 'Around green', short: 'Around green', putting: 'Putting' };

const figure = (v: number, digits: number, unit: string) => `${formatFixed(v, digits)}${unit}`;
const person = (p: { ids: string[]; names: string[]; value: number } | null): GamePerson | null =>
  p && p.ids[0] && p.names[0] ? { id: p.ids[0], name: p.names[0], more: p.ids.length - 1, value: p.value } : null;

export function teamGame(legs: ChTeamLegs | null | undefined): GameRow[] {
  return (legs?.rows ?? []).map((r) => ({
    key: r.key,
    leg: r.label,
    label: r.label,
    glyph: GLYPH[r.key] ?? 'flag',
    stat: r.stat.value == null ? (r.stat.needs ? `${r.stat.label}: ${r.stat.needs.toLowerCase()}` : `${r.stat.label} not available`) : `${r.stat.label} ${figure(r.stat.value, r.stat.digits, r.stat.unit)}`,
    tour: r.stat.tour == null || r.stat.value == null ? null : `Tour ${figure(r.stat.tour, r.stat.digits, r.stat.unit)}`,
    sg: r.sg,
    gains: person(r.gains),
    loses: person(r.loses),
  }));
}

const PLAYER_STAT: Record<string, string> = { tee: 'Fairways', approach: 'Greens', short: 'Scrambling', putting: 'Putts' };

export function playerGame(legs: ChPlayerHome['legs'] | undefined): GameRow[] {
  return (legs?.rows ?? []).map((r) => {
    const name = PLAYER_STAT[r.key] ?? r.stat;
    return {
      key: r.key,
      leg: LEG[r.key] ?? 'Approach',
      label: r.label,
      glyph: GLYPH[r.key] ?? 'flag',
      stat: r.value == null ? (r.needs ? `${name}: ${r.needs.toLowerCase()}` : `${name} not available`) : `${name} ${figure(r.value, r.digits, r.unit)}`,
      tour: r.bench == null || r.value == null ? null : `Tour ${figure(r.bench, r.digits, r.unit)}`,
      sg: r.sg,
      gains: null,
      loses: null,
    };
  });
}

/** Nothing to draw in any part: no stat and no strokes gained. */
export const gameIsEmpty = (legs: { rows: ReadonlyArray<{ sg: number | null }> } | null | undefined, hasStat: (i: number) => boolean): boolean => !legs || legs.rows.every((r, i) => r.sg == null && !hasStat(i));

/** The bars' shared reach, in strokes: the longest bar rounded up to the next half, one stroke at least, so small gaps never fill the track. */
export function sgReach(rows: readonly GameRow[]): number {
  const most = Math.max(0, ...rows.map((r) => Math.abs(r.sg ?? 0)));
  return Math.max(1, Math.ceil(most * 2) / 2);
}

/**
 * The card's one sentence: where the strokes go. The part that costs most when one does, else the part that gains most; figures as
 * printed (0.0 is neither). Null with no strokes gained.
 */
export function gameLine(rows: readonly GameRow[], who: 'coach' | 'player'): string | null {
  const known = rows.filter((r): r is GameRow & { sg: number } => r.sg != null);
  if (!known.length) return null;
  const at = (v: number) => Math.abs(Number(v.toFixed(1)));
  const worst = known.reduce((a, b) => (b.sg < a.sg ? b : a));
  const best = known.reduce((a, b) => (b.sg > a.sg ? b : a));
  const whom = who === 'coach' ? 'the team' : 'you';
  if (at(worst.sg) > 0 && worst.sg < 0) return `${worst.label} costs ${whom} most, ${at(worst.sg).toFixed(1)} strokes a round.`;
  if (at(best.sg) > 0) return `${best.label} gains ${whom} most, ${at(best.sg).toFixed(1)} strokes a round.`;
  return 'Every part is level with the Tour.';
}
