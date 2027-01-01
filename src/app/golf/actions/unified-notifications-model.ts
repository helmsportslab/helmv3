/**
 * ============================================================================
 * unified-notifications-model — PURE normalize / categorize / merge / sort
 * ----------------------------------------------------------------------------
 * The read-side data model for the unified in-app notifications feed. Kept
 * separate from `unified-notifications.ts` (a `'use server'` file, which per
 * Next.js can only export async server actions — a plain sync helper export
 * there breaks the build) so every piece of this logic is a plain, testable
 * function with zero Supabase/Next.js dependency.
 *
 * Sources unioned into ONE item shape:
 *   • `notifications`               — CoachHelm dispatch.ts + task-reminders.ts
 *     writes (new_insight, goal_achieved, round_review_ready, task reminders…).
 *     `data.coachhelm_category` (see src/lib/coachhelm/v3/notifications/
 *     dispatch.ts) carries the TRUE semantic category; `type` alone collapses
 *     every CoachHelm category to the single `dev_plan_assigned` enum value.
 *   • `golf_calendar_notifications` — event/RSVP lifecycle rows (golf.ts),
 *     categorized 'events', plus chat message rows (golf-message-fanout.ts,
 *     `notification_type = 'message'`), categorized 'messages'.
 *
 * `category` is one of the DELIVERY_NOTIFICATION_GROUPS ids
 * (src/lib/coachhelm/v3/notifications/types.ts) — the SAME taxonomy the
 * settings panel's category toggles use, reused verbatim so the feed's filter
 * chips never invent a second vocabulary.
 * ========================================================================== */

import { DELIVERY_NOTIFICATION_GROUPS } from '@/lib/coachhelm/v3/notifications/types';
import type { Json } from '@/lib/types/database';

/** The two tables a unified item can come from. */
export type NotificationSource = 'notifications' | 'golf_calendar_notifications';

/** Mirrors DELIVERY_NOTIFICATION_GROUPS ids — see the drift-guard test. */
export type NotificationCategoryId =
  | 'messages'
  | 'events'
  | 'announcements'
  | 'tasks'
  | 'coachhelm'
  | 'pipeline'
  | 'profile_views';

/** Every category id, in taxonomy order — derived so the feed's filter chips
 *  can never drift from the canonical settings-panel groups. */
export const NOTIFICATION_CATEGORY_IDS: readonly NotificationCategoryId[] =
  DELIVERY_NOTIFICATION_GROUPS.map((g) => g.id as NotificationCategoryId);

/** The one normalized item shape the feed UI renders. */
export interface UnifiedNotificationItem {
  id: string;
  source: NotificationSource;
  category: NotificationCategoryId;
  title: string;
  body: string | null;
  action_url: string | null;
  created_at: string;
  read_at: string | null;
  /**
   * The team the item is for, when it points at one (a message's conversation, a row whose data names a team); null when
   * it points at none (a direct message) or the team could not be read. Absent on items built before teams were read.
   * Clubhouse labels another team's item in the bell and leaves it out of Team Hub (coach audit 13 Nov 2026, §2 and §7).
   */
  team?: NotificationTeam | null;
  /**
   * The keys a rich bell card reads (docs/clubhouse/notifications/DATA-CONTRACT.md), picked from the row's `data` by
   * `notificationPreviewData`: only those keys, so nothing else a row's data holds reaches the browser. Absent when the
   * row carries none of them; the card then shows its title and body.
   */
  preview?: NotificationPreviewData;
  /** What the item is about, read live from the row it links to (`lib/golf/notification-details.ts`); only the bell asks for it. */
  detail?: NotificationDetail;
  /** Who it is from or about, when that is one person the reader may see: their coin stands on the card. */
  person?: NotificationPerson;
  /** A message's chat by its own name ("Team chat"), when it has one. */
  chat?: string;
  /** Set when this one line stands for several message rows of the same chat (`joinMessagesByChat`). */
  joined?: JoinedMessages;
  /** A tagged CoachHelm row: like a calendar row, it stops counting as unread after CALENDAR_UNREAD_MAX_AGE_DAYS (SET-C7, lib/golf/bell-count.ts). */
  lapses?: true;
}

