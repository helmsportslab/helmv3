import type { ChLatestRound } from '../../data/home';
import { partsWith } from '../../lib/dates';

/**
 * The latest round's pager and its no-card line, shared by the player's phone card (PlayerHomePhone), the coach's
 * (CoachLatest), the desk (LatestRound) and the round sheet (HomePhone). Pure, so it is tested without a render.
 */

/** The page on show: the one chosen, kept in range when a re-read brings fewer rounds (0 with none). */
export const pageIndex = (i: number, count: number): number => Math.min(Math.max(0, i), Math.max(0, count - 1));

/** One step from the page on show, wrapping at either end. */
export const pageStep = (at: number, d: 1 | -1, count: number): number => (count > 0 ? (pageIndex(at, count) + d + count) % count : 0);

/** "hole 17", "holes 17 and 18", "holes 3, 9 and 17". */
function holesList(ns: readonly number[]): string {
  if (ns.length === 1) return `hole ${ns[0]}`;
  return `holes ${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`;
}

/** A card missing more holes than this says how many were recorded, not each one missing. */
const NAMED_MISSING_MAX = 4;

/**
 * What a round without its card says (CH-2303): posted as a total, or, when only some holes were scored hole by hole
 * (HOME-11, owner pick B), how many were and which are missing, "16 of 18 holes recorded; holes 17 and 18 are missing.",
 * and where to see them when the round has a recap (`recap`: the words that open it, "Open recap"). The card needs all
 * 18, so it is not drawn; the headline score stays the posted total.
 */
export function noCardNote(r: Pick<ChLatestRound, 'holesRecorded' | 'holesMissing'>, recap?: string | null): string {
  const n = r.holesRecorded;
  if (!n) return 'Posted as a total. Hole-by-hole scores weren’t recorded for this round.';
  const missing = r.holesMissing ?? [];
  const which = missing.length > 0 && missing.length <= NAMED_MISSING_MAX ? `; ${holesList(missing)} ${missing.length === 1 ? 'is' : 'are'} missing` : '';
  return `${n} of 18 holes recorded${which}.${recap ? ` ${recap} to see them.` : ''}`;
}


/** To par in words, for a screen reader: "2 under par", "even par", "1 over par"; null when it isn't known. */
export function toParWords(toPar: number | null): string | null {
  if (toPar == null) return null;
  if (toPar === 0) return 'even par';
  return `${Math.abs(toPar)} ${toPar < 0 ? 'under' : 'over'} par`;
}

/**
 * HOME-9 (owner pick A, 3 Dec 2026): what the round pager's one live region says after a page, so VoiceOver hears which
 * round is showing, not only "2 of 3": "Sofia Alvarez, 70, 2 under par, Oakmont CC, Monday, October 12. Round 2 of 3."
 * The player's name only on a coach's card; the day in full (no abbreviations); no tees, to keep it one sentence.
 */
/** "Monday, October 12": a round's day in full, for a screen reader (no abbreviations). */
export function fullDay(date: string): string {
  const p = Object.fromEntries(partsWith(new Date(`${date.slice(0, 10)}T12:00:00Z`), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.month} ${p.day}`;
}

export function roundSaid(r: Pick<ChLatestRound, 'playerName' | 'score' | 'toPar' | 'course' | 'date'>, at: number, count: number, name: boolean): string {
  const day = r.date ? fullDay(r.date) : null;
  const parts = [name ? r.playerName : null, String(r.score), toParWords(r.toPar), r.course ?? null, day].filter((p): p is string => !!p);
  return `${parts.join(', ')}. Round ${at + 1} of ${count}.`;
}

/**
 * HOME-8: how many more of the team's rounds were posted this week than the card pages through. `roundsThisWeek` is This
 * week's own count (HOME-P-14); the card's rounds dated inside the week are taken off it. Zero or less, or no count: null.
 */
export function moreThisWeek(roundsThisWeek: number | null | undefined, shown: ReadonlyArray<Pick<ChLatestRound, 'date'>>, week: { from: string; to: string } | null): number | null {
  if (roundsThisWeek == null || !week) return null;
  const inWeek = shown.filter((r) => !!r.date && r.date.slice(0, 10) >= week.from && r.date.slice(0, 10) <= week.to).length;
  const more = roundsThisWeek - inWeek;
  return more > 0 ? more : null;
}
