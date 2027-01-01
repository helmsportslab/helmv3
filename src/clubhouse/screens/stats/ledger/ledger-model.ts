/**
 * The Strokes ledger's view model (docs/clubhouse/team-stats-ledger SPEC 3 and 4): pure, so the copy and the rules are tested
 * without a render. Every figure is the page's own (`ChTeamStats`); nothing here invents one. Strokes gained is against the
 * team's Tour (the women's Tour baseline for a women's team), never D1 or college.
 */
import type { ChFigure, ChTeamStats } from '../../../data/stats-team';
import { LEGS_LIST as LEGS } from '../legs';
import { sgBaseline, type ChSgTour } from '../../../lib/sg';
import { changeTone, formatFixed, formatSigned, formatToPar, printedDelta } from '../../../lib/format';
import { plural } from '../../../lib/plural';
import { MIN_SG_ROUNDS } from '../../../lib/stat-definitions';
import { deltaTone, SIGNAL_Z, WEEK_MIN_ROUNDS } from '../../../lib/stats-signal';
import { LEDGER_PILLARS, type LedgerPillar } from './ledger-pillars';

export type LedgerTone = 'gain' | 'loss' | 'flat';

/** The baseline chip, in the shared helper's words: a tour the page could not read claims neither (CH-4210). */
export function tourChip(tour: ChSgTour): string {
  return sgBaseline(tour).vs;
}

/** The Tour line's label on the chart and the ledger ("Tour pro"); a tour the page could not read is "Baseline". */
export function tourLine(tour: ChSgTour): string {
  return tour ? 'Tour pro' : 'Baseline';
}

/** Strokes gained's ink: gain above zero, loss below, flat at zero or with no value. */
export function sgTone(v: number | null | undefined): LedgerTone {
  const t = changeTone(v, false, 1);
  return t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : 'flat';
}

export const figureOf = (data: Pick<ChTeamStats, 'figures'>, key: ChFigure['key']): ChFigure | null => data.figures.find((f) => f.key === key) ?? null;

/**
 * A change chip from a figure's tested change (the page's own rule, Q4): the arrow and colour only when the change clears its
 * standard error, else neutral. `words` is the figure's own comparison ("vs previous 10"). Null with no change to show.
 */
