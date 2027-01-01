import type { WhatsNewItem, WhatsNewType } from '@/app/golf/actions/whats-new';
import { formatWith, isoDay, weekdayShortUtc } from '../lib/dates';
import { readAreaOf, type ChReadArea } from './coachhelm-classify';
import { strokesAtStake } from './coachhelm-strokes';

/**
 * What's new for a coach: the team's CoachHelm activity of the past seven days (insights detected, matured and resolved,
 * patterns the coach validated, focus areas started and finished), laid out for the page. The pure steps live apart from
 * the loader (data/whats-new.ts) so the preview and the tests use the code the page does. Every day label and time is
 * worked out here, on the server, in the team's zone: the client formats nothing, so the first paint cannot disagree with
 * hydration (the Fairway feed threw React #418 on exactly that).
 */

/** What happened, for the week's tally. */
export type ChWhatsNewStep = 'new' | 'matured' | 'resolved' | 'pattern' | 'started' | 'finished';

export type ChWhatsNewKind = 'insights' | 'patterns' | 'focus';

/** What can fail while the rest loads: a kind of update, or the players' names. */
export type ChWhatsNewPart = ChWhatsNewKind | 'names';

export interface ChWhatsNewItem {
  /** Unique in the feed: the event's type and the thing it is about. */
  key: string;
  kind: ChWhatsNewKind;
  /** "Insight resolved", "New focus area". */
  what: string;
  step: ChWhatsNewStep;
  /** An insight's part of the game, when it has one. */
  area?: ChReadArea;
  /** What closing an open insight is worth, in strokes a round ("1.7"). Only a real estimate, never a zero or a rough guess. */
  worth?: string;
  /** An insight still waiting on someone: a finding nobody has resolved or acknowledged. */
  open?: true;
  /** CoachHelm marked the insight high or urgent. */
  pressing?: true;
  /** The two outcomes that are good news (an insight resolved, a focus area finished), set in the green ink. */
  good: boolean;
  /** When it happened, ISO. */
  at: string;
  /** "3:42 PM", in the team's zone. */
  time: string;
  playerId: string;
  /** The insight this row is about: the row opens it. Left out for a pattern or a focus area. */
  insightId?: string;
  player: string;
  title: string;
  /** The insight's or focus area's own words, trimmed to a short passage; null when there are none. */
  detail: string | null;
  /** The player is no longer on this coach's team: their pages would only say so, so the row links nowhere. */
  offTeam?: true;
}

/** Each finding's open read today: its own id, or the card it was joined into. One with no open read is not here. */
export type ChWhatsNewReads = Record<string, string>;

export interface ChWhatsNewDay {
  /** yyyy-mm-dd in the team's zone. */
  key: string;
  /** "Today", "Yesterday", "Mon, Oct 19". */
  label: string;
  items: ChWhatsNewItem[];
}

/** One bar of the week: every calendar day the window reaches, oldest first, a day with nothing in it included. */
export interface ChWhatsNewBar {
  key: string;
  /** "Thu". */
  short: string;
  /** "Today", "Yesterday", "Mon, Oct 19". */
  label: string;
  count: number;
  today: boolean;
}

/** A focus area still open on the team. */
export interface ChWhatsNewFocus {
  id: string;
  playerId: string;
  player: string;
  title: string;
  /** "Started today", "Day 12", "Waiting for an answer since Dec 28". */
  since: string;
  /** "Check by Jan 9", "Check was due Jan 3"; null with no date set. */
  check: string | null;
  /** The check date has passed. */
  due: boolean;
  /** The player has not answered yet. */
  waiting: boolean;
  /** How much of the time to its check date has run, 0 to 1; null with no date, or no answer yet. */
  ran: number | null;
}

/** What the page reads beside the week: what is still open, and who is on the team. A part that failed is null. */
export interface ChWhatsNewSide {
  focus: { open: ChWhatsNewFocus[]; /** The insights a focus area was already made from. */ madeFrom: string[]; /** The insights whose focus area the player said no to. */ declined: string[] } | null;
  roster: number | null;
}

