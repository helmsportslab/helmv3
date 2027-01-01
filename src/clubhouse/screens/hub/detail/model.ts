/**
 * The figures behind Team Hub's detail widgets, worked out only from what the page already loaded. A list that did not
 * load is null and its figure is left out: nothing here turns "unknown" into "none".
 */
import type { ChHubAnnouncement, ChHubDay, ChHubLedgerRow, ChHubRsvp, ChHubTrip, ChHubWeekEvent, ChRsvp, ChTeamHub } from '../../../data/hub';
import type { ChHubRound } from '../../../data/hub-rounds-shape';
import { formatSigned, formatToPar, initials } from '../../../lib/format';
import { shortName } from '../../../lib/names';
import { plural } from '../../../lib/plural';
import { ledgerSorted, owedBy, lateBy } from '../hub-summary';

// ── Recent rounds against par ───────────────────────────────────────────────

export interface ParBar {
  id: string;
  toPar: number;
  /** "+5", "E", "−2". */
  label: string;
  /** Under the bar: whose round (coach) or the day it was played, "10/14" (player). */
  tag: string;
  /** The bar's height as a share of the plot. */
  size: number;
  newest: boolean;
}

export interface ParSpread {
  /** Oldest first, so the newest is at the right. */
  bars: ParBar[];
  /** Where par sits, as a share of the plot from its foot. */
  par: number;
  average: string;
  under: number;
  /** Greens hit of greens possible over the rounds that recorded them, as a whole percent. */
  greens: number | null;
}

/** The most rounds drawn: a bar still has room for its figure. */
export const SPREAD_MAX = 8;
/** Fewer than this is not a run of scores. */
export const SPREAD_MIN = 3;

/** The newest 18-hole rounds against par. Nines are left out: a nine's score to par can't stand beside an eighteen's. */
export function parSpread(rows: readonly ChHubRound[], coach: boolean): ParSpread | null {
  const full = rows.filter((r) => r.holes === 18 && r.toPar != null).slice(0, SPREAD_MAX);
  if (full.length < SPREAD_MIN) return null;
  const scores = full.map((r) => r.toPar!);
  const top = Math.max(0, ...scores);
  const best = Math.max(0, ...scores.map((s) => -s));
  const range = top + best || 1;
  const greens = full.reduce((g, r) => (r.greens ? { hit: g.hit + r.greens.hit, of: g.of + r.greens.of } : g), { hit: 0, of: 0 });
  return {
    bars: full
      .map((r, i) => ({
        id: r.id,
        toPar: r.toPar!,
        label: formatToPar(r.toPar!),
        tag: coach ? initials(r.player) : `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8, 10))}`,
        size: Math.abs(r.toPar!) / range,
        newest: i === 0,
      }))
      .reverse(),
    par: top / range,
    average: averageToPar(scores),
    under: scores.filter((s) => s < 0).length,
    greens: greens.of ? Math.round((greens.hit / greens.of) * 100) : null,
  };
}

/** "+2.6", "−0.4", or "E" when the average rounds to par. */
function averageToPar(scores: readonly number[]): string {
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return Math.abs(mean) < 0.05 ? 'E' : formatSigned(mean, 1);
}

/** Who has no scoring round in 14 days (practice is left out, as Home and Roster count it); null when the rounds did not load. */
export function quietPlayers(pulse: ChTeamHub['pulse']): { quiet: string[]; active: number; players: number } | null {
  if (!pulse?.players || !pulse.byPlayer) return null;
  return { quiet: pulse.byPlayer.filter((p) => !p.recent).map((p) => p.name), active: pulse.active14, players: pulse.players };
}

// ── Waiting on (coach) ──────────────────────────────────────────────────────

export type OwedKind = 'event' | 'post' | 'task';
export interface OwedItem {
  kind: OwedKind;
  id: string;
  title: string;
  late: boolean;
}
export interface OwedBy {
  id: string;
  name: string;
  items: OwedItem[];
  late: number;
  /** "1 reply · 2 tasks, 1 late". */
  line: string;
}

export interface Waiting {
  rows: OwedBy[];
  /** Players with nothing open. */
  clear: number;
  players: number;
  /** The lists that did not load, so "nothing open" can't be claimed. */
  missing: string[];
}

/** Everyone with something open, most first. Null with no roster to read it for. */
export function waitingOn(ledger: readonly ChHubLedgerRow[] | undefined, only?: readonly string[] | null): Waiting | null {
  const among = only ? new Set(only) : null;
  const rows = (ledger ?? []).filter((r) => !among || among.has(r.id));
  if (!rows.length) return null;
  const missing = [rows.some((r) => !r.replies) && 'replies', rows.some((r) => !r.posts) && 'sign offs', rows.some((r) => !r.tasks) && 'tasks'].filter((x): x is string => !!x);
  const owing = ledgerSorted(rows, 'owed')
    .filter((r) => owedBy(r) > 0)
    .map((r) => ({ id: r.id, name: r.name, items: itemsOf(r), late: lateBy(r), line: owedLine(r) }));
  return { rows: owing, clear: rows.length - owing.length, players: rows.length, missing };
}