/** `id`: a player's player id, else (a coach) their user id, as `ui/Avatar` colours them; null when only the name is known. */
export interface NotificationPerson {
  id: string | null;
  name: string;
}

/** A player's own answer to an event, in the calendar's words. */
export type NotificationReply = 'accepted' | 'declined' | 'maybe' | 'pending';

/**
 * What a bell card draws, read when the bell opens, so a moved event or a finished task is never told as it was when the
 * notice was written. A coach gets counts over the team; a player gets only their own answer, task or acknowledgement.
 */
export type NotificationDetail =
  | {
      t: 'event';
      title: string;
      startsAt: string;
      endsAt: string | null;
      allDay: boolean;
      /** Its first and last day, YYYY-MM-DD, as Calendar places it: an all-day event is the day the team wrote, in any zone. */
      firstDay: string;
      lastDay: string;
      /** The team's zone: its events are told in it. */
      zone: string;
      place: string | null;
      cancelled: boolean;
      /** What the notice itself adds ("Pat Sample accepted"); null when the event says it all. */
      note: string | null;
      replies: { going: number; waiting: number; invited: number; faces: Array<{ id: string; name: string }> } | null;
      own: NotificationReply | null;
    }
  /** `inDays`: days from today to the due day on the team's clock, below 0 once it has passed. */
  | { t: 'task'; title: string; dueOn: string | null; inDays: number | null; late: boolean; done: number | null; of: number | null; own: 'open' | 'done' | null }
  | { t: 'post'; acknowledged: number | null; of: number | null; own: 'owed' | 'acknowledged' | null }
  | { t: 'joiner'; gradYear: number | null; handicap: number | null; from: string | null }
  | { t: 'dates'; what: 'tournament' | 'qualifier' | 'trip'; firstDay: string; lastDay: string | null; place: string | null; facts: Array<[string, string]> }
  | { t: 'round'; course: string | null; day: string; score: number; toPar: number | null; holes: number | null; gained: Array<[string, number]> };

/** The message rows one line stands for: all of them, the unread ones, and who wrote the newest. */
export interface JoinedMessages {
  rows: number;
  unread: number;
  from: string | null;
}

/** A rich card's fields, as the server writes them into a notification's `data` (DATA-CONTRACT.md). Strings, numbers, booleans and one nested CoachHelm preview. */
export type NotificationPreviewData = Partial<Record<(typeof NOTIFICATION_PREVIEW_KEYS)[number], string | number | boolean | Record<string, unknown>>>;

/** Every key the data contract names; anything else in `data` stays on the server. */
export const NOTIFICATION_PREVIEW_KEYS = [
  'sender_id', 'sender_name', 'source_label',
  'thread_name', 'excerpt',
  'starts_at', 'event_title', 'location', 'time_label', 'previous_time_label', 'reply_note', 'status_label',
  'grad_year', 'handicap', 'scoring_avg', 'school',
  'due_label', 'overdue_risk',
  'acknowledged', 'recipients',
  'preview',
  'viewed_what', 'count_label',
] as const;

/** The data contract's keys from a row's `data`, or undefined when it has none. A nested `preview` must be an object. */
export function notificationPreviewData(data: Json | null | undefined): NotificationPreviewData | undefined {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
  const src = data as Record<string, unknown>;
  const out: NotificationPreviewData = {};
  let any = false;
  for (const k of NOTIFICATION_PREVIEW_KEYS) {
    const v = src[k];
    const ok = k === 'preview' ? !!v && typeof v === 'object' && !Array.isArray(v) : typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
    if (!ok) continue;
    out[k] = v as string | number | boolean | Record<string, unknown>;
    any = true;
  }
  return any ? out : undefined;
}

export interface NotificationTeam {
  id: string;
  name: string;
}

/**
 * What a raw row says about its team before anything is read: a team id in its data, or the thing it links to (a
 * conversation, event, task, practice plan or player), whose team is read with it.
 */
export type NotificationTeamRef = { kind: 'team' | 'conversation' | 'event' | 'task' | 'plan' | 'player'; id: string };