export function changeChip(f: Pick<ChFigure, 'delta' | 'se' | 'lowerIsBetter' | 'digits' | 'context'> | null): { text: string; tone: LedgerTone; dir: 'up' | 'down' | 'flat'; words: string } | null {
  if (!f || f.delta == null) return null;
  const t = deltaTone(f.delta, f.se, f.lowerIsBetter);
  const tone: LedgerTone = t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : 'flat';
  const rounded = printedDelta(f.delta, f.digits);
  const dir = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
  const words = /^vs /i.test(f.context) ? f.context : 'vs the window before';
  return { text: formatFixed(Math.abs(f.delta), f.digits), tone, dir, words };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The hero's one sentence on the trend, from the figure's tested change, or the weeks' newer half against their older half when the
 * window has none before it (a season). It says better or worse only past the normal swing (`SIGNAL_Z` standard errors), and always
 * says how large that swing is. Null with no change to read.
 */
export function changeSentence(data: Pick<ChTeamStats, 'figures' | 'team'>): string | null {
  const f = figureOf(data, 'sg');
  const halves = f?.delta == null;
  const c = halves ? data.team.sgHalves : { delta: f.delta!, se: f.se };
  if (!c) return null;
  const by = printedDelta(c.delta, 1);
  const size = formatFixed(Math.abs(c.delta), 1);
  const from = halves ? 'the older weeks' : 'the window before';
  if (by === 0) return `Level with ${from}.`;
  const way = `${by > 0 ? 'Up' : 'Down'} ${size}`;
  if (c.se == null || !(c.se > 0)) return `${way} from ${from}, on too few rounds to call it a change.`;
  const swing = `${way}, and ${formatFixed(SIGNAL_Z * c.se, 1)} either way is a normal swing.`;
  const tone = deltaTone(c.delta, c.se, false);
  if (!tone) return `No clear change${halves ? ', newer weeks against older' : ' from the window before'}. ${swing}`;
  return `${tone === 'is-gain' ? 'Better' : 'Worse'} than ${from}. ${swing}`;
}

/** What the trend's marks mean, only those drawn: the band, the open dots, and on the phone the tournaments' dots. */
export function trendKey({ usual, thin, pins }: { usual: boolean; thin: boolean; pins: boolean }): string | null {
  const parts = [
    usual && 'The band is the team’s usual week.',
    thin && `Open dots rest on under ${WEEK_MIN_ROUNDS} rounds.`,
    pins && 'Flags are tournaments.',
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}

/** The Up next tile's focus line, built from the biggest gap, never typed by hand. */
export function focusLine(biggestGap: number | null | undefined): string | null {
  const p = biggestGap == null ? null : LEDGER_PILLARS.find((x) => x.kind.type === 'sg' && x.kind.leg === biggestGap);
  return p ? `Biggest gap: ${p.name.toLowerCase()}` : null;
}

/** A pillar's figure: its leg's strokes gained a round, or the scoring average. */
export function pillarValue(p: LedgerPillar, data: Pick<ChTeamStats, 'legTotals' | 'figures'>): number | null {
  return p.kind.type === 'sg' ? (data.legTotals[p.kind.leg] ?? null) : (figureOf(data, 'score')?.value ?? null);
}

export function pillarFigure(p: LedgerPillar, data: Pick<ChTeamStats, 'legTotals' | 'figures'>): string {
  const v = pillarValue(p, data);
  return p.kind.type === 'sg' ? formatSigned(v) : formatFixed(v);
}

/** A pillar's weekly line: its leg's weeks, or the team's scoring weeks. */
export function pillarSeries(p: LedgerPillar, data: Pick<ChTeamStats, 'legWeeks' | 'team'>): Array<number | null> {
  if (p.kind.type === 'score') return data.team.score;
  return data.legWeeks?.[LEGS[p.kind.leg]!] ?? [];
}

/** A pillar's change chip: the leg's halves (newer weeks against older), or the scoring average's change. */
export function pillarChange(p: LedgerPillar, data: Pick<ChTeamStats, 'legHalves' | 'figures'>): ReturnType<typeof changeChip> {
  if (p.kind.type === 'score') return changeChip(figureOf(data, 'score'));
  const h = data.legHalves?.[LEGS[p.kind.leg]!];
  if (!h) return null;
  return changeChip({ delta: h.delta, se: h.se, lowerIsBetter: false, digits: 1, context: 'vs earlier' });
}

/** A pillar's key stat: label, value and the Tour's mark when there is one. Null when the stat has no value. */
export function pillarKey(p: LedgerPillar, data: ChTeamStats): { label: string; value: string; tour?: string; meter?: { value: number; tour: number | null } } | null {
  const k = p.keyStat;
  if (k.from === 'fairways') {
    if (data.fairwaysRate == null) return null;
    return { label: k.label, value: `${data.fairwaysRate}%`, ...(data.fairwaysTour != null ? { tour: `Tour ${data.fairwaysTour}%` } : {}), meter: { value: data.fairwaysRate, tour: data.fairwaysTour ?? null } };
  }
  if (k.from === 'doubles') return data.doublesPerRound == null ? null : { label: k.label, value: `${formatFixed(data.doublesPerRound)} a round` };
  const f = figureOf(data, k.key);
  if (!f || f.value == null) return null;
  const value = f.unit === '%' ? `${Math.round(f.value)}%` : formatFixed(f.value, f.digits);
  const ref = f.gauge?.kind === 'rate' && f.gauge.ref != null && !f.gauge.refLabel ? f.gauge.ref : null;
  return { label: k.label, value, ...(ref != null ? { tour: `Tour ${Math.round(ref)}%` } : {}), ...(f.unit === '%' ? { meter: { value: f.value, tour: ref } } : {}) };
}

/** The heat cell's fill strength (SPEC 3, heat table): 10 + |v|/max × 46 % light, × 34 % dark (the dark cap keeps text ≥ 5:1). */
export function heatMix(v: number | null, max: number, dark = false): number {
  if (v == null || !(max > 0)) return 0;
  return Math.round(10 + (Math.min(Math.abs(v), max) / max) * (dark ? 34 : 46));
}

/** The largest leg value in the grid, the heat table's scale; at least 1. */
export function heatMax(grid: ChTeamStats['grid']): number {
  return Math.max(1, ...grid.flatMap((r) => r.legs.map((v) => (v == null ? 0 : Math.abs(v)))));
}

/** S9: a player with no strokes gained yet (under three rounds with it) is an early read, listed last on one line. */
export function isEarlyRead(row: ChTeamStats['grid'][number]): boolean {
  return row.total == null && row.legs.every((v) => v == null);
}

/** Players for the heat table: ranked by total (best first), early reads last, as the spec draws them. */
export function heatRows(grid: ChTeamStats['grid']): ChTeamStats['grid'] {
  const ranked = grid.filter((r) => !isEarlyRead(r)).sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity));
  return [...ranked, ...grid.filter(isEarlyRead)];
}

