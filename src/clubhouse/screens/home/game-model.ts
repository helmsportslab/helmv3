import type { ChTeamLegs } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import type { ChLeg } from '../../data/stats-team';
import type { GolfGlyphName } from '../../ui/golf-glyphs';
import { formatFixed } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { sgExtremeWords } from '../../lib/sg';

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
  /** "Gains most", "Least behind", "Breaks even": what the figure makes them (lib/sg.ts), never "gains" over a loss. */
  words: string;
  /** Whether the signed figure is said after the words: not for one that prints as zero. */
  figure: boolean;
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
const LEG: Record<string, ChLeg> = { tee: 'Off the tee', approach: 'Approach', around: TERMS.sgArg.short, short: TERMS.sgArg.short, putting: 'Putting' };

const figure = (v: number, digits: number, unit: string) => `${formatFixed(v, digits)}${unit}`;
const person = (kind: 'gains' | 'loses', p: { ids: string[]; names: string[]; value: number } | null): GamePerson | null => {
  if (!p || !p.ids[0] || !p.names[0]) return null;
  const said = sgExtremeWords(kind, p.value, false);
  const words = said.words.replace(/^(?:is|are) /, '');
  return { id: p.ids[0], name: p.names[0], more: p.ids.length - 1, value: p.value, words: words.charAt(0).toUpperCase() + words.slice(1), figure: said.figure };
};
/** A stat with no value: it didn't load, it needs more rounds, or there is none. */
const noStat = (name: string, needs: string | undefined, failed: boolean) => (failed ? `${name} didn’t load` : needs ? `${name}: ${needs.toLowerCase()}` : `${name} not available`);

export function teamGame(legs: ChTeamLegs | null | undefined): GameRow[] {
  return (legs?.rows ?? []).map((r) => ({
    key: r.key,
    leg: r.label,
    label: r.label,
    glyph: GLYPH[r.key] ?? 'flag',
    stat: r.stat.value == null ? noStat(r.stat.label, r.stat.needs, !!legs?.cacheError) : `${r.stat.label} ${figure(r.stat.value, r.stat.digits, r.stat.unit)}`,
    tour: r.stat.tour == null || r.stat.value == null ? null : `Tour ${figure(r.stat.tour, r.stat.digits, r.stat.unit)}`,
    sg: r.sg,
    gains: person('gains', r.gains),
    loses: person('loses', r.loses),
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
      stat: r.value == null ? noStat(name, r.needs, !!legs?.cacheError) : `${name} ${figure(r.value, r.digits, r.unit)}`,
      tour: r.bench == null || r.value == null ? null : `Tour ${figure(r.bench, r.digits, r.unit)}`,
      sg: r.sg,
      gains: null,
      loses: null,
    };
  });
}

/** Nothing to draw in any part: no stat and no strokes gained. */
const noGame = (rows: ReadonlyArray<{ sg: number | null; value?: number | null; stat: string | { value: number | null } }>) => rows.every((r) => r.sg == null && (typeof r.stat === 'string' ? r.value : r.stat.value) == null);
type Legs = ChTeamLegs | ChPlayerHome['legs'] | undefined;
export const gameIsEmpty = (legs: Legs): boolean => !legs || noGame(legs.rows);

/** Nothing to draw because the rounds' figures didn't load: a failed card, never the empty one. */
export const gameDidntLoad = (legs: Legs): boolean => !!legs?.cacheError && noGame(legs.rows);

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
  // As printed, so 0.04 is 0.0 and neither.
  const at = (v: number) => formatFixed(Math.abs(v));
  const worst = known.reduce((a, b) => (b.sg < a.sg ? b : a));
  const best = known.reduce((a, b) => (b.sg > a.sg ? b : a));
  const whom = who === 'coach' ? 'the team' : 'you';
  if (at(worst.sg) !== '0.0' && worst.sg < 0) return `${worst.label} costs ${whom} most, ${at(worst.sg)} strokes a round.`;
  if (at(best.sg) !== '0.0') return `${best.label} gains ${whom} most, ${at(best.sg)} strokes a round.`;
  return known.length === rows.length ? 'Every part is level with the Tour.' : 'Level with the Tour in the parts measured so far.';
}