/** Subset of `notifications` columns the list/count queries select. */
export interface RawNotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  action_url: string | null;
  created_at: string | null;
  read_at: string | null;
  data: Json | null;
}

/** Subset of `golf_calendar_notifications` columns the list query selects. */
export interface RawCalendarNotificationRow {
  id: string;
  notification_type: string;
  title: string | null;
  message: string | null;
  action_url: string | null;
  created_at: string | null;
  read_at: string | null;
}

// A row with neither a real created_at nor any way to place it in time sorts
// to the very bottom (oldest) rather than crashing the sort or floating to
// the top as a false "newest" item.
const EPOCH = new Date(0).toISOString();

function readJsonObject(data: Json | null): Record<string, unknown> {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  return {};
}

/**
 * `notifications` → category. `data.coachhelm_category` (always set by
 * dispatch.ts) is the authoritative signal for CoachHelm rows — the `type`
 * enum alone can't distinguish them (every CoachHelm category collapses to
 * `dev_plan_assigned`, see dispatch.ts's CATEGORY_DELIVERY map). Task
 * reminders (task-reminders.ts) tag `data.task_type: 'task_reminder'` under
 * the shared `event_reminder` enum value, so that check comes before the
 * `type` switch too — otherwise every task reminder would misfile as 'events'.
 */
export function categorizeNotificationRow(row: Pick<RawNotificationRow, 'type' | 'data'>): NotificationCategoryId {
  const data = readJsonObject(row.data);
  if (typeof data.coachhelm_category === 'string') return 'coachhelm';
  // Per-category receipt types (dispatch.ts inAppTypeFor, once the enum
  // migration lands) are CoachHelm by construction.
  if (row.type.startsWith('coachhelm_')) return 'coachhelm';
  if (data.task_type === 'task_reminder') return 'tasks';
  // "You're no longer on this team" (team-removal-notice.ts) shares the `event_reminder` enum value too.
  if (typeof data.team_notice === 'string') return 'pipeline';
  // Announcement fan-out rows (announcements.ts createEnrichedAnnouncement)
  // share the `event_reminder` enum value the same way task reminders do —
  // the `data.announcement_id` tag is the authoritative signal.
  if (typeof data.announcement_id === 'string') return 'announcements';

  switch (row.type) {
    case 'message':
      return 'messages';
    case 'event_reminder':
      return 'events';
    case 'team_invite':
    case 'team_join_request':
    case 'team_join_approved':
    case 'team_join_rejected':
    case 'team_join':
      return 'pipeline';
    case 'profile_view':
    case 'watchlist_add':
    case 'video_view':
      return 'profile_views';
    case 'dev_plan_assigned':
      // Defensive fallback: an engine-authored row that lost its
      // `data.coachhelm_category` tag is still a CoachHelm signal, not a
      // generic event.
      return 'coachhelm';
    default:
      return 'events';
  }
}

/**
 * `golf_calendar_notifications` rows are event/RSVP lifecycle items, except the
 * chat message rows golf-message-fanout.ts writes there (`message`), which
 * belong under Messages.
 */
export function categorizeCalendarNotificationRow(
  row: Pick<RawCalendarNotificationRow, 'notification_type'>,
): NotificationCategoryId {
  return row.notification_type === MESSAGE_NOTIFICATION_TYPE ? 'messages' : 'events';
}

/**
 * A focus-area verdict row written before 15 Nov 2026 links `/golf/dashboard/players/<id>`, which redirects twice and
 * lands on the Game tab. Its data names the category and the player, so it is pointed at the Development tab, where the
 * verdict is, as it is read (GAP-R-01). Any other row keeps its address.
 */
export function notificationActionUrl(row: Pick<RawNotificationRow, 'action_url' | 'data'>): string | null {
  const data = readJsonObject(row.data);
  const player = data.player_id;
  if (
    data.coachhelm_category === 'focus_area_verdict' &&
    typeof player === 'string' &&
    /^[\w-]{1,64}$/.test(player) &&
    row.action_url === `/golf/dashboard/players/${player}`
  ) {
    return `/golf/dashboard/stats?player=${player}&tab=dev`;
  }
  // The stored address is a redirect. The bell's "open it again on the page already showing" compares paths, so from Team
  // Hub it saw another page and left the board up.
  const task = /^\/golf\/dashboard\/tasks\?task=([\w-]{1,64})$/.exec(row.action_url ?? '')?.[1];
  if (task) return `/golf/dashboard/team-hub?tab=tasks&task=${task}`;
  return row.action_url;
}