/** The footnote's lines, only those that are true (SPEC 4). */
export function footnotes(data: Pick<ChTeamStats, 'sgMix' | 'eventsError' | 'team'>): string[] {
  const out: string[] = [];
  if (data.team.sgMean != null && data.sgMix && data.sgMix.estimatedCounted && data.sgMix.estimated > 0) out.push('Some rounds are estimated from scorecards.');
  if (data.eventsError) out.push('Tournaments didn’t load, so the chart has no flags.');
  return out;
}

/**
 * The coverage line under the hero. The team figure counts players, each with three rounds with shots, so while anyone is short it
 * says who is in it ("From 5 of 7 players. 2 need 3 rounds with shots"); with everyone in, "79 of 89 rounds shot-tracked". Null when
 * nothing says it.
 */
export function coverageLine(data: Pick<ChTeamStats, 'sgMix' | 'sgRounds' | 'roundCount' | 'sgPlayers'>): string | null {
  const who = data.sgPlayers;
  if (who && who.of > who.counted) {
    const short = who.of - who.counted;
    return `From ${who.counted} of ${plural(who.of, 'player')}. ${short} ${short === 1 ? 'needs' : 'need'} ${plural(MIN_SG_ROUNDS, 'round')} with shots`;
  }
  const mix = data.sgMix;
  if (mix && !mix.unknown) {
    const n = mix.measured;
    return `${n} of ${plural(data.roundCount, 'round')} shot-tracked`;
  }
  return data.sgRounds > 0 ? `${data.sgRounds} of ${data.roundCount} rounds with strokes gained` : null;
}