function itemsOf(r: ChHubLedgerRow): OwedItem[] {
  const tasks = (r.tasks ?? []).map((t) => ({ kind: 'task' as const, ...t }));
  return [
    ...tasks.filter((t) => t.late),
    ...(r.posts ?? []).map((p) => ({ kind: 'post' as const, ...p, late: false })),
    ...(r.replies ?? []).map((e) => ({ kind: 'event' as const, ...e, late: false })),
    ...tasks.filter((t) => !t.late),
  ];
}

function owedLine(r: ChHubLedgerRow): string {
  const late = lateBy(r);
  const tasks = r.tasks?.length ? `${plural(r.tasks.length, 'task')}${late ? `, ${late} late` : ''}` : null;
  return [tasks, r.posts?.length ? `${plural(r.posts.length, 'post')} to sign` : null, r.replies?.length ? `${plural(r.replies.length, 'event')} to accept` : null].filter(Boolean).join(' · ');
}

/** How many of those asked have not accepted: no answer yet, or an older Maybe or Can't (owner, 2026-12-03). Null when nobody was asked. */
export function notAcceptedCount(c: ChHubRsvp['counts'] | undefined): number | null {
  if (!c) return null;
  const not = c.maybe + c.no + c.none;
  return not + c.going ? not : null;
}

// ── Also waiting on you (player) ────────────────────────────────────────────

/**
 * The replies and posts that were open when the page loaded. An answer given this visit keeps its row, which then shows the
 * answer, so nothing jumps from under a finger; `left` counts what is still open.
 */
export function alsoWaiting(i: {
  rsvps: readonly ChHubRsvp[];
  replies: ReadonlyMap<string, ChRsvp>;
  anns: readonly ChHubAnnouncement[];
  isAcked: (a: ChHubAnnouncement) => boolean;
}): { events: ChHubRsvp[]; posts: ChHubAnnouncement[]; eventsLeft: number; postsLeft: number } {
  const events = i.rsvps.filter((r) => (r.mine ?? 'pending') === 'pending');
  const posts = i.anns.filter((a) => a.needAck && !a.acked);
  return {
    events,
    posts,
    eventsLeft: events.filter((r) => (i.replies.get(r.eventId) ?? 'pending') === 'pending').length,
    postsLeft: posts.filter((a) => !i.isAcked(a)).length,
  };
}

/** "2 events to accept · 1 post to sign"; null when nothing is open. */
export function alsoLine(w: { eventsLeft: number; postsLeft: number }): string | null {
  const line = [w.eventsLeft ? `${plural(w.eventsLeft, 'event')} to accept` : null, w.postsLeft ? `${plural(w.postsLeft, 'post')} to sign` : null].filter(Boolean).join(' · ');
  return line || null;
}

// ── Files and dates ─────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

/** A file added or changed in the last 7 days, by the team's own today. */
export function isNewFile(at: string | null | undefined, today: string | undefined): boolean {
  if (!at || !today) return false;
  const days = (Date.parse(`${today}T23:59:59Z`) - Date.parse(at)) / DAY_MS;
  return days >= -1 && days < 7;
}

/** What the travelers of a trip still to come have open; null once it has left, or when its travelers did not load. */
export function tripWaiting(ledger: readonly ChHubLedgerRow[] | undefined, t: ChHubTrip): Waiting | null {
  if (t.phase === 'past' || t.phase === 'away') return null;
  if (t.wholeTeam) return waitingOn(ledger);
  return t.travelerIds?.length ? waitingOn(ledger, t.travelerIds) : null;
}

/** What is open, when it is the same kind for everyone. */
const OPEN_WORDS = { task: 'a task open', post: 'a post to sign', event: 'an event to accept' } as const;

/** "2 of 6 travelers have something open", or that none do; null when a list is missing, since the count would be short. */
export function waitingLine(w: Waiting | null, one: string): string | null {
  if (!w || w.missing.length) return null;
  const n = w.rows.length;
  if (!n) return `${w.players === 1 ? '' : 'All '}${plural(w.players, one)} clear`;
  const kinds = new Set(w.rows.flatMap((r) => r.items.map((i) => i.kind)));
  const what = kinds.size === 1 ? OPEN_WORDS[[...kinds][0]!] : 'something open';
  return `${n} of ${plural(w.players, one)} ${n === 1 ? 'has' : 'have'} ${what}`;
}

/** "Theo L., Mia R. and 2 more". */
export function namesLine(names: readonly string[], max = 2): string {
  const shown = names.slice(0, max).map(shortName);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : (shown[0] ?? '');
}

/** The events after the one the week tile leads with, soonest first. */
export function eventsAfterNext(days: readonly ChHubDay[], max = 2): Array<{ day: ChHubDay; event: ChHubWeekEvent }> {
  return days
    .flatMap((day) => day.events.filter((e) => e.phase !== 'over').map((event) => ({ day, event })))
    .slice(1, 1 + max);
}