export function normalizeNotificationRow(row: RawNotificationRow): UnifiedNotificationItem {
  return {
    id: row.id,
    source: 'notifications',
    category: categorizeNotificationRow(row),
    title: row.title,
    body: row.body,
    action_url: notificationActionUrl(row),
    created_at: row.created_at ?? EPOCH,
    read_at: row.read_at,
    ...(readJsonObject(row.data).coachhelm_category != null ? { lapses: true as const } : {}),
    ...(() => {
      const preview = notificationPreviewData(row.data);
      return preview ? { preview } : {};
    })(),
  };
}

export function normalizeCalendarNotificationRow(row: RawCalendarNotificationRow): UnifiedNotificationItem {
  return {
    id: row.id,
    source: 'golf_calendar_notifications',
    category: categorizeCalendarNotificationRow(row),
    title: row.title ?? 'Calendar update',
    body: row.message,
    action_url: row.action_url,
    created_at: row.created_at ?? EPOCH,
    read_at: row.read_at,
  };
}

/** NaN-safe millisecond value for sorting — an unparsable timestamp sorts as
 *  the oldest possible item instead of throwing or floating to the top. */
function timeValue(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? -Infinity : t;
}

/**
 * Union two already-fetched, per-source item lists into one feed, newest
 * first. Stable for equal timestamps (Array#sort is stable per spec — the
 * relative order of same-instant items from the same source is preserved).
 * Pass `limit` to cap the merged result (applied AFTER the merge/sort, so a
 * limit never favors one source over the other).
 */
export function mergeAndSortNotifications(
  a: readonly UnifiedNotificationItem[],
  b: readonly UnifiedNotificationItem[],
  limit?: number,
): UnifiedNotificationItem[] {
  const merged = [...a, ...b].sort((x, y) => timeValue(y.created_at) - timeValue(x.created_at));
  return typeof limit === 'number' && limit >= 0 ? merged.slice(0, limit) : merged;
}

/** Who a message row is from, read off its title ("Message from Sam Lee", "Poll from Coach Reed"). */
export const messageSender = (title: string): string | null => /^(?:Message|Poll) from (.+)$/.exec(title)?.[1] ?? null;

/**
 * One line per chat. Every message writes its own row, so a busy evening in the team chat was fourteen lines in the bell
 * (messages-67). The line is the newest unread row, or the newest row once all are read; with more than one unread it
 * says how many. Rows join on their stored link, which is also what marking the line read clears
 * (`markNotificationRead`). The order of everything else is kept.
 */
export function joinMessagesByChat(items: readonly UnifiedNotificationItem[]): UnifiedNotificationItem[] {
  const chatOf = (i: UnifiedNotificationItem) => (i.category === 'messages' && conversationIdOf(i.action_url) ? i.action_url : null);
  const chats = new Map<string, UnifiedNotificationItem[]>();
  for (const i of items) {
    const chat = chatOf(i);
    if (chat) chats.set(chat, [...(chats.get(chat) ?? []), i]);
  }
  return items.flatMap((i) => {
    const rows = chats.get(chatOf(i) ?? '');
    if (!rows || rows.length === 1) return [i];
    const unread = rows.filter(isUnread);
    if (i !== (unread[0] ?? rows[0])) return [];
    const joined: JoinedMessages = { rows: rows.length, unread: unread.length, from: messageSender(i.title) };
    if (unread.length < 2) return [{ ...i, joined }];
    const oneSender = joined.from && unread.every((r) => messageSender(r.title) === joined.from) ? joined.from : null;
    return [{ ...i, joined, title: oneSender ? `${oneSender}, ${unread.length} new` : `${unread.length} new messages` }];
  });
}

