import type { ChCoachQueue, ChHomeDay, ChLatestRound } from '../../data/home';
import type { ChPlayerAsks } from '../../data/player-home';
import type { ChPlayerHome } from '../../data/player-home';
import { formatSigned } from '../../lib/format';
import { changeSe, deltaWords, halvesTone, type DeltaTone } from '../../lib/stats-signal';
import { queueParts } from './CoachQueue';
import { asksParts } from './asks-parts';
import { PLAN_REASSURE } from './todays-plan-model';

/**
 * RD-002: the Tile board's derived copy, kept pure so it is tested without a render. Every sentence is built from loaded
 * rows; a read that failed never becomes a zero or an empty card (the caller says "didn't load" instead).
 */

/** The 17pt line a part of the page names when it fails, for the page's banner ("what's waiting on you, this week's schedule"). */
export const TILE_FAILED = {
  plan: { what: 'Today’s plan', reassure: PLAN_REASSURE, part: 'today’s plan' },
  upnext: { what: 'Up next', reassure: 'Your events are safe.', part: 'up next' },
  scoring: { what: 'Scoring', reassure: 'Your rounds are safe.', part: 'scoring' },
  rounds: { what: 'Recent rounds', reassure: 'Posted rounds are safe.', part: 'recent rounds' },
  week: { what: 'This week’s schedule', reassure: 'Your events are safe.', part: 'this week’s schedule' },
  waiting: { what: 'Waiting on you', reassure: 'Nothing was lost.', part: 'what’s waiting on you' },
} as const;

/* ── This week ── */

export interface WeekDot {
  date: string;
  /** "M".."S" */
  letter: string;
  /** The day's name in words for a screen reader, "Wednesday". */
  name: string;
  today: boolean;
  /** One dot per event, at most three, so a busy day never outgrows its column. */
  dots: number;
  /** A qualifier or tournament that day, or a trip: the dot is ringed. */
  ring: boolean;
  events: number;
}

const FULL_DAY: Record<string, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

/** The seven day letters of the week tile, from the loader's days: letters only, no dates under them (helm-redesigns' call). */
export function weekDots(days: readonly ChHomeDay[]): WeekDot[] {
  return days.map((d) => ({
    date: d.date,
    letter: d.weekday.slice(0, 1).toUpperCase(),
    name: FULL_DAY[d.weekday.slice(0, 3)] ?? d.weekday,
    today: d.isToday,
    dots: Math.min(3, d.eventCount + (d.trip ? 1 : 0)),
    ring: d.hasCompetition || !!d.trip,
    events: d.eventCount,
  }));
}

/** Nothing on this week: no event and no day on the road. */
export const weekIsEmpty = (days: readonly ChHomeDay[]): boolean => days.every((d) => d.eventCount === 0 && !d.trip);

/** The tile's one line: the next notable event ("Fri Qualifier"), or null. */
export const weekLine = (note: { weekday: string; title: string } | null | undefined): string | null => (note ? `${note.weekday.slice(0, 3)} ${note.title}` : null);

/** Longer than the two lines a half-width phone tile holds: the tile then takes the full width, so the event's name is never cut or stacked. */
export const weekLineIsLong = (line: string | null): boolean => (line?.length ?? 0) > 32;

/* ── Waiting on you / From your coach ── */

export interface QueueKind {
  key: string;
  count: number;
  /** "3 not accepted": the words the tile's line and the sheet's row say. */
  text: string;
  href: string | null;
  title?: string;
  sub?: string;
}

export interface QueueTileModel {
  total: number;
  /** Largest kind first. */
  kinds: QueueKind[];
  /** One entry per dot, the kind it stands for; at most DOT_MAX. */
  dots: string[];
  /** The largest kind's words, or null with nothing waiting. */
  line: string | null;
  /** Part of the read didn't load: the total counts the rest, and the tile says "Some items didn’t load". */
  partial: boolean;
  /** Nothing loaded at all: the card failed (the caller draws the failed body, never a 0). */
  failed: boolean;
}

export const DOT_MAX = 12;

/** One dot per item, grouped by kind and the largest kind first; past DOT_MAX each kind keeps a share of the dots (at least one). */
export function queueDots(kinds: ReadonlyArray<{ key: string; count: number }>): string[] {
  const total = kinds.reduce((s, k) => s + k.count, 0);
  if (total <= DOT_MAX) return kinds.flatMap((k) => Array.from({ length: k.count }, () => k.key));
  const shares = kinds.map((k) => ({ key: k.key, n: Math.max(1, Math.round((k.count / total) * DOT_MAX)) }));
  // Rounding can overshoot: take dots back from the largest kind first, keeping one each.
  let over = shares.reduce((s, k) => s + k.n, 0) - DOT_MAX;
  for (let i = 0; over > 0 && i < 64; i++) {
    const big = shares.reduce((a, b) => (b.n > a.n ? b : a));
    if (big.n <= 1) break;
    big.n -= 1;
    over -= 1;
  }
  return shares.flatMap((k) => Array.from({ length: k.n }, () => k.key));
}

const sortKinds = (kinds: QueueKind[]): QueueKind[] => [...kinds].sort((a, b) => b.count - a.count);

