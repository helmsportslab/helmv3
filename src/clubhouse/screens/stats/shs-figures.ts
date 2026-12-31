import { pluralWord } from '../../lib/plural';
import type { ChInsightLine } from '../../data/stats-insight';
import type { ChPlayerProfile } from '../../data/stats-player';
import { isFiltered, basisWords, type ChFilter } from '../../data/stats-filter';
import { changeTone as changeInk, formatFixed, formatSigned } from '../../lib/format';
import { deltaTone, FLOORS, floorRate, halvesChange, mean, sampleState } from '../../lib/stats-signal';
import { trendRounds } from './round-trend';
import type { StatsPlayerDetailId } from './detail-route';

/**
 * The phone Stats redesign's figures, pure (stats-home 03). One source per figure: a glance tile, a part card and a detail hero all
 * read `data.stats`, so they never disagree (08 criterion 87). Tour text exists only for a key `bench` holds (criterion 88).
 */
export type ShsTone = 'gain' | 'loss' | 'flat';

/** "Last 10 rounds", "This season", "Qualifiers"; a filter says its own words. */
export function windowLabel(f: ChFilter): string {
  if (isFiltered(f)) return basisWords(f);
  if (f.span === 'all') return 'All time';
  if (f.window === 'last10') return `Last ${f.last} rounds`;
  return f.window === 'season' ? 'This season' : 'Qualifiers';
}

export function windowShort(f: ChFilter): string {
  if (isFiltered(f)) return 'Filtered';
  if (f.span === 'all') return 'All time';
  if (f.window === 'last10') return `Last ${f.last}`;
  return f.window === 'season' ? 'Season' : 'Qualifiers';
}

/** One string per window and filter: a change of it is a window change, and nothing else is. */
export const filterKey = (f: ChFilter): string => JSON.stringify(f);

/** A strokes gained value's tone: flat inside ±0.05, and flat throughout under three rounds (criterion 21, 91). */
export const sgTone = (v: number | null | undefined, ready = true): ShsTone => {
  const ink = ready ? changeInk(v, false) : '';
  return ink === 'is-gain' ? 'gain' : ink === 'is-loss' ? 'loss' : 'flat';
};

/** A change's tone, grey until it clears its error (`deltaTone`). */
export function changeTone(delta: number | null | undefined, se: number | null | undefined, lowerIsBetter: boolean): ShsTone {
  const t = deltaTone(delta, se, lowerIsBetter);
  return t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : 'flat';
}

/** Strokes gained is ready from three rounds with shots. */
export const sgReady = (data: Pick<ChPlayerProfile, 'win'>): boolean => data.win.sgPerRound != null;

/**
 * What strokes gained waits for, with the two numbers that settle it: "Needs 3 rounds with shots. You have 1." A part has its own
 * floor (around the green and putting need 5), and a nine-hole round counts half, as the floor counts it. A window that has the
 * rounds and still no figure is missing the shots for that part, which more rounds alone would not say.
 */
export function sgWait(data: Pick<ChPlayerProfile, 'win' | 'viewer' | 'firstName'>, part: 'whole' | 'tee' | 'approach' | 'around' | 'putting' = 'whole'): string {
  const need = FLOORS[part === 'around' || part === 'putting' ? 'sgShort' : 'sgLong'].show;
  const have = data.win.effSgRounds;
  const who = data.viewer === 'coach' ? `${data.firstName} has` : 'You have';
  if (have >= need) return `No strokes gained for this ${part === 'whole' ? 'window' : 'part'} yet`;
  const count = have === 0 ? 'none yet' : `${Number.isInteger(have) ? have : formatFixed(have)}`;
  return `Needs ${need} rounds with shots. ${who} ${count}${data.win.sgRounds === have ? '' : ', counting 9-hole rounds as half'}.`;
}

const pct = (v: number | null | undefined): string | null => (v == null || Number.isNaN(v) ? null : `${Math.round(v)}`);

export interface ShsKeyFigure {
  value: string | null;
  unit: string;
  /** "Greens in regulation". */
  label: string;
  /** "Tour 66%", only with a loaded standard. */
  tour: string | null;
  /** 0 to 100 on the bench rail, and the Tour's place on it; null with no Tour value. */
  rail: { you: number; tour: number; tone: ShsTone } | null;
  /** What a rate under its floor needs before it shows: "Needs 10 chances". */
  needs?: string;
}