/** The joined line with its chat's own name: "Team chat, 14 new", and who wrote the newest before its words. */
export function withChatName(item: UnifiedNotificationItem, chatName: string | null): UnifiedNotificationItem {
  if (!item.joined || item.joined.unread < 2 || !chatName) return item;
  const { from, unread } = item.joined;
  return { ...item, title: `${chatName}, ${unread} new`, body: from && item.body ? `${from}: ${item.body}` : item.body };
}

/** How many unread notifications a line stands for: a chat's line counts each of its unread messages. */
export function unreadIn(item: Pick<UnifiedNotificationItem, 'joined'>): number {
  return Math.max(1, item.joined?.unread ?? 1);
}

export function isUnread(item: Pick<UnifiedNotificationItem, 'read_at'>): boolean {
  return item.read_at == null;
}

export function countUnread(items: readonly Pick<UnifiedNotificationItem, 'read_at'>[]): number {
  return items.reduce((n, item) => n + (isUnread(item) ? 1 : 0), 0);
}

// ── Query limit clamping ─────────────────────────────────────────────────────

export const DEFAULT_NOTIFICATIONS_LIMIT = 30;
export const MAX_NOTIFICATIONS_LIMIT = 100;

/** Clamp a caller-supplied `limit` to a sane, positive, integer bound. */
export function clampNotificationsLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) return DEFAULT_NOTIFICATIONS_LIMIT;
  return Math.min(Math.floor(limit), MAX_NOTIFICATIONS_LIMIT);
}

// ── Day-bucket grouping (Today / Yesterday / Earlier) ───────────────────────

export type DayBucket = 'today' | 'yesterday' | 'earlier';

function startOfDay(d: Date): number {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c.getTime();
}

/** Buckets one item's `created_at` relative to `now` (defaults to `new Date()`,
 *  injectable for deterministic tests). Unparsable dates fall to 'earlier'. */
export function dayBucketFor(iso: string, now: Date = new Date()): DayBucket {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'earlier';
  const todayStart = startOfDay(now);
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
  if (t >= todayStart) return 'today';
  if (t >= yesterdayStart) return 'yesterday';
  return 'earlier';
}

/** Groups already-sorted (newest-first) items into Today/Yesterday/Earlier,
 *  preserving each bucket's incoming order. Empty buckets are omitted. */
export function groupByDayBucket(
  items: readonly UnifiedNotificationItem[],
  now: Date = new Date(),
): Array<{ bucket: DayBucket; items: UnifiedNotificationItem[] }> {
  const buckets: Record<DayBucket, UnifiedNotificationItem[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  };
  for (const item of items) {
    buckets[dayBucketFor(item.created_at, now)].push(item);
  }
  return (['today', 'yesterday', 'earlier'] as const)
    .filter((bucket) => buckets[bucket].length > 0)
    .map((bucket) => ({ bucket, items: buckets[bucket] }));
}

export const DAY_BUCKET_LABEL: Record<DayBucket, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  earlier: 'Earlier',
};

// ── Category filtering ──────────────────────────────────────────────────────

/** 'all' plus every category id — the filter chip row's value space. */
export type NotificationFilter = 'all' | NotificationCategoryId;

export function itemMatchesFilter(item: UnifiedNotificationItem, filter: NotificationFilter): boolean {
  return filter === 'all' || item.category === filter;
}

/** Per-category counts (plus 'all') for the filter chips' badge numbers. */
export function countByCategory(
  items: readonly UnifiedNotificationItem[],
): Record<NotificationFilter, number> {
  const counts = { all: items.length } as Record<NotificationFilter, number>;
  for (const id of NOTIFICATION_CATEGORY_IDS) counts[id] = 0;
  for (const item of items) counts[item.category] += 1;
  return counts;
}

// ── First page: stale calendar collapse + CoachHelm reservation (rows 53/56) ─

/**
 * Calendar rows describe events and RSVPs; after a month the event is almost
 * always past. Prod had 1,581 of 3,480 unread calendar rows older than 30
 * days (median unread age 27 days, one user at 407 unread), which made the
 * badge a number nobody could act on. Older calendar rows stop counting as
 * unread and collapse into one summary item on the first page. Nothing is
 * deleted or marked read in the database.
 */
export const CALENDAR_UNREAD_MAX_AGE_DAYS = 30;

