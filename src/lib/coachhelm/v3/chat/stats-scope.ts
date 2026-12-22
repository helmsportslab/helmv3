/**
 * What a Stats read counts: the window, and the filters the Stats sheet lays over it (a kind of round, a stretch of days).
 *
 * The Clubhouse loaders apply the filter (`ChFilter`, handed over by the route from the `StatsScope` made here), so every figure, place,
 * team average, sample and early-read mark of a filtered read is the one the screen shows with the same filter on. This file only
 * says what was asked, in words a figure can carry: "last 10 tournament rounds". With no filter there is no scope at all, and the
 * read is the one it always was.
 */
import { seasonStartDate } from './season-rule';
import { dayWords, sampleWords } from './reader-kit';
import { STATS_WINDOWS, type StatsScope, type StatsWindow } from './screen-loaders';

export const ROUND_TYPES = ['practice', 'qualifier', 'tournament'] as const;
export type RoundType = (typeof ROUND_TYPES)[number];

/** The windows a Stats read can be asked for: the Stats page's own, and last season (its custom range over last season's days). */
export const READ_WINDOWS = [...STATS_WINDOWS, 'last_season'] as const;
export type ReadWindow = (typeof READ_WINDOWS)[number];

export const WINDOW_WORDS: Record<ReadWindow, string> = { last5: 'last 5 rounds', last10: 'last 10 rounds', last20: 'last 20 rounds', season: 'this season', last_season: 'last season' };

export interface ScopeInput {
  window: ReadWindow;
  round_type?: RoundType;
  /** Days, YYYY-MM-DD. They take the place of the window, as the Stats sheet's custom range does. */
  from?: string;
  to?: string;
}

export interface ReadScope {
  /** The window the loader is asked for. */
  window: StatsWindow;
  /** The filter laid over it; null when nothing was asked beyond the window. */
  scope: StatsScope | null;
  /** The label a figure carries: "last 10 rounds", "last 10 tournament rounds", "tournament rounds last season", "since September 1". */
  words: string;
  /** "over 8 rounds", "over 8 tournament rounds". */
  over: (rounds: number) => string;
  /** "8 rounds", "1 tournament round". */
  count: (rounds: number) => string;
  /** The days it reaches, inside a sentence: "this season", "in the past year", "since September 3". */
  when: string;
  /** The sentence for a window with nothing in it. */
  none: string;
  /** What a filtered read counts, said once at its top; null with no kind of round asked for. */
  only: string | null;
  /** The days start before this season: a team read is then today's roster looking back. */
  past: boolean;
}

/** Last season's days on the team's calendar: August 1 to July 31. */
export function lastSeasonDays(now: Date, timeZone: string): { from: string; to: string } {
  const year = Number(seasonStartDate(now, timeZone).slice(0, 4));
  return { from: `${year - 1}-08-01`, to: `${year}-07-31` };
}

/** A YYYY-MM-DD that is on the calendar. The Stats filter drops a day that is not, which would leave the figures wider than their label. */
export function isDay(v: string): boolean {
  const d = new Date(`${v}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function readScope(input: ScopeInput, timeZone: string, now: Date = new Date()): ReadScope | { error: string } {
  const bad = [input.from, input.to].find((d) => d !== undefined && !isDay(d));
  if (bad !== undefined) return { error: `${bad} is not a day on the calendar.` };
  const last = input.window === 'last_season';
  const asked = !!(input.from || input.to);
  const span: { from?: string; to?: string } = asked ? { from: input.from, to: input.to } : last ? lastSeasonDays(now, timeZone) : {};
  // Two days the wrong way round are read the right way round, as the Stats filter reads them.
  const [from, to] = span.from && span.to && span.from > span.to ? [span.to, span.from] : [span.from, span.to];
  const type = input.round_type;
  const kind = type ? `${type} ` : '';
  const day = (d: string) => dayWords(d, { timeZone, now });
  const days = from && to ? `from ${day(from)} to ${day(to)}` : from ? `since ${day(from)}` : `up to ${day(to ?? '')}`;
  const newest = !asked && !last && input.window !== 'season';
  // Stats looks back a year for a player's newest rounds, so that is as far as "none" can speak for.
  const when = asked ? days : newest ? 'in the past year' : WINDOW_WORDS[input.window];
  const words = newest ? WINDOW_WORDS[input.window].replace(/rounds$/, `${kind}rounds`) : `${type ? `${type} rounds ` : ''}${when}`;
  const scope: StatsScope = { ...(type ? { round_type: type } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) };
  return {
    window: from || to ? 'season' : (input.window as StatsWindow),
    scope: Object.keys(scope).length ? scope : null,
    words,
    over: (n) => sampleWords(n, `${kind}round`),
    count: (n) => `${n} ${kind}${n === 1 ? 'round' : 'rounds'}`,
    when,
    none: `No ${kind}rounds that count ${when}.`,
    only: type ? `Only ${type} rounds are counted here, in every figure, average and place${newest ? `: each player\u2019s newest ${input.window.replace('last', '')} of them` : ''}.` : null,
    past: (from ?? (to ? '' : seasonStartDate(now, timeZone))) < seasonStartDate(now, timeZone),
  };
}

/** A loader's last arguments: the window, and the filter only when there is one, so an unfiltered read asks for exactly what the screen's default does. */
export const loaderArgs = (r: Pick<ReadScope, 'window' | 'scope'>): [window: StatsWindow, scope?: StatsScope] => (r.scope ? [r.window, r.scope] : [r.window]);