/** The figure each part leads with, its summary card and its hero both. */
export function keyFigure(data: ChPlayerProfile, part: 'tee' | 'approach' | 'short' | 'putting'): ShsKeyFigure {
  const s = data.stats;
  if (part === 'tee') return { value: pct(s?.fairwayPercentage), unit: '%', label: 'Fairways hit', tour: null, rail: null };
  if (part === 'approach') {
    const you = s?.girPercentage ?? null;
    const tour = data.bench.gir_pct ?? null;
    return {
      value: pct(you),
      unit: '%',
      label: 'Greens in regulation',
      tour: tour == null ? null : `Tour ${Math.round(tour)}%`,
      // One round of greens is not graded against the Tour (A7): the figure stays, its bar is grey.
      rail: you == null || tour == null ? null : { you: Math.max(0, Math.min(100, you)), tour, tone: sampleState('fraction', data.win.effRounds) === 'none' ? 'flat' : you >= tour ? 'gain' : 'loss' },
    };
  }
  if (part === 'short') {
    const f = floorRate('scramble', s?.scrambleAttempts ?? 0, s?.scramblingPercentage ?? null);
    return { value: pct(f.value), unit: '%', label: 'Scrambling', tour: null, rail: null, ...(f.needs ? { needs: f.needs } : {}) };
  }
  return { value: s?.puttsPerRound == null ? null : formatFixed(s.puttsPerRound), unit: '', label: 'Putts / round', tour: null, rail: null };
}

export interface ShsGlance {
  label: string;
  go: StatsPlayerDetailId;
  value: string | null;
  unit: string;
  meta: string;
}

export function roundScope(data: ChPlayerProfile): string {
  const { filter, rounds } = data;
  const length = filter.holes === 'all' ? '9 & 18 holes' : `${filter.holes} holes`;
  const practice = rounds.filter((r) => r.type === 'practice').length;
  const type = data.practiceExcluded ? 'Practice rounds excluded'
    : practice ? `${practice} practice ${pluralWord(practice, 'round')} included` : 'No practice rounds in this selection';
  return [length, type, filter.span === 'all' ? 'Totals-only rounds excluded' : null].filter(Boolean).join(' · ');
}

/** The six tiles, in the page's order, and what each opens (criterion 69). */
export function glanceTiles(data: ChPlayerProfile): ShsGlance[] {
  const s = data.stats;
  const gir = keyFigure(data, 'approach');
  const short = keyFigure(data, 'short');
  return [
    { label: 'Fairways', go: 'tee', value: pct(s?.fairwayPercentage), unit: '%', meta: s?.fairwayOpportunities ? `${s.fairwaysHit} of ${s.fairwayOpportunities} eligible` : 'Eligible tee shots' },
    { label: 'Greens', go: 'approach', value: gir.value, unit: '%', meta: s?.girOpportunities ? `${s.girTotal} of ${s.girOpportunities} in regulation` : 'In regulation' },
    { label: 'Scrambling', go: 'short', value: short.value, unit: '%', meta: short.needs ?? (s?.scrambleAttempts ? `${s.scramblesMade} of ${s.scrambleAttempts} missed greens saved` : 'Par or better after missed GIR') },
    { label: 'Putts', go: 'putting', value: s?.puttsPerRound == null ? null : formatFixed(s.puttsPerRound), unit: '', meta: data.puttRoundEquivalents ? `Per 18 · ${data.puttRoundEquivalents * 18} holes` : 'Per 18 holes' },
    { label: 'Birdies', go: 'scoring', value: s?.birdiesPerRound == null ? null : formatFixed(s.birdiesPerRound), unit: '', meta: 'Per 18 holes' },
    { label: 'Bogeys', go: 'scoring', value: s?.bogeysPerRound == null ? null : formatFixed(s.bogeysPerRound), unit: '', meta: 'Per 18 holes' },
  ];
}