export interface ChWhatsNew {
  /** The feed did not load: nothing below is a finding. */
  error: boolean;
  /** One category came back at its row ceiling, so older events in the week may be missing. */
  truncated: boolean;
  days: ChWhatsNewDay[];
  week: ChWhatsNewBar[];
  /** Left out where only the week was read (a failed page, the no-team page). */
  side?: ChWhatsNewSide;
  total: number;
  counts: Record<'all' | ChWhatsNewKind, number>;
  /** The newest event, ISO; null when there are none. */
  newestAt: string | null;
  /**
   * The kinds whose read failed while the rest loaded (GAP-S-02): the page draws what loaded with one notice naming
   * what didn't, and an empty week is never claimed while any kind failed.
   */
  failed: ChWhatsNewPart[];
  /** The coach has no active team: NoTeam, not "Nothing new this week" (GAP-S-36). */
  noTeam: boolean;
}

const KIND: Record<WhatsNewType, { kind: ChWhatsNewKind; step: ChWhatsNewStep; what: string; good: boolean }> = {
  insight_resolved: { kind: 'insights', step: 'resolved', what: 'Insight resolved', good: true },
  insight_matured: { kind: 'insights', step: 'matured', what: 'Insight matured', good: false },
  insight_detected: { kind: 'insights', step: 'new', what: 'New insight', good: false },
  pattern_validated: { kind: 'patterns', step: 'pattern', what: 'Pattern validated', good: false },
  focus_area_created: { kind: 'focus', step: 'started', what: 'New focus area', good: false },
  focus_area_completed: { kind: 'focus', step: 'finished', what: 'Focus area completed', good: true },
};

/** Outcomes a coach records on a finished focus area that are not good news. */
const NOT_BETTER: ReadonlySet<string> = new Set(['no_change', 'worsened']);

/** The longest passage a row shows; the rest is the player's page. */
const DETAIL_MAX = 220;

/** The zone to read the week in when the team has set none (the shell's own default). */
export const WHATS_NEW_DEFAULT_ZONE = 'America/New_York';

function validZone(zone: string | null | undefined): string {
  if (!zone) return WHATS_NEW_DEFAULT_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    // A stored name Intl doesn't know: read the week in the default zone, nothing failed.
    return WHATS_NEW_DEFAULT_ZONE;
  }
}

const dayKey = (ms: number, zone: string) => isoDay(ms, zone);

/** One calendar day before `key`, by date arithmetic alone. */
function previousDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
}