/** Days from today to an event's first day (both YYYY-MM-DD), never below 0. */
export function daysUntil(today: string, start: string): number {
  return Math.max(0, Math.round((Date.parse(`${start}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000));
}

/** "Feb 9" from YYYY-MM-DD. */
export function shortDay(iso: string): string {
  const m = MONTHS[Number(iso.slice(5, 7)) - 1]?.slice(0, 3) ?? '';
  return `${m} ${Number(iso.slice(8, 10))}`;
}

/** A tournament's name under the trend, placed so it neither runs off the chart nor over the name before it. */
export interface PinLabel {
  id: string;
  text: string;
  x: number;
  anchor: 'start' | 'middle' | 'end';
}

/**
 * Names for the trend's tournament pins (review-team pass 2026-12-16: two events a week apart printed on top of each other at
 * phone width, and the first was cut off at the left edge). Left to right, a name is kept only when it clears the one kept before
 * it by `gap`; a dropped name keeps its pin, and the desk's tip still names it. A name near an edge is anchored to that edge so
 * it stays inside `[minX, maxX]`. `charW` is a generous width per character for the caption type in the chart's own units.
 */
export function placePinLabels(
  pins: ReadonlyArray<{ id: string; name: string; x: number }>,
  bounds: { minX: number; maxX: number },
  charW = 7.5,
  gap = 8,
): PinLabel[] {
  const out: PinLabel[] = [];
  let lastRight = -Infinity;
  for (const p of [...pins].sort((a, b) => a.x - b.x)) {
    const text = p.name.length > 18 ? `${p.name.slice(0, 17)}…` : p.name;
    const w = text.length * charW;
    let start = p.x - w / 2;
    let anchor: PinLabel['anchor'] = 'middle';
    let x = p.x;
    if (start < bounds.minX) {
      start = bounds.minX;
      anchor = 'start';
      x = bounds.minX;
    } else if (start + w > bounds.maxX) {
      start = bounds.maxX - w;
      anchor = 'end';
      x = bounds.maxX;
    }
    if (start < lastRight + gap) continue;
    out.push({ id: p.id, text, x, anchor });
    lastRight = start + w;
  }
  return out;
}

type GridRow = ChTeamStats['grid'][number];

/** The players behind the biggest gap, the most costly first: who to work with on it. */
export const START_PLAYERS = 3;
export interface LedgerStart {
  pillar: LedgerPillar;
  /** Strokes a round the part costs against the Tour, as a positive number. */
  cost: number;
  share: number | null;
  players: Array<{ id: string; name: string; value: number }>;
}

/** The players losing most in a part, the most costly first. */
export function losingMost(grid: readonly GridRow[], leg: number): LedgerStart['players'] {
  return grid
    .flatMap((r) => (r.legs[leg] != null && printedDelta(r.legs[leg]!, 1) < 0 ? [{ id: r.id, name: r.name, value: r.legs[leg]! }] : []))
    .sort((a, b) => a.value - b.value)
    .slice(0, START_PLAYERS);
}

/** Where to start: the part that costs most and the players losing most in it. Null while no part is losing. */
export function startHere(data: Pick<ChTeamStats, 'biggestGap' | 'gapShare' | 'legTotals' | 'grid'>): LedgerStart | null {
  const leg = data.biggestGap;
  const pillar = leg == null ? undefined : LEDGER_PILLARS.find((p) => p.kind.type === 'sg' && p.kind.leg === leg);
  const v = leg == null ? null : data.legTotals[leg];
  if (leg == null || !pillar || v == null || printedDelta(v, 1) >= 0) return null;
  return { pillar, cost: Math.abs(v), share: data.gapShare ?? null, players: losingMost(data.grid, leg) };
}

/** Whole rounds behind a row's figure, a nine as half; the plain count on a row built elsewhere. */
const wholeRounds = (r: GridRow, of: 'sg' | 'score') => r.spread?.[of].n ?? (of === 'sg' ? (r.sgRounds ?? 0) : r.rounds);

/**
 * The best on the team in a part (or at scoring, the lowest average from three rounds), named once two players can be compared. Compared
 * as it prints, so players level at one decimal share it (`tied`); with everyone level nobody is the best.
 */
export function pillarBest(p: LedgerPillar, grid: readonly GridRow[]): { id: string; name: string; value: number; tied: number } | null {
  const sg = p.kind.type === 'sg';
  const rows = grid.flatMap((r) => {
    const v = p.kind.type === 'sg' ? r.legs[p.kind.leg] : wholeRounds(r, 'score') >= MIN_SG_ROUNDS ? r.avg : null;
    return v == null ? [] : [{ id: r.id, name: r.name, value: printedDelta(v, 1) }];
  });
  if (rows.length < 2) return null;
  const top = rows.reduce((a, b) => ((sg ? b.value > a.value : b.value < a.value) ? b : a));
  const tied = rows.filter((r) => r.value === top.value).length;
  return tied === rows.length ? null : { ...top, tied };
}

/** Each leg's best value as it prints, to mark its cells; null where there are not two players to compare. */
export function heatBest(grid: readonly GridRow[]): Array<number | null> {
  return LEDGER_PILLARS.filter((p) => p.kind.type === 'sg').map((p) => pillarBest(p, grid)?.value ?? null);
}

/** No part of the game has strokes gained yet: every round was posted without enough shots. */
export function noParts(data: Pick<ChTeamStats, 'legTotals' | 'team'>): boolean {
  return data.team.sgMean == null && data.legTotals.every((v) => v == null);
}

/** Each player's rounds with shots toward the three their strokes gained needs: nearest to it first. */
export function shotsProgress(grid: readonly GridRow[]): Array<{ id: string; name: string; have: number; rounds: number }> {
  return grid
    .map((r) => ({ id: r.id, name: r.name, have: Math.min(MIN_SG_ROUNDS, wholeRounds(r, 'sg')), rounds: r.rounds }))
    .sort((a, b) => b.have - a.have || b.rounds - a.rounds || a.name.localeCompare(b.name));
}

/** The trend's best week: only one that rests on enough rounds can be it, and it needs another to beat. */
export function bestWeek(sg: ReadonlyArray<number | null>, rounds: ReadonlyArray<number> | undefined): number | null {
  const full = sg.flatMap((v, i) => (v != null && (rounds == null || (rounds[i] ?? 0) >= WEEK_MIN_ROUNDS) ? [{ v, i }] : []));
  return full.length < 2 ? null : full.reduce((a, b) => (b.v > a.v ? b : a)).i;
}

/** The trend's three facts: its latest week, its best and the usual range. The best is marked in brass on the chart. */
export function trendFacts(data: Pick<ChTeamStats, 'team' | 'weekStarts' | 'weeks' | 'sgWeekRounds' | 'sgUsual'>): Array<{ label: string; value: string; when?: string; mark?: boolean }> {
  const at = data.team.sg.flatMap((v, i) => (v == null ? [] : [{ v, i }]));
  if (at.length < 2) return [];
  const when = (i: number) => (data.weekStarts?.[i] ? `Week of ${shortDay(data.weekStarts[i]!)}` : data.weeks[i]);
  const last = at[at.length - 1]!;
  const i = bestWeek(data.team.sg, data.sgWeekRounds);
  const best = i == null ? null : { i, v: data.team.sg[i]! };
  return [
    { label: 'Latest week', value: formatSigned(last.v), when: when(last.i) },
    ...(best ? [// A week on a round or two can beat it, so then it is the best of the full ones.
          { label: at.some((w) => w.v > best.v) ? 'Best full week' : 'Best week', value: formatSigned(best.v), when: when(best.i), mark: true }] : []),
    ...(data.sgUsual ? [{ label: 'Usual week', value: `${formatSigned(data.sgUsual.lo)} to ${formatSigned(data.sgUsual.hi)}` }] : []),
  ];
}

/** The players by scoring average, lowest first, with what each has without strokes gained. */
export function scoringRows(data: Pick<ChTeamStats, 'grid' | 'players'>): Array<{ id: string; name: string; rounds: number; avg: number | null; toPar: number | null; last: string | null; weeks: Array<number | null> }> {
  const of = new Map(data.players.map((p) => [p.id, p]));
  return data.grid
    .map((r) => ({
      id: r.id,
      name: r.name,
      rounds: r.rounds,
      avg: r.avg,
      toPar: of.get(r.id)?.toParMean ?? null,
      last: r.last ? `${r.last.score}${r.last.toPar == null ? '' : ` (${formatToPar(r.last.toPar)})`}` : null,
      weeks: of.get(r.id)?.score.slice(-8) ?? [],
    }))
    .sort((a, b) => (a.avg ?? Infinity) - (b.avg ?? Infinity) || a.name.localeCompare(b.name));
}