export function calendarUnreadCutoffIso(now: Date = new Date()): string {
  return new Date(now.getTime() - CALENDAR_UNREAD_MAX_AGE_DAYS * 86_400_000).toISOString();
}

export const CALENDAR_OLDER_SUMMARY_ID = 'calendar-older-summary';
export const MESSAGES_OLDER_SUMMARY_ID = 'messages-older-summary';

/**
 * The type a new message writes to `golf_calendar_notifications`. Messages has its own number on its tab, so these rows
 * stay in the bell's list and out of the bell's number: one message used to count twice, once on each (messages-29).
 */
export const MESSAGE_NOTIFICATION_TYPE = 'message';

/** Does this row add to the bell's number? Unread, and not a new message, which the Messages tab counts. */
export function countsInBell(item: Pick<UnifiedNotificationItem, 'read_at' | 'source' | 'category'>): boolean {
  return isUnread(item) && !(item.source === 'golf_calendar_notifications' && item.category === 'messages');
}

/** CoachHelm slots held on a first page: min(5, floor(limit / 3)). */
export function reservedCoachHelmSlots(limit: number): number {
  return Math.min(5, Math.floor(limit / 3));
}

const counted = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What is too old to list, a line for each kind there is: the messages and the calendar updates it stands for. */
function olderSummaries(messages: number, calendar: number, cutoffIso: string): UnifiedNotificationItem[] {
  const line = (id: string, category: NotificationCategoryId, title: string, what: string, action_url: string): UnifiedNotificationItem => ({
    id,
    source: 'golf_calendar_notifications',
    category,
    title,
    body: `${what} from more than ${CALENDAR_UNREAD_MAX_AGE_DAYS} days ago.`,
    action_url,
    created_at: cutoffIso,
    read_at: cutoffIso,
  });
  return [
    ...(messages > 0 ? [line(MESSAGES_OLDER_SUMMARY_ID, 'messages', counted(messages, 'older message'), 'Messages', '/golf/dashboard/messages')] : []),
    ...(calendar > 0 ? [line(CALENDAR_OLDER_SUMMARY_ID, 'events', counted(calendar, 'older calendar update'), 'Calendar updates', '/golf/dashboard/calendar')] : []),
  ];
}

/**
 * The feed's first page. Calendar rows older than the cutoff are dropped and
 * replaced by one summary item per kind, messages and calendar updates apart,
 * each opening its own page (already "read", so it never counts toward the
 * badge and a click only navigates). CoachHelm receipts get a reserved
 * share of the page: with 4,971 calendar rows against 228 CoachHelm rows for
 * the active players' users, a time-only merge let a calendar burst push
 * every receipt out of a limit-N page. Displaced items are the OLDEST
 * non-CoachHelm ones; the result stays newest-first.
 */
export function composeFirstPage(args: {
  notifications: readonly UnifiedNotificationItem[];
  calendar: readonly UnifiedNotificationItem[];
  /** Calendar rows (read or not) older than the cutoff, new messages left out, from a count query. */
  staleCalendarCount: number;
  /** New-message rows (read or not) older than the cutoff, from a count query. */
  staleMessageCount?: number;
  limit: number;
  now?: Date;
}): UnifiedNotificationItem[] {
  const cutoffIso = calendarUnreadCutoffIso(args.now);
  const cutoff = Date.parse(cutoffIso);
  const freshCalendar = args.calendar.filter((c) => timeValue(c.created_at) >= cutoff);
  const merged = joinMessagesByChat(mergeAndSortNotifications(args.notifications, freshCalendar));

  const summaries = olderSummaries(args.staleMessageCount ?? 0, args.staleCalendarCount, cutoffIso);
  const capacity = Math.max(0, args.limit - summaries.length);
  let page = merged.slice(0, capacity);

  const held = page.filter((i) => i.category === 'coachhelm').length;
  const want = Math.min(reservedCoachHelmSlots(args.limit), capacity) - held;
  if (want > 0) {
    const promoted = merged
      .slice(capacity)
      .filter((i) => i.category === 'coachhelm')
      .slice(0, want);
    if (promoted.length > 0) {
      let toDrop = promoted.length;
      const kept: UnifiedNotificationItem[] = [];
      for (let i = page.length - 1; i >= 0; i--) {
        const item = page[i]!;
        if (toDrop > 0 && item.category !== 'coachhelm') {
          toDrop--;
          continue;
        }
        kept.unshift(item);
      }
      page = mergeAndSortNotifications(kept, promoted);
    }
  }

  page.push(...summaries);
  return page;
}