/** The comparison uses "the N before" only for Last 5 and Last 10; every other window compares its own halves and says so (criterion 90). */
export function hasPrevious(data: Pick<ChPlayerProfile, 'filter' | 'extra'>): boolean {
  return data.filter.window === 'last10' && !isFiltered(data.filter) && (data.filter.last === 5 || data.filter.last === 10) && data.extra.compare != null;
}

/** Why "Against the N before" has nothing to show, and what would change that: the window, a filter on it, or too few earlier rounds. */
export function noPreviousWords(data: Pick<ChPlayerProfile, 'filter'>): string {
  const { window, last } = data.filter;
  if (window !== 'last10' || (last !== 5 && last !== 10)) return 'Only Last 5 and Last 10 have earlier rounds to compare with. Pick one to see the change.';
  if (isFiltered(data.filter)) return 'A filtered window has no earlier rounds to compare with. Clear the filter to see the change.';
  return 'There aren’t enough earlier rounds yet. The change shows once more are posted.';
}

export interface ShsChange {
  /** The chip's figure ("4.3 lower"), or null with nothing to say. */
  chip: string | null;
  tone: ShsTone;
  direction: 'down' | 'up' | 'flat';
  /** "than the 10 before", "newest 5 vs first 5", or "3 rounds so far. A change shows from 4." */
  words: string;
  /** With no clear change, what the signed figure is against ("vs previous 10"): the chip says the verdict and this follows the figure. */
  vs?: string;
}

/**
 * A scoring change as the chip tells it, by the one rule Home and the Islands hero use (`deltaTone`, `deltaWords`): an arrow and "lower than"
 * only once the change clears its standard error; under it the signed number, no arrow, and "No clear change" (owner's preview, 11 Nov 2026,
 * W27: Home said "−0.8 No clear change vs previous 10" while Stats said "↓ 0.8 lower than the 10 before" for the same figure).
 * `than` follows a clear change ("than the 10 before"); `vs` follows "No clear change" ("vs previous 10").
 */
export function scoreChangeChip(delta: number, se: number | null | undefined, lowerIsBetter: boolean, words: { than: string; vs: string }, digits = 1): ShsChange {
  const tone = changeTone(delta, se, lowerIsBetter);
  if (tone === 'flat') return { chip: formatSigned(delta, digits), tone, direction: 'flat', words: `No clear change ${words.vs}`, vs: words.vs };
  return { chip: `${formatFixed(Math.abs(delta), digits)} ${delta < 0 ? 'lower' : 'higher'}`, tone, direction: delta < 0 ? 'down' : 'up', words: words.than };
}

function scores(data: ChPlayerProfile): number[] {
  return trendRounds(data.rounds, 'score')
    .map((r) => r.value)
    .filter((v): v is number => v != null);
}

/** The scoring average's change, for the feature card and the Scoring hero. */
export function scoringChange(data: ChPlayerProfile): ShsChange {
  const list = scores(data);
  if (list.length < 4) return { chip: null, tone: 'flat', direction: 'flat', words: `${list.length} ${pluralWord(list.length, 'round', 'rounds')} so far. A change shows from 4.` };
  if (hasPrevious(data)) {
    const row = data.extra.compare!.rows.find((r) => r.lowerIsBetter && /scor/i.test(r.label));
    if (row?.last != null && row.previous != null) {
      const n = data.extra.compare!.previousRounds;
      return scoreChangeChip(row.last - row.previous, row.se, true, { than: `than the ${n} before`, vs: `vs previous ${n}` });
    }
  }
  const halves = halvesChange(list, 'score');
  const half = Math.floor(list.length / 2);
  if (!halves) return { chip: null, tone: 'flat', direction: 'flat', words: '' };
  return scoreChangeChip(halves.delta, halves.se, true, { than: `newest ${half} vs first ${half}`, vs: `· newest ${half} vs first ${half}` });
}

export interface ShsCompareBar {
  /** Numeric endpoints in screen order. Dot values improve to the right. */
  domain?: readonly [number, number];
  /** The one measure both bars show ("Putts per round"), named above them. */
  measure: string;
  label: string;
  value: number;
  /** A rate's bar: its width, 0 to 100, the rate itself from zero. Null for a figure that is not a rate, which is a dot (`at`). */
  width: number | null;
  /** A figure that is not a rate (a scoring average, putts a round): its dot across the track, 0 to 100, better to the right. */
  at?: number | null;
  tone: ShsTone | 'was';
  /** '%' when the bars compare a rate (the sentence named fairways, greens...). */
  unit?: string;
}

