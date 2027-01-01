import type { ChCoachQueue, ChHomeDay, ChHomeDayEvent, ChLatestRound, ChNewestDay } from '../../data/home';
import type { ChPlayerAsks } from '../../data/player-home';
import type { ChPlayerHome } from '../../data/player-home';
import { weekdayMonthDay } from '../../lib/dates';
import { formatSigned, toParWords } from '../../lib/format';
import { changeSe, deltaWords, halvesTone, type DeltaTone } from '../../lib/stats-signal';
import { PAGE_FAILED_LINE } from '../../lib/route-error';
import { rebuiltHref } from '../../shell/nav';
import { queueParts, type ChQueuePart } from './CoachQueue';
import { askNote, asksParts, firstAsk } from './asks-parts';
import { eventEnd } from './event-links';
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
  game: { what: 'The team’s game', reassure: PAGE_FAILED_LINE, part: 'the team’s game' },
  players: { what: 'Players', reassure: PAGE_FAILED_LINE, part: 'players' },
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

/** The seven days of the week tile, from the loader's days: the letter, and how much is on. */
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

/** "Oct 12 to 18", "Sep 28 to Oct 4": the week's own dates, for the title row. */
export function weekRange(from: string, to: string): string {
  const md = (d: string) => weekdayMonthDay(d).split(', ')[1]!;
  const [a, b] = [md(from), md(to)];
  return `${a} to ${a.split(' ')[0] === b.split(' ')[0] ? b.split(' ')[1] : b}`;
}

export interface WeekUpcoming {
  id: string;
  /** YYYY-MM-DD: the day it is on (the first of this week's days still ahead, for a longer one). */
  date: string;
  /** "Today", "Tomorrow" or "Fri". */
  day: string;
  today: boolean;
  /** "3:30 PM", "Until 1:00 AM", "All day", or "On the road" for a trip. */
  time: string;
  title: string;
  type: ChHomeDayEvent['type'];
  /** A trip with no event of its own: it opens in Travel, not the calendar. */
  tripId?: string;
}

/** An event a day holds that is already over: its end has passed (an hour after it starts when none is saved, as Up next has it), or the day has. */
export const eventOver = (e: Pick<ChHomeDayEvent, 'startIso' | 'endIso'>, day: Pick<ChHomeDay, 'date'>, today: string | null, now: Date | null): boolean =>
  (!!today && day.date < today) || (day.date === today && !!e.startIso && !!now && eventEnd({ startIso: e.startIso, endIso: e.endIso }) <= now.getTime());

/**
 * What is still ahead this week, trips too, once each and in order, without the event Up next already carries (`skip`): the phone's list under
 * the seven days. Days with no named events (an older read) give nothing; the strip still says how many they hold.
 */
export function weekAhead(days: readonly ChHomeDay[], now: Date | null, skip: string | null = null): WeekUpcoming[] {
  const at = days.findIndex((d) => d.isToday);
  const today = at < 0 ? null : days[at]!.date;
  const seen = new Set<string>(skip ? [skip] : []);
  return days.flatMap((d, i) => {
    if (at >= 0 && i < at) return [];
    const when = { date: d.date, day: i === at ? 'Today' : at >= 0 && i === at + 1 ? 'Tomorrow' : d.weekday.slice(0, 3), today: i === at };
    const trip = d.trip && d.tripId && !seen.has(`trip-${d.tripId}`) ? [{ ...when, id: `trip-${d.tripId}`, time: 'On the road', title: d.trip, type: 'travel' as const, tripId: d.tripId }] : [];
    const events = (d.events ?? []).filter((e) => !seen.has(e.id) && !eventOver(e, d, today, now)).map((e) => ({ ...when, id: e.id, time: e.timeLabel, title: e.title, type: e.type }));
    const rows: WeekUpcoming[] = [...trip, ...events];
    for (const r of rows) seen.add(r.id);
    return rows;
  });
}

/* ── Waiting on you / From your coach ── */

/** One kind of thing that waits on a coach, as the card lists it: clear kinds and unread ones are said too. */
export interface QueueRow {
  key: 'joins' | 'replies' | 'tasks' | 'posts' | 'close';
  label: string;
  /** Null when it didn't load: never a zero. */
  count: number | null;
  /** "3 events", "Fall Qualifier": where the count is. */
  sub?: string;
  href: string | null;
}

