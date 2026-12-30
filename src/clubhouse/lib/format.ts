import { plural } from './plural';
/**
 * Clubhouse number formatting. Figures always use a true minus, E for even,
 * and an em dash for no data. Null, zero and "early read" never look alike.
 */
export const MINUS = '−';
export const NO_DATA = '—';

/** Score relative to par: E, +3, −2, −0.4. */
export { formatToPar } from '@/lib/golf/format-to-par';

/**
 * A score against par in words, the one phrasing for a screen reader and a hole chip (L-045): "2 under par", "even par",
 * "3 over par"; `short` drops the trailing "par" where the row already says it ("2 under", "even"). No score is "no score yet".
 */
export function toParWords(toPar: number | null | undefined, opts: { short?: boolean } = {}): string {
  if (toPar == null || Number.isNaN(toPar)) return 'no score yet';
  const par = opts.short ? '' : ' par';
  if (toPar === 0) return opts.short ? 'even' : 'even par';
  return `${Math.abs(toPar)} ${toPar < 0 ? 'under' : 'over'}${par}`;
}

/** Signed delta, for example strokes gained: +1.8, −0.9, 0.0. */
export function formatSigned(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return NO_DATA;
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return (0).toFixed(digits);
  return (rounded > 0 ? '+' : MINUS) + Math.abs(rounded).toFixed(digits);
}

/**
 * Parts printed under their total, each to `digits`, made to add up to the total as printed (RND-C49): 0.44 four times under
 * 1.76 prints 0.5, 0.5, 0.4, 0.4 under 1.8, not four 0.4s. The leftover goes a last digit at a time to the parts whose own
 * rounding was closest to going the other way. Left as they are when a part or the total isn't known, or when the parts
 * don't make the total to begin with.
 */
export function partsThatAddUp<K extends string>(total: number | null | undefined, parts: Record<K, number | null>, digits = 1): Record<K, number | null> {
  const keys = Object.keys(parts) as K[];
  const known = keys.flatMap((k) => (parts[k] == null || Number.isNaN(parts[k]) ? [] : [{ k, v: parts[k]! }]));
  if (total == null || Number.isNaN(total) || !keys.length || known.length < keys.length) return parts;
  const unit = 10 ** digits;
  if (Math.abs(known.reduce((a, p) => a + p.v, 0) - total) * unit >= 0.5) return parts;
  const units = (v: number) => Math.round(Number(v.toFixed(digits)) * unit);
  const shown = known.map(({ k, v }) => ({ k, n: units(v), left: v * unit - units(v) }));
  const short = units(total) - shown.reduce((a, p) => a + p.n, 0);
  const step = Math.sign(short);
  const next = [...shown].sort((a, b) => (b.left - a.left) * step).slice(0, Math.abs(short));
  if (!next.length) return parts;
  return { ...parts, ...Object.fromEntries(next.map((p) => [p.k, (p.n + step) / unit])) };
}

/** A change rounded to the digits it is printed at (the same rounding `formatSigned` uses), with no negative zero (DF-C-15). */
export function printedDelta(delta: number, digits: number): number {
  const v = Number(delta.toFixed(digits));
  return v === 0 ? 0 : v;
}

/**
 * The tone of a change or a signed figure: green when it moved the good way, amber when the other (D-42), and none when it
 * rounds to zero at the `digits` it is shown with. "0.0" is no change, so it is never painted amber or green (F-54).
 */
export function changeTone(value: number | null | undefined, lowerIsBetter: boolean, digits = 1): '' | 'is-gain' | 'is-loss' {
  if (value == null || Number.isNaN(value) || Math.abs(value) < 0.5 * 10 ** -digits) return '';
  return value < 0 === lowerIsBetter ? 'is-gain' : 'is-loss';
}

/** `changeTone` as the text classes figures paint with: `ch-gain`, `ch-loss`, or '' when the shown value rounds to zero. */
export function changeInk(value: number | null | undefined, lowerIsBetter = false, digits = 1): '' | 'ch-gain' | 'ch-loss' {
  const tone = changeTone(value, lowerIsBetter, digits);
  return tone === 'is-gain' ? 'ch-gain' : tone === 'is-loss' ? 'ch-loss' : '';
}