function dayLabel(key: string, today: string): string {
  if (key === today) return 'Today';
  if (key === previousDay(today)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${key}T12:00:00Z`));
}

/** A passage cut at a word, with an ellipsis, and nothing for blank text. */
export function passage(text: string | null | undefined): string | null {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (t.length <= DETAIL_MAX) return t;
  const cut = t.slice(0, DETAIL_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), DETAIL_MAX - 30)).trimEnd()}…`;
}

/** The seven days up to today, and the part-day before them when something in the window fell on it. */
function weekOf(days: readonly ChWhatsNewDay[], today: string): ChWhatsNewBar[] {
  const keys = [today];
  while (keys.length < 7) keys.unshift(previousDay(keys[0]!));
  const before = previousDay(keys[0]!);
  if (days.some((d) => d.key === before)) keys.unshift(before);
  return keys.map((key) => ({ key, short: weekdayShortUtc(`${key}T12:00:00Z`), label: dayLabel(key, today), count: days.find((d) => d.key === key)?.items.length ?? 0, today: key === today }));
}

/** One of the team's focus areas, as it is stored. */
export interface ChWhatsNewFocusRow {
  id: string;
  player_id: string | null;
  title: string;
  status: string | null;
  created_at: string | null;
  started_at: string | null;
  target_date: string | null;
  from_insight_id: string | null;
}

const monthDay = (day: string) => formatWith(new Date(`${day}T12:00:00Z`), { timeZone: 'UTC', month: 'short', day: 'numeric' });

/**
 * The focus areas still open, the ones that want the coach first: a check date that has passed, then the longest running, then
 * those the player has not answered. `names` are the players on the team now; an area of anyone else is left out.
 */
export function openFocus(rows: readonly ChWhatsNewFocusRow[], names: ReadonlyMap<string, string>, opts: { nowMs: number; zone?: string | null }): ChWhatsNewFocus[] {
  const zone = validZone(opts.zone);
  const today = dayKey(opts.nowMs, zone);
  const days = (from: string) => Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
  const shaped = rows.flatMap((r) => {
    const player = r.player_id ? names.get(r.player_id) : undefined;
    const at = Date.parse(r.started_at ?? r.created_at ?? '');
    if (!r.player_id || !player || !Number.isFinite(at)) return [];
    const waiting = r.status === 'proposed';
    const from = dayKey(at, zone);
    const age = days(from);
    const target = r.target_date?.slice(0, 10) ?? null;
    const due = !waiting && target != null && target < today;
    const since = waiting ? (age < 1 ? 'Sent today, no answer yet' : `No answer since ${monthDay(from)}`) : age < 1 ? 'Started today' : `Day ${age + 1}`;
    const check = waiting || !target ? null : due ? `Check was due ${monthDay(target)}` : target === today ? 'Check today' : `Check by ${monthDay(target)}`;
    const length = target ? Math.round((Date.parse(`${target}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) : 0;
    const ran = check && length > 0 ? Math.min(1, age / length) : null;
    return [{ age, row: { id: r.id, playerId: r.player_id, player, title: r.title, since, check, due, waiting, ran } }];
  });
  const rank = (f: ChWhatsNewFocus) => (f.due ? 0 : f.waiting ? 2 : 1);
  return shaped.sort((a, b) => rank(a.row) - rank(b.row) || b.age - a.age || a.row.id.localeCompare(b.row.id)).map((s) => s.row);
}

/**
 * The week's insights still waiting on someone, each once (its newest event), newest first. What resolved or was acknowledged since,
 * a strength, and anything about a player who left are none of these, so the cards and the list they filter agree.
 */
export function openInsights(days: readonly ChWhatsNewDay[]): Array<ChWhatsNewItem & { day: string }> {
  const seen = new Set<string>();
  return days.flatMap((d) => d.items.flatMap((i) => (i.open && !i.offTeam && i.insightId && !seen.has(i.insightId) && seen.add(i.insightId) ? [{ ...i, day: d.label }] : [])));
}

/**
 * Where to start: the week's open insights, one for each player, the one worth the most strokes first. One that already has a focus area, or
 * whose focus area the player declined, has had the coach's answer and is left out. With no estimate it goes by CoachHelm's priority, then the newest.
 */
export function startHere(data: Pick<ChWhatsNew, 'days' | 'side'>): Array<ChWhatsNewItem & { day: string }> {
  const settled = new Set([...(data.side?.focus?.madeFrom ?? []), ...(data.side?.focus?.declined ?? [])]);
  const order = openInsights(data.days).filter((i) => !settled.has(i.insightId!)).sort((a, b) => Number(b.worth ?? 0) - Number(a.worth ?? 0) || Number(b.pressing ?? 0) - Number(a.pressing ?? 0) || (a.at < b.at ? 1 : -1));
  const seen = new Set<string>();
  return order.filter((i) => !seen.has(i.playerId) && seen.add(i.playerId));
}

/** The week's players, the one with most news first, each with their newest. */
export function playersOf(days: readonly ChWhatsNewDay[]): Array<{ id: string; name: string; count: number; newest: ChWhatsNewItem }> {
  const by = new Map<string, { id: string; name: string; count: number; newest: ChWhatsNewItem }>();
  for (const i of days.flatMap((d) => d.items)) {
    if (i.offTeam) continue;
    const p = by.get(i.playerId);
    if (p) p.count += 1;
    else by.set(i.playerId, { id: i.playerId, name: i.player, count: 1, newest: i });
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

/** The week's open insights by part of the game, the most first, with the players they are about. */
export function areasOf(days: readonly ChWhatsNewDay[]): Array<{ area: ChReadArea; count: number; players: string[] }> {
  const by = new Map<ChReadArea, { area: ChReadArea; count: number; players: Map<string, string> }>();
  for (const i of openInsights(days)) {
    if (!i.area) continue;
    const a = by.get(i.area) ?? { area: i.area, count: 0, players: new Map<string, string>() };
    a.count += 1;
    a.players.set(i.playerId, i.player);
    by.set(i.area, a);
  }
  return [...by.values()].map((a) => ({ ...a, players: [...a.players.values()] })).sort((a, b) => b.count - a.count);
}

/** The feed as the page draws it: newest first, grouped by the team's calendar day. `nowMs` is the server's clock; `team` the players on the coach's team now, left out when it didn't read. */
export function toWhatsNew(items: readonly WhatsNewItem[], opts: { nowMs: number; zone?: string | null; truncated?: boolean; failed?: readonly ChWhatsNewPart[]; team?: ReadonlySet<string> | null }): ChWhatsNew {
  const zone = validZone(opts.zone);
  const today = dayKey(opts.nowMs, zone);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
  const rows: ChWhatsNewItem[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const ms = Date.parse(it.occurredAt);
    if (!Number.isFinite(ms)) continue;
    const meta = KIND[it.type];
    const about = it.insightId ?? it.patternId ?? it.focusAreaId ?? it.playerId;
    const key = `${it.type}:${about}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const open = meta.step !== 'resolved' && it.open === true;
    const area = meta.kind === 'insights' ? readAreaOf(it.category) : null;
    const worth = open ? strokesAtStake(it.impact) : null;
    const extra = { step: meta.step, ...(area ? { area } : {}), ...(worth ? { worth } : {}), ...(open ? { open: true as const } : {}), ...(open && (it.priority === 'high' || it.priority === 'urgent') ? { pressing: true as const } : {}) };
    rows.push({ key, kind: meta.kind, ...extra, what: meta.what, good: meta.good && !NOT_BETTER.has(it.outcome ?? ''), at: it.occurredAt, time: time.format(new Date(ms)), playerId: it.playerId, ...(meta.kind === 'insights' && it.insightId ? { insightId: it.insightId } : {}), player: it.playerName, title: it.title, detail: passage(it.description), ...(opts.team && !opts.team.has(it.playerId) ? { offTeam: true as const } : {}) });
  }
  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.key.localeCompare(b.key)));
  const days: ChWhatsNewDay[] = [];
  for (const r of rows) {
    const k = dayKey(Date.parse(r.at), zone);
    const last = days[days.length - 1];
    if (last && last.key === k) last.items.push(r);
    else days.push({ key: k, label: dayLabel(k, today), items: [r] });
  }
  const count = (kind: ChWhatsNewKind) => rows.filter((r) => r.kind === kind).length;
  return {
    error: false,
    truncated: !!opts.truncated,
    days,
    week: weekOf(days, today),
    total: rows.length,
    counts: { all: rows.length, insights: count('insights'), patterns: count('patterns'), focus: count('focus') },
    newestAt: rows[0]?.at ?? null,
    failed: [...new Set(opts.failed ?? [])],
    noTeam: false,
  };
}

/** A feed that failed to load. */
export const WHATS_NEW_FAILED: ChWhatsNew = { error: true, truncated: false, days: [], week: [], total: 0, counts: { all: 0, insights: 0, patterns: 0, focus: 0 }, newestAt: null, failed: [], noTeam: false };

/** A coach with no active team (GAP-S-36). */
export const WHATS_NEW_NO_TEAM: ChWhatsNew = { ...WHATS_NEW_FAILED, error: false, noTeam: true };
