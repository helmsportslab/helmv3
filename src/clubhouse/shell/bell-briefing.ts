import type { NotificationCategoryId, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { isUnread, unreadIn } from '@/app/golf/actions/unified-notifications-model';
import { DELIVERY_NOTIFICATION_GROUPS } from '@/lib/coachhelm/v3/notifications/types';
import { plural } from '../lib/plural';
import { notificationKey } from './notification-stacks';

/**
 * The phone bell's one-at-a-time sheet (docs/clubhouse/notifications, owner 2026-12-13: "I like the one at a time and you
 * can swipe to dismiss or you can click more and the whole thing will pop up"), as pure rules: the words per kind, the
 * briefing line, the focus run's queue, and the per-device "Keep until tomorrow". No React, no I/O.
 */

/** The briefing line's order (SPEC 4). */
export const BRIEFING_KIND_ORDER: readonly NotificationCategoryId[] = ['messages', 'events', 'announcements', 'tasks', 'coachhelm', 'pipeline', 'profile_views'];

interface KindWords {
  /** The Settings name (DELIVERY_NOTIFICATION_GROUPS), used in the bell and Settings alike (SPEC 4, decided Dec 13). */
  label: string;
  one: string;
  many: string;
  /** The word on the kind's button. Buttons only open pages for now (OPEN-DECISIONS 1). */
  button: string;
}

const LABEL = Object.fromEntries(DELIVERY_NOTIFICATION_GROUPS.map((g) => [g.id, g.label])) as Record<NotificationCategoryId, string>;

export const KIND_WORDS: Record<NotificationCategoryId, KindWords> = {
  messages: { label: LABEL.messages, one: 'message', many: 'messages', button: 'Reply' },
  events: { label: LABEL.events, one: 'event update', many: 'event updates', button: 'Open event' },
  announcements: { label: LABEL.announcements, one: 'announcement', many: 'announcements', button: 'Read it' },
  tasks: { label: LABEL.tasks, one: 'task', many: 'tasks', button: 'Open task' },
  coachhelm: { label: LABEL.coachhelm, one: 'CoachHelm update', many: 'CoachHelm updates', button: 'Open' },
  pipeline: { label: LABEL.pipeline, one: 'team update', many: 'team updates', button: 'Review' },
  profile_views: { label: LABEL.profile_views, one: 'profile view', many: 'profile views', button: 'See profile' },
};

/** A card swipe commits past this many px, or past THROW_MIN_PX at more than THROW_PX_S (SPEC 3). */
export const CARD_COMMIT_PX = 110;
export const CARD_THROW_MIN_PX = 40;
export const CARD_THROW_PX_S = 650;
/** The full view closes when dragged down past this, or thrown down (SPEC 3a). */
export const FULL_CLOSE_PX = 120;
/** Under this height the focus view hides Up next (SPEC 11, tall phones). */
export const UP_NEXT_MIN_HEIGHT = 760;

/** Whether a horizontal release commits, and which way: 'read' left, 'keep' right. */
export function cardSwipeCommit(dx: number, velocityPxS: number): 'read' | 'keep' | null {
  const far = Math.abs(dx) >= CARD_COMMIT_PX;
  const thrown = Math.abs(dx) >= CARD_THROW_MIN_PX && Math.abs(velocityPxS) > CARD_THROW_PX_S && Math.sign(velocityPxS) === Math.sign(dx);
  if (!far && !thrown) return null;
  return dx < 0 ? 'read' : 'keep';
}

/**
 * Where the button goes, for a row whose kind's own word would say something else: a trip, a lineup, a practice plan, a
 * qualifier and a staff change are all filed under event or team updates, and "Open event" opened none of those.
 */
const PLACE_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/golf\/dashboard\/?$/, 'Go to Home'],
  [/^\/golf\/dashboard\/calendar$/, 'Open calendar'],
  [/^\/golf\/dashboard\/team-hub\?(?=.*\btab=travel\b)(?=.*\btrip=)/, 'Open trip'],
  [/^\/golf\/dashboard\/team-hub\?(?=.*\btab=travel\b)/, 'Open travel'],
  [/^\/golf\/dashboard\/tournaments\/[^/?#]+/, 'See lineup'],
  [/^\/golf\/dashboard\/qualifiers\/[^/?#]+/, 'Open qualifier'],
  [/^\/golf\/dashboard\/practice\/plan\/[^/?#]+/, 'Open plan'],
  [/^\/golf\/dashboard\/settings\b/, 'Open settings'],
  [/^\/golf\/dashboard\/roster$/, 'Open roster'],
  [/^\/golf\/dashboard\/messages$/, 'Open messages'],
];

export function buttonWordFor(item: Pick<UnifiedNotificationItem, 'category' | 'action_url'>): string | null {
  const url = item.action_url;
  if (!url) return null;
  return PLACE_WORDS.find(([place]) => place.test(url))?.[1] ?? KIND_WORDS[item.category].button;
}

/** Counts per kind in the briefing's order, for the line and its icons. */
export function kindCounts(unread: readonly Pick<UnifiedNotificationItem, 'category' | 'joined'>[]): Array<{ kind: NotificationCategoryId; n: number; words: string }> {
  const counts = new Map<NotificationCategoryId, number>();
  for (const i of unread) counts.set(i.category, (counts.get(i.category) ?? 0) + unreadIn(i));
  return BRIEFING_KIND_ORDER.filter((k) => counts.has(k)).map((kind) => {
    const n = counts.get(kind) ?? 0;
    return { kind, n, words: `${n} ${n === 1 ? KIND_WORDS[kind].one : KIND_WORDS[kind].many}` };
  });
}

/** "just now", "9 min ago", "2 hr ago", "3 days ago". */
export function agoLong(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  return `${plural(days, 'day')} ago`;
}

/** "Newest 9 min ago" (SPEC 2; "Since 8:10 AM" waits for a stored last-seen time, OPEN-DECISIONS 3). */
export function briefingKicker(unread: readonly Pick<UnifiedNotificationItem, 'created_at'>[], now?: number): string {
  let newest: string | null = null;
  for (const i of unread) if (!newest || i.created_at > newest) newest = i.created_at;
  return newest ? `Newest ${agoLong(newest, now)}` : '';
}

// ---- Keep until tomorrow (per device first, a server column later: SPEC 3) ----

export type KeptMap = Readonly<Record<string, string>>;
export const KEPT_STORAGE_KEY = 'ch-bell-kept';

/** 6:00 AM local tomorrow. */
export function keepUntilTomorrow(now: Date = new Date()): string {
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  t.setHours(6, 0, 0, 0);
  return t.toISOString();
}

/** The keys still kept at `now`; a kept time that has passed is dropped (the item is a normal unread item again). */
export function liveKept(kept: KeptMap, now: number = Date.now()): Set<string> {
  const out = new Set<string>();
  for (const [k, until] of Object.entries(kept)) {
    const t = Date.parse(until);
    if (!Number.isNaN(t) && t > now) out.add(k);
  }
  return out;
}

/** The stored map, read defensively: anything malformed reads as nothing kept. */
export function parseKept(raw: string | null): KeptMap {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((kv): kv is [string, string] => typeof kv[1] === 'string'));
  } catch {
    return {};
  }
}

/** The map without expired entries and without items the feed shows read (opening or reading one clears its keep). One the feed doesn't list, an older row not shown yet, stays kept. */
export function pruneKept(kept: KeptMap, items: readonly UnifiedNotificationItem[] | null, now: number = Date.now()): KeptMap {
  const live = liveKept(kept, now);
  const read = new Set((items ?? []).filter((i) => !isUnread(i)).map(notificationKey));
  return Object.fromEntries(Object.entries(kept).filter(([k]) => live.has(k) && !read.has(k)));
}

// ---- The focus run ----

export interface FocusState {
  /** Keys still to handle; the front is the current card. */
  queue: string[];
  /** Every key the run started with, in order: the progress segments. */
  run: string[];
  read: string[];
  kept: string[];
}

export type FocusAction = { type: 'read' | 'opened' | 'keep' | 'readFailed'; key: string };

/** A snapshot of the unread items that aren't kept, oldest first (SPEC 3). New arrivals during a run are not added. */
export function buildFocusQueue(items: readonly UnifiedNotificationItem[], kept: ReadonlySet<string> = new Set()): FocusState {
  const queue = items
    .filter((i) => isUnread(i) && !kept.has(notificationKey(i)))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
    .map(notificationKey);
  return { queue, run: [...queue], read: [], kept: [] };
}

export function focusReducer(state: FocusState, action: FocusAction): FocusState {
  const rest = state.queue.filter((k) => k !== action.key);
  switch (action.type) {
    case 'read':
    case 'opened':
      return { ...state, queue: rest, read: state.read.includes(action.key) ? state.read : [...state.read, action.key] };
    case 'keep':
      return { ...state, queue: rest, kept: state.kept.includes(action.key) ? state.kept : [...state.kept, action.key] };
    case 'readFailed':
      // The write failed after the card left: unread again, at the end of the queue (SPEC 3).
      return { ...state, queue: [...rest, action.key], read: state.read.filter((k) => k !== action.key) };
    default:
      return state;
  }
}

export const focusIsDone = (s: FocusState): boolean => s.queue.length === 0;

/** "2 of 5", then "Done". */
export function focusCounter(s: FocusState): string {
  if (focusIsDone(s)) return 'Done';
  return `${Math.min(s.run.length - s.queue.length + 1, s.run.length)} of ${s.run.length}`;
}

/** Each segment's state for the progress bar and the end ring. */
export function focusSegments(s: FocusState): Array<'read' | 'kept' | 'current' | 'todo'> {
  const read = new Set(s.read);
  const kept = new Set(s.kept);
  return s.run.map((k) => (read.has(k) ? 'read' : kept.has(k) ? 'kept' : k === s.queue[0] ? 'current' : 'todo'));
}

/** The end card's words (SPEC 3): "All clear" or "Done for now" (something kept, or older unread past the list), and what was done. */
export function focusSummary(s: FocusState, older = 0): { title: string; line: string } {
  const parts: string[] = [];
  if (s.read.length) parts.push(`${s.read.length} marked read`);
  if (s.kept.length) parts.push(`${s.kept.length} kept until tomorrow`);
  return { title: s.kept.length || older ? 'Done for now' : 'All clear', line: parts.join(' · ') };
}

/** "4 more after this", "1 more after this", "Last one". */
export function moreAfter(s: FocusState): string {
  const n = Math.max(0, s.queue.length - 1);
  return n ? `${n} more after this` : 'Last one';
}