/** The insight a CoachHelm receipt points at, when it points at one. */
export function insightIdOfReceipt(data: Json | null): string | null {
  const obj = readJsonObject(data);
  return typeof obj.insightId === 'string' && obj.insightId ? obj.insightId : null;
}

/**
 * Which receipts point at an insight the reader can no longer see. `rows` may
 * repeat an id (page rows + unread scan); each id counts once. A CoachHelm row older than `unreadSinceIso` is already
 * out of the unread count (SET-C7), so it expires without being taken off that count a second time.
 */
export function partitionExpiredReceipts(
  rows: ReadonlyArray<{ id: string; read_at: string | null; created_at?: string | null; data: Json | null }>,
  visibleInsightIds: ReadonlySet<string>,
  unreadSinceIso?: string,
): { expired: Set<string>; expiredUnread: number } {
  const expired = new Set<string>();
  let expiredUnread = 0;
  for (const r of rows) {
    if (expired.has(r.id)) continue;
    const insightId = insightIdOfReceipt(r.data);
    if (!insightId || visibleInsightIds.has(insightId)) continue;
    expired.add(r.id);
    const alreadyOut =
      !!unreadSinceIso && !!r.created_at && Date.parse(r.created_at) < Date.parse(unreadSinceIso) && !!readJsonObject(r.data).coachhelm_category;
    if (r.read_at == null && !alreadyOut) expiredUnread++;
  }
  return { expired, expiredUnread };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The conversation a stored link opens (`?conversation=<id>`, the message fan-out's deep link), or null. */
export function conversationIdOf(actionUrl: string | null): string | null {
  if (!actionUrl) return null;
  const query = (actionUrl.split('#')[0] ?? '').split('?')[1];
  if (!query) return null;
  const id = new URLSearchParams(query).get('conversation');
  return id && UUID.test(id) ? id : null;
}

const PLAN_PATH = /^\/golf\/dashboard\/practice\/plan\/([^/?#]+)/;

/**
 * Where a row's team can be read from. Neither table has a team column: a `notifications` row may name one in its data
 * (`team_join`), and the rest link to something that belongs to a team, read in one batch per kind. Without it a head
 * coach on two teams opened the other team's event, task or plan on this team, which said it had been removed.
 */
export function notificationTeamRef(row: { action_url: string | null; data?: Json | null }): NotificationTeamRef | null {
  const teamId = readJsonObject(row.data ?? null).team_id;
  if (typeof teamId === 'string' && UUID.test(teamId)) return { kind: 'team', id: teamId };
  // Where the bell opens it, not the stored address: an older "focus area got worse" is rewritten to its player there.
  const url = notificationActionUrl({ action_url: row.action_url, data: row.data ?? null });
  const conversation = conversationIdOf(url);
  if (conversation) return { kind: 'conversation', id: conversation };
  const [path = '', query = ''] = (url?.split('#')[0] ?? '').split('?');
  const at = new URLSearchParams(query);
  const linked = (
    [
      ['event', path === '/golf/dashboard/calendar' ? at.get('event') : null],
      ['task', path === '/golf/dashboard/team-hub' && at.get('tab') === 'tasks' ? at.get('task') : null],
      ['player', path === '/golf/dashboard/stats' ? at.get('player') : null],
      ['plan', PLAN_PATH.exec(path)?.[1] ?? null],
    ] as const
  ).find(([, id]) => id && UUID.test(id));
  return linked?.[1] ? { kind: linked[0], id: linked[1] } : null;
}

/** The items for one team's screens: this team's, and those that name no team (a direct message, an unread team). */
export function forTeam<T extends Pick<UnifiedNotificationItem, 'team'>>(items: readonly T[], teamId: string): T[] {
  return items.filter((i) => !i.team || i.team.id === teamId);
}