/** The coach's Waiting on you, from `queueParts`: the total, the kinds, the dots and the one line. */
export function coachQueueTile(queue: ChCoachQueue | null | undefined): QueueTileModel {
  if (!queue) return { total: 0, kinds: [], dots: [], line: null, partial: false, failed: false };
  const { parts, failed } = queueParts(queue);
  const allNull = queue.joinRequests == null && queue.replies == null && queue.overdueTasks == null && queue.unackedPosts == null && queue.endedQualifiers == null;
  const kinds = sortKinds(parts.map((p) => ({ key: p.key, count: p.count, text: p.text, href: p.href, title: p.title, sub: p.sub })));
  return { total: kinds.reduce((s, k) => s + k.count, 0), kinds, dots: queueDots(kinds), line: kinds[0]?.text ?? null, partial: failed && !allNull, failed: allNull };
}

/** The player's From your coach, from `asksParts` (rsvps, acks, tasks). */
export function playerAsksTile(asks: ChPlayerAsks | null | undefined, error: boolean): QueueTileModel {
  if (error) return { total: 0, kinds: [], dots: [], line: null, partial: false, failed: true };
  if (!asks) return { total: 0, kinds: [], dots: [], line: null, partial: false, failed: false };
  const words = asksParts(asks);
  const counts = [asks.rsvps ?? 0, asks.acks ?? 0, asks.tasksDue ?? 0].filter((n) => n > 0);
  const keys = [asks.rsvps ? 'rsvps' : null, asks.acks ? 'acks' : null, asks.tasksDue ? 'tasks' : null].filter((k): k is string => !!k);
  const kinds = sortKinds(words.map((text, i) => ({ key: keys[i]!, count: counts[i]!, text, href: null })));
  return { total: kinds.reduce((s, k) => s + k.count, 0), kinds, dots: queueDots(kinds), line: kinds[0]?.text ?? null, partial: false, failed: false };
}

/* ── Recent rounds ── */

export interface RoundsTileModel {
  newest: ChLatestRound | null;
  /** The two compact rows under the newest round. */
  compact: ChLatestRound[];
  /** "11 more" in the title row: the week's rounds past the three drawn, or the held rounds past them. */
  more: number;
}

/**
 * The newest round in full, two compact rows, and how many more there are. `weekTotal` is This week's own count of rounds
 * (`roundsThisWeek`): when it is larger than the rounds the page holds, "more" says the difference too (HOME-8).
 */
export function roundsTile(rounds: readonly ChLatestRound[], weekTotal: number | null = null): RoundsTileModel {
  const [newest = null, ...rest] = rounds;
  const compact = rest.slice(0, 2);
  const held = Math.max(0, rounds.length - 3);
  const weekMore = weekTotal != null ? Math.max(0, weekTotal - 3) : 0;
  return { newest, compact, more: Math.max(held, weekMore) };
}

/* ── Scoring (player) ── */

/** The window the player's Scoring card reads: their newest ten 18-hole rounds, against the ten before (as Stats' default does). */
export const SCORING_WINDOW = 10;

/** The par every round in the window was played to, or null when they differ (a par line would be wrong for some). */
export function commonPar(points: ReadonlyArray<{ par: number | null }>): number | null {
  const pars = points.map((p) => p.par).filter((v): v is number => v != null);
  return pars.length > 0 && pars.length === points.length && pars.every((v) => v === pars[0]) ? pars[0]! : null;
}

/** The average's change against the rounds before, signed only when it clears its standard error ("−0.8 · Better than previous 10"). */
export function averageVerdict(delta: number, tone: DeltaTone, previous: number): string {
  const words = deltaWords(delta, tone, `vs previous ${previous}`);
  return tone === '' ? words : `${formatSigned(delta)} · ${words}`;
}

export interface PlayerScoringModel {
  avg: number | null;
  /** The one verdict line; null while there is no earlier window to set it against. */
  verdict: string | null;
  points: Array<{ value: number; label: string }>;
  par: number | null;
}

/** The player's Scoring card, from `scoring.points`: the code PlayerGame's Scoring used, moved here so the verdict is said in one place. */
export function playerScoring(points: ChPlayerHome['scoring']['points'], n = SCORING_WINDOW): PlayerScoringModel {
  const shown = points.slice(-n);
  const before = points.slice(-2 * n, -n);
  const mean = shown.length ? shown.reduce((a, p) => a + p.score, 0) / shown.length : null;
  const prev = before.length >= Math.min(n, 3) && before.length ? before.reduce((a, p) => a + p.score, 0) / before.length : null;
  const delta = mean != null && prev != null ? mean - prev : null;
  // A change that prints as 0.0 is neither a gain nor a loss, however tightly it is measured (F-54).
  const tone = delta == null ? '' : halvesTone({ delta, se: changeSe(shown.map((p) => p.score), before.map((p) => p.score), 'score') }, true);
  return {
    avg: mean,
    verdict: delta == null ? null : averageVerdict(delta, tone, before.length),
    points: shown.map((p) => ({ value: p.score, label: p.label })),
    par: commonPar(shown),
  };
}
