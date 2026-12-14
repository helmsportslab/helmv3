// Pure model for the phone notifications sheet (List + Focus). No React, no I/O. Unit-test this file.
import type { NotificationCategoryId, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications';

export const BRIEFING_KIND_ORDER: readonly NotificationCategoryId[] = [
  'messages', 'events', 'announcements', 'tasks', 'coachhelm', 'pipeline', 'profile_views',
];

type KindWords = { one: string; many: string; button: string };

export const KIND_WORDS: Record<NotificationCategoryId, KindWords> = {
  messages: { one: 'message', many: 'messages', button: 'Reply' },
  events: { one: 'event update', many: 'event updates', button: 'Open event' },
  announcements: { one: 'announcement', many: 'announcements', button: 'Read it' },
  tasks: { one: 'task', many: 'tasks', button: 'Open task' },
  coachhelm: { one: 'CoachHelm update', many: 'CoachHelm updates', button: 'Open' },
  pipeline: { one: 'team update', many: 'team updates', button: 'Review' },
  profile_views: { one: 'profile view', many: 'profile views', button: 'See profile' },
};

export const SWIPE_COMMIT_FRACTION = 0.34; // as today, notification-stacks.ts
export const SWIPE_COMMIT_VELOCITY = 650; // px/s, as today

export const isUnread = (item: UnifiedNotificationItem): boolean => item.read_at === null;

export const buttonWordFor = (item: UnifiedNotificationItem): string | null =>
  item.action_url ? KIND_WORDS[item.category].button : null;

const joinWithAnd = (parts: string[]): string => {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
};

/** "2 messages, 1 event update and 1 CoachHelm update." */
export const briefingLine = (unread: UnifiedNotificationItem[]): string => {
  const counts = new Map<NotificationCategoryId, number>();
  unread.forEach((item) => counts.set(item.category, (counts.get(item.category) ?? 0) + 1));
  const parts = BRIEFING_KIND_ORDER.filter((kind) => counts.has(kind)).map((kind) => {
    const n = counts.get(kind) ?? 0;
    return `${n} ${n === 1 ? KIND_WORDS[kind].one : KIND_WORDS[kind].many}`;
  });
  return parts.length ? `${joinWithAnd(parts)}.` : '';
};

/** "just now", "9 min ago", "2 hr ago", "3 days ago". */
export const agoLong = (iso: string, now: number = Date.now()): string => {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
};

export const briefingKicker = (unread: UnifiedNotificationItem[], now?: number): string => {
  const newest = unread.reduce<string | null>((acc, i) => (!acc || i.created_at > acc ? i.created_at : acc), null);
  return newest ? `Newest ${agoLong(newest, now)}` : '';
};

// ---- Focus queue -------------------------------------------------------

export type FocusState = {
  queue: string[]; // notification keys (`${source}:${id}`) still to handle, front = current card
  total: number; // size of the run when it started
  handled: number; // marked read or opened
  kept: string[]; // keys kept for later this run
};

export type FocusAction =
  | { type: 'read'; key: string }
  | { type: 'opened'; key: string }
  | { type: 'keep'; key: string }
  | { type: 'readFailed'; key: string };

export const notificationKey = (item: UnifiedNotificationItem): string => `${item.source}:${item.id}`;

/** Snapshot of unread items, newest first. New arrivals during a run are not added. */
export const buildFocusQueue = (items: UnifiedNotificationItem[], snoozed: ReadonlySet<string> = new Set()): FocusState => {
  const queue = items
    .filter((i) => isUnread(i) && !snoozed.has(notificationKey(i)))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map(notificationKey);
  return { queue, total: queue.length, handled: 0, kept: [] };
};

export const focusReducer = (state: FocusState, action: FocusAction): FocusState => {
  const rest = state.queue.filter((k) => k !== action.key);
  switch (action.type) {
    case 'read':
    case 'opened':
      return { ...state, queue: rest, handled: state.handled + 1, kept: state.kept.filter((k) => k !== action.key) };
    case 'keep':
          // Snoozed until tomorrow (Bell.tsx stores snoozed_until); leaves this run.
      return { ...state, queue: rest, kept: state.kept.includes(action.key) ? state.kept : [...state.kept, action.key] };
    case 'readFailed':
      // The write failed after the card left: back to unread, at the end of the queue.
      return { ...state, queue: [...rest, action.key], handled: Math.max(0, state.handled - 1) };
    default:
      return state;
  }
};

/** Run is over when nothing is left to handle. */
export const focusIsDone = (s: FocusState): boolean => s.queue.length === 0;

/** Kept items return at 6:00 AM local the next day. */
export const snoozeUntilTomorrow = (now: Date = new Date()): string => {
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  t.setHours(6, 0, 0, 0);
  return t.toISOString();
};

export const isSnoozed = (snoozedUntil: string | undefined, now: number = Date.now()): boolean =>
  !!snoozedUntil && new Date(snoozedUntil).getTime() > now;

export const focusCounter = (s: FocusState): string =>
  focusIsDone(s) ? 'Done' : `${Math.min(s.handled + 1, s.total)} of ${s.total}`;

export const focusProgress = (s: FocusState): number => (s.total ? s.handled / s.total : 1);