/**
 * The fixed span, in the measure's own units, that two figures that are not rates sit on as dots (stats and charts audit
 * 2026-11-15, CH-04): eight strokes for a scoring average and six putts a round, the pair centred on it, so a change reads at the
 * same size whatever the level. A change wider than the span widens it. A rate is a bar from zero instead.
 */
export const COMPARE_SPAN: Record<string, number> = { 'Scoring avg': 8, 'Putts per round': 6 };
const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * The two marks under What changed, with a real pair only; none under four rounds (criterion CP-126). A rate is a bar from zero,
 * its width the rate; anything else is a dot on its measure's fixed span (`COMPARE_SPAN`), better to the right (CH-04). There is no
 * floor and no range taken from the two values: the old bars were 30% plus 70% of a range six strokes under the lower one.
 */
export function changeBars(data: ChPlayerProfile, subject?: string): ShsCompareBar[] {
  const list = scores(data);
  if (list.length < 4) return [];
  const pair = (measure: string, nowLabel: string, now: number, wasLabel: string, was: number, tone: ShsTone, unit = '', lowerIsBetter = true): ShsCompareBar[] => {
    if (unit === '%') {
      const width = (v: number) => round1(Math.max(0, Math.min(100, v)));
      return [
        { measure, label: nowLabel, value: now, width: width(now), at: null, tone, unit },
        { measure, label: wasLabel, value: was, width: width(was), at: null, tone: 'was', unit },
      ];
    }
    const span = Math.max(COMPARE_SPAN[measure] ?? 0, Math.abs(now - was) * 1.25) || 1;
    const mid = (now + was) / 2;
    const step = (lowerIsBetter ? 1 : -1) * span / 2;
    const domain = [mid + step, mid - step] as const;
    const at = (v: number) => round1(50 + (((lowerIsBetter ? mid - v : v - mid) / span) * 100));
    return [
      { measure, label: nowLabel, value: now, width: null, domain, at: at(now), tone, unit },
      { measure, label: wasLabel, value: was, width: null, domain, at: at(was), tone: 'was', unit },
    ];
  };
  if (hasPrevious(data)) {
    const c = data.extra.compare!;
    // The bars show what the sentence above them names (its largest change), and scoring when it names nothing.
    const named = subject ? c.rows.find((r) => r.label === subject) : undefined;
    const row = named ?? c.rows.find((r) => r.lowerIsBetter && /scor/i.test(r.label));
    if (row?.last != null && row.previous != null) return pair(row.label, `Last ${c.lastRounds}`, row.last, `${c.previousRounds} before`, row.previous, changeTone(row.last - row.previous, row.se, row.lowerIsBetter), row.unit ?? '', row.lowerIsBetter);
  }
  const half = Math.floor(list.length / 2);
  const first = mean(list.slice(0, half));
  const newest = mean(list.slice(list.length - half));
  const halves = halvesChange(list, 'score');
  if (first == null || newest == null) return [];
  return pair('Scoring avg', `Newest ${half}`, newest, `First ${half}`, first, changeTone(halves?.delta, halves?.se, true));
}

/**
 * "Strongest: Off the tee. Biggest leak: Approach, 1.2 a round." All the legs are ranked over the same rounds. Off the tee and
 * approach show a bar from three rounds, around the green and putting from five, and ranking only the bars named approach the leak
 * of a player losing three times as much on the greens. While a leg is still under its own floor the ranking is `early`, and the
 * card says so. Null when no leg has a bar yet.
 */
export function strongestAndLeak(rows: ReadonlyArray<{ label: string; value: number | null; raw?: number | null }>): { strongest: string; leak: { label: string; value: number } | null; early?: true } | null {
  if (!rows.some((r) => r.value != null)) return null;
  const known = rows.flatMap((r) => {
    const value = r.value ?? r.raw;
    return value == null ? [] : [{ label: r.label, value, young: r.value == null }];
  });
  const best = known.reduce((a, b) => (b.value > a.value ? b : a));
  const worst = known.filter((r) => r.value < -0.05).sort((a, b) => a.value - b.value)[0];
  return { strongest: best.label, leak: worst ? { label: worst.label, value: worst.value } : null, ...(known.some((r) => r.young) ? { early: true as const } : {}) };
}