/** `changeTone` as the good or bad word a figure's `tone` prop takes, and no tone when the shown value rounds to zero. */
export function changeVerdict(value: number | null | undefined, lowerIsBetter = false, digits = 1): 'good' | 'bad' | undefined {
  const tone = changeTone(value, lowerIsBetter, digits);
  return tone === 'is-gain' ? 'good' : tone === 'is-loss' ? 'bad' : undefined;
}

/**
 * Where a figure stands against the team's, decided on the values as printed at `digits` (A5): "level with the team" when
 * both print alike, otherwise the printed gap and "ahead of them" or "behind them". 0.44 against 0.36 prints 0.4 twice,
 * so it is level, never "0.1 ahead".
 */
export function versusTeam(mine: number, team: number, lowerIsBetter: boolean, digits = 1): string {
  const a = Number(mine.toFixed(digits));
  const b = Number(team.toFixed(digits));
  if (a === b) return 'level with the team';
  const better = lowerIsBetter ? a < b : a > b;
  return `${Math.abs(a - b).toFixed(digits)} ${better ? 'ahead of' : 'behind'} them`;
}

/** A percentage at a whole number by default: 61%, 0%, and an em dash for no data. */
export function formatPct(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return NO_DATA;
  return `${trueMinus(value.toFixed(digits))}%`;
}

/** A scoring or stat average at one decimal (CONS-15): 72.4, and an em dash for no data. */
export function formatAvg(value: number | null | undefined): string {
  return formatFixed(value, 1);
}

/** Strokes gained, signed at one decimal everywhere (owner decision 11, 2026-10-24): +0.8, −1.2, 0.0. */
export function formatSG(value: number | null | undefined, digits = 1): string {
  return formatSigned(value, digits);
}

/** Handicap index at one decimal; a plus handicap (better than scratch, stored below zero) is written +1.2 (CONS-15). */
export function formatHcp(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return NO_DATA;
  const rounded = Number(value.toFixed(1));
  return rounded < 0 ? `+${Math.abs(rounded).toFixed(1)}` : Math.abs(rounded).toFixed(1);
}

/** A distance in whole yards by default (CONS-15): 152 yds, 8.5 ft with `unit` and `digits`. */
export function formatDistance(value: number | null | undefined, unit = 'yds', digits = 0): string {
  if (value == null || Number.isNaN(value)) return NO_DATA;
  return `${trueMinus(value.toFixed(digits))} ${unit}`;
}

/** A finishing place: "1", "T3", or the no-data dash when there is no place. */
export function formatPlace(place: number | null | undefined, tied = false): string {
  if (place == null) return NO_DATA;
  return `${tied ? 'T' : ''}${place}`;
}

/**
 * A plain figure at `digits`: the true minus for a negative (never a hyphen-minus, L-043), no "-0.0" for a value that rounds to
 * zero, and an em dash for no data. No plus sign: `formatSigned` is the signed one.
 */
export function formatFixed(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return NO_DATA;
  return trueMinus(value.toFixed(digits));
}

/** A printed number with its hyphen-minus written as the true minus; "-0.0" (a negative that rounds to zero) loses its sign. */
export function trueMinus(printed: string): string {
  if (!printed.startsWith('-')) return printed;
  return /^-0(\.0*)?$/.test(printed) ? printed.slice(1) : MINUS + printed.slice(1);
}

/** Letters only: a display name with punctuation in it ("Coach (Demo)") reads "CD", not "C(". */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** A whole count, with the US grouping used for course yardages. */
export function formatWhole(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

/** What a figure says beside it: its window and the rounds it rests on (SYS-7). */
export function windowWords(window: 'season' | 'last10', rounds: number): string {
  const n = plural(rounds, 'round');
  return window === 'season' ? `This season · ${n}` : `Last 10 · ${n}`;
}