/** The coach's five kinds in one fixed order, so a kind is always found in the same place. */
export function coachQueueRows(queue: ChCoachQueue | null | undefined): QueueRow[] {
  if (!queue) return [];
  const { parts } = queueParts(queue);
  const of = (key: string) => parts.find((p) => p.key === key);
  const closing = queue.endedQualifiers;
  const row = (key: QueueRow['key'], label: string, count: number | null, part = of(key)): QueueRow => ({ key, label, count, ...(part?.sub ? { sub: part.sub } : {}), href: part?.href ?? null });
  return [
    row('replies', 'Not accepted', queue.replies ? queue.replies.missing : null),
    row('joins', 'Join requests', queue.joinRequests),
    row('tasks', 'Tasks overdue', queue.overdueTasks),
    row('posts', 'Posts not acknowledged', queue.unackedPosts),
    // Absent is an older fixture, not a failure.
    ...(closing === undefined
      ? []
      : [{ ...row('close', 'Qualifiers to close', closing === null ? null : closing.length, parts.find((p) => p.key.startsWith('close-'))), ...(closing?.length ? { sub: closing.map((q) => q.name).join(', '), ...(closing.length > 1 ? { href: rebuiltHref('/golf/dashboard/qualifiers', 'coach') } : {}) } : {}) }]),
  ];
}

export interface QueueKind {
  key: string;
  count: number;
  /** "3 not accepted": the words the tile's line and the sheet's row say. */
  text: string;
  href: string | null;
  title?: string;
  sub?: string;
  /** The events behind "not accepted", for the sheet. */
  events?: ChQueuePart['events'];
}

export interface QueueTileModel {
  total: number;
  /** Largest kind first. */
  kinds: QueueKind[];
  /** One entry per dot, the kind it stands for; at most DOT_MAX. */
  dots: string[];
  /** The largest kind's words, or null with nothing waiting. */
  line: string | null;
  /** The player's card names the ask to answer first, what it wants and by when, and how many more there are, in place of `line`. */
  first?: { title: string; note: string; more: number };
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
  const kinds = sortKinds(parts.map((p) => ({ key: p.key, count: p.count, text: p.text, href: p.href, title: p.title, sub: p.sub, events: p.events })));
  return { total: kinds.reduce((s, k) => s + k.count, 0), kinds, dots: queueDots(kinds), line: kinds[0]?.text ?? null, partial: failed && !allNull, failed: allNull };
}

/** The player's From your coach, from `asksParts` (rsvps, acks, tasks), naming the ask to answer first when the asks themselves loaded. */
export function playerAsksTile(asks: ChPlayerAsks | null | undefined, error: boolean, today: string | null = null): QueueTileModel {
  if (error) return { total: 0, kinds: [], dots: [], line: null, partial: false, failed: true };
  if (!asks) return { total: 0, kinds: [], dots: [], line: null, partial: false, failed: false };
  const words = asksParts(asks);
  const counts = [asks.rsvps ?? 0, asks.acks ?? 0, asks.tasksDue ?? 0].filter((n) => n > 0);
  const keys = [asks.rsvps ? 'rsvps' : null, asks.acks ? 'acks' : null, asks.tasksDue ? 'tasks' : null].filter((k): k is string => !!k);
  const kinds = sortKinds(words.map((text, i) => ({ key: keys[i]!, count: counts[i]!, text, href: null })));
  const total = kinds.reduce((s, k) => s + k.count, 0);
  const lead = asks.first ?? firstAsk(asks.items ?? [], today);
  return {
    total,
    kinds,
    dots: queueDots(kinds),
    line: kinds[0]?.text ?? null,
    ...(lead ? { first: { title: lead.title, note: askNote(lead, today), more: total - 1 } } : {}),
    partial: false,
    failed: false,
  };
}

/* ── Recent rounds ── */

export interface RoundsTileModel {
  newest: ChLatestRound | null;
  /** The two compact rows under the newest round. */
  compact: ChLatestRound[];
  /** "7 on Tue, Dec 15" in the title row: every round of the newest day, when the rows can't show them all; null otherwise. */
  dayTotal: string | null;
}

/**
 * The newest round in full, two compact rows, and how many rounds the newest day holds when it holds more than the rows show
 * (HOME-C8): a tournament day posts more than three, and three rows alone read as all there were.
 */
export function roundsTile(rounds: readonly ChLatestRound[], newestDay: ChNewestDay | null = null): RoundsTileModel {
  const shown = rounds.slice(0, 3);
  const [newest = null, ...compact] = shown;
  const drawn = newestDay ? shown.filter((r) => r.date?.slice(0, 10) === newestDay.date).length : 0;
  return { newest, compact, dayTotal: newestDay && newestDay.count > drawn ? `${newestDay.count} on ${weekdayMonthDay(newestDay.date)}` : null };
}

/** "9 holes, 8 over": the holes when not 18, then to par; null with neither. */
export function scoreNote(r: Pick<ChLatestRound, 'holesPlayed' | 'toPar'>): string | null {
  return [r.holesPlayed ? `${r.holesPlayed} holes` : null, r.toPar == null ? null : toParWords(r.toPar, { short: true })].filter(Boolean).join(', ') || null;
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