type ChangeLine = Pick<ChInsightLine, 'subject' | 'figure' | 'tone' | 'words'>;

export const measureName = (subject: string): string => (subject === 'Scoring avg' ? 'Scoring average' : subject);

/** One change as words: "Putts per round are better, down 0.8". Up or down alone left the reader to know which way is good. */
function changePart(l: ChangeLine, lead: boolean): string {
  const said = measureName(l.subject);
  const subject = lead ? said : said.charAt(0).toLowerCase() + said.slice(1);
  const down = /^[−-]/.test(l.figure);
  return `${subject} ${/^(Greens|Fairways|Putts)/.test(said) ? 'are' : 'is'} ${l.tone === 'is-gain' ? 'better' : 'worse'}, ${down ? 'down' : 'up'} ${l.figure.replace(/^[−+-]/, '')}`;
}

/** The card's headline is one measure, the one its bars draw: "Putts per round are better, down 0.8, against the previous 10." */
export function changeSentence(lines: ReadonlyArray<ChangeLine>): string {
  const lead = lines[0];
  if (!lead) return '';
  const against = /than (.*)$/.exec(lead.words)?.[1];
  return `${changePart(lead, true)}${against ? `, against ${against}` : ''}.`;
}

/** What else moved past its error, said after the bars so it is never read as their subject. */
export function alsoChanged(lines: ReadonlyArray<ChangeLine>): string | null {
  const rest = lines.slice(1);
  return rest.length ? `Also: ${rest.map((l) => changePart(l, false)).join('; ')}.` : null;
}

/**
 * A window with none before it, its newer half against its older half: "Your scoring is steady: 72.0 in the newest 4, 71.5 in the
 * first 4." The word is the marks' own tone, so the sentence never claims a change the color does not. Null without two marks.
 */
export function halvesSentence(data: ChPlayerProfile): string | null {
  const [now, was] = changeBars(data);
  if (!now || !was) return null;
  const verdict = now.tone === 'gain' ? 'better' : now.tone === 'loss' ? 'worse' : 'steady';
  const whose = data.viewer === 'coach' ? `${data.firstName}’s` : 'Your';
  return `${whose} scoring is ${verdict}: ${formatFixed(now.value)} in the ${now.label.toLowerCase()}, ${formatFixed(was.value)} in the ${was.label.toLowerCase()}.`;
}

/** Rail and bar geometry for a diverging row: the bar's left and width in percent, from the centre zero. */
export function divergeBar(value: number, scale: number): { left: number; width: number } {
  const half = Math.min(1, Math.abs(value) / scale) * 50;
  return { left: value >= 0 ? 50 : 50 - half, width: half };
}

/** Where a value sits on a rail centred on zero. */
export const divergeAt = (value: number, scale: number): number => 50 + Math.max(-1, Math.min(1, value / scale)) * 50;

/** Straight segments through the points: a chart of round days draws no value between two days that never happened (W26). */
export function straightPath(pts: ReadonlyArray<readonly [number, number]>): string {
  return pts.length < 2 ? '' : pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('');
}

/**
 * Which round days the team's line joins, and which it marks as one player's. The line joins every day in the window (prod audit
 * 2026-11-15, STATS-P-05, spec S2.4: with one-round days left off it, only the last three points were joined and the rest floated);
 * a day resting on one round or less is a hollow dot on the line (W26, owner's preview, 11 Nov 2026), so one player's single 87
 * still reads as one round, and best and toughest days are chosen only from days two or more posted on (HOME-P-13).
 */
export function teamLineDays(days: ReadonlyArray<{ n?: number }>): { line: number[]; one: Set<number> } {
  // `n` counts a 9-hole round as half, so a day resting on one round or less is a single player's day.
  const one = new Set(days.flatMap((d, i) => (d.n != null && d.n <= 1 ? [i] : [])));
  return { line: days.map((_, i) => i), one };
}
