'use server';

/**
 * ============================================================================
 * Unified in-app notifications feed — server actions
 * ----------------------------------------------------------------------------
 * Reads a merged, per-user feed across the two real notification pipelines
 * that already write rows but (until this file) had zero UI reader:
 *
 *   • `notifications`               — CoachHelm dispatch.ts + task-reminders.ts
 *   • `golf_calendar_notifications` — event/RSVP lifecycle (golf.ts)
 *
 * Own-rows only (RLS-scoped by `user_id = auth.uid()` on both tables, plus an
 * explicit `.eq('user_id', user.id)` filter here as defense-in-depth on every
 * query — never a service-role/admin client). All pure normalize/categorize/
 * merge/sort logic lives in `unified-notifications-model.ts` (a plain module —
 * a `'use server'` file may only export async server actions, so none of that
 * logic could live here directly).
 *
 * Auth-missing contract (mirrors alerts.ts / coach-notifications.ts): the
 * badge-adjacent reads in this file are polled from a client provider that
 * outlives logout/session-idle-expiry, so a missing session is an EXPECTED,
 * frequent state, not an incident. Those reads return a silent, honest
 * empty result (`success: true`, `authExpired: true`) instead of
 * `{success:false}` — the latter shape gets persisted to the Bridge by
 * `observeActionSoftFailure` on every single poll for the lifetime of a
 * stale tab.
 *
 * The feed itself (`getUnifiedNotifications`) is the exception: it is read
 * when the bell opens, the welcome loads and Team Hub loads, never polled,
 * and an empty success is drawn as "You're all caught up" / "Nothing new".
 * So a feed read that fails, or that has no session to read with, answers
 * `success: false` and each surface says the notifications didn't load
 * (placeholders audit, 3 Dec 2026, #2).
 * ========================================================================== */

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { visibleReadIds } from '@/lib/coachhelm/delivery/own-reads-client';
import {
  calendarUnreadCutoffIso,
  clampNotificationsLimit,
  composeFirstPage,
  insightIdOfReceipt,
  mergeAndSortNotifications,
  normalizeCalendarNotificationRow,
  partitionExpiredReceipts,
  normalizeNotificationRow,
  notificationTeamRef,
  type NotificationSource,
  type NotificationTeam,
  type NotificationTeamRef,
  type RawCalendarNotificationRow,
  type RawNotificationRow,
  type UnifiedNotificationItem,
  OLDER_KINDS,
  conversationIdOf,
  groupChatRows,
  type ChatName,
} from './unified-notifications-model';
import { BELL_CHAT_TYPE, bellCalendarUnread } from '@/lib/golf/bell-unread';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { describeError } from '@/lib/utils/describe-error';

export interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  /**
   * True when the caller has no live session. Several callers here (the
   * badge poll, a freshly-mounted feed panel) keep calling after logout /
   * idle-timeout expiry — see notification-badge-context.tsx — so this is an
   * honest "nothing to show", never a soft failure worth Bridge noise.
   */
  authExpired?: boolean;
}

export interface UnifiedNotificationsResult {
  items: UnifiedNotificationItem[];
  /** Total unread across BOTH sources — independent of the fetched page/limit. */
  unreadCount: number;
}

// ============================================================================
// EXPIRED COACHHELM RECEIPTS (audit row 53)
// ----------------------------------------------------------------------------
// A receipt points at an insight via data.insightId. When that insight is later
// archived, dismissed or otherwise hidden (5 of 90 prod receipts), the tap
// lands on nothing, yet the row stayed unread forever. Read-side expiry: such
// receipts are dropped from the feed and from the unread count. No row is
// deleted. Fails open: on any query error nothing is treated as expired.
// ============================================================================

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** SET-C7: a CoachHelm row older than the calendar's cutoff no longer counts as unread; every other kind still does. */
const countsAsUnread = () => `data->>coachhelm_category.is.null,created_at.gte.${calendarUnreadCutoffIso()}`;

const RECEIPT_EXPIRY_SCAN_LIMIT = 500;
/** Ids of the user's CoachHelm receipts whose insight is no longer visible,
 *  and how many of those are unread. */
async function expiredReceipts(
  supabase: ServerClient,
  userId: string,
  pageRows: ReadonlyArray<{ id: string; read_at: string | null; created_at: string | null; data: RawNotificationRow['data'] }>,
): Promise<{ expired: Set<string>; expiredUnread: number }> {
  const none = { expired: new Set<string>(), expiredUnread: 0 };
  try {
    const { data: unreadRows, error } = await supabase
      .from('notifications')
      .select('id, read_at, created_at, data')
      .eq('user_id', userId)
      .is('read_at', null)
      .or(countsAsUnread())
      .not('data->>insightId', 'is', null)
      .limit(RECEIPT_EXPIRY_SCAN_LIMIT);
    if (error) return none;

    const rows = [...pageRows, ...((unreadRows ?? []) as typeof pageRows)];
    const insightIds = [...new Set(rows.map((r) => insightIdOfReceipt(r.data)).filter((id): id is string => !!id))];
    if (insightIds.length === 0) return none;

    const visible = await visibleReadIds(supabase, userId, insightIds);
    if (!visible) return none;
    return partitionExpiredReceipts(rows, visible, calendarUnreadCutoffIso());
  } catch {
    return none;
  }
}

/**
 * The team each item is for (coach audit 13 Nov 2026, §2 and §7: with Guilford active, the bell showed Demo University's
 * messages with nothing to say whose they were). Neither table has a team column: a message's team is its conversation's,
 * read with the team's name in one embedded read, beside the names of teams a row's data names. Never fails the feed: a
 * read that errors or throws leaves every item with no team, and is logged.
 */
async function withTeams(
  supabase: ServerClient,
  items: UnifiedNotificationItem[],
  refs: ReadonlyMap<string, NotificationTeamRef>,
): Promise<UnifiedNotificationItem[]> {
  const keyOf = (i: Pick<UnifiedNotificationItem, 'source' | 'id'>) => `${i.source}:${i.id}`;
  const wanted = items.map((i) => refs.get(keyOf(i))).filter((r): r is NotificationTeamRef => !!r);
  if (!wanted.length) return items.map((i) => ({ ...i, team: null }));
  const conversationIds = [...new Set(wanted.filter((r) => r.kind === 'conversation').map((r) => r.id))];
  const teamIds = [...new Set(wanted.filter((r) => r.kind === 'team').map((r) => r.id))];
  const byConversation = new Map<string, NotificationTeam | null>();
  const byTeam = new Map<string, NotificationTeam>();
  try {
    const [conversations, teams] = await Promise.all([
      conversationIds.length
        ? supabase.from('golf_conversations').select('id, team:golf_teams(id, name)').in('id', conversationIds)
        : Promise.resolve({ data: [], error: null }),
      teamIds.length ? supabase.from('golf_teams').select('id, name').in('id', teamIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (conversations.error) throw conversations.error;
    if (teams.error) throw teams.error;
    for (const c of conversations.data ?? []) byConversation.set(c.id, c.team ? { id: c.team.id, name: c.team.name } : null);
    for (const t of teams.data ?? []) byTeam.set(t.id, { id: t.id, name: t.name });
  } catch (error) {
    await logServerError(`getUnifiedNotifications: team lookup failed: ${describeError(error)}`, {
      action: 'getUnifiedNotifications',
      featureArea: 'notifications',
    });
    return items.map((i) => ({ ...i, team: null }));
  }
  return items.map((i) => {
    const ref = refs.get(keyOf(i));
    const team = !ref ? null : ref.kind === 'team' ? byTeam.get(ref.id) : byConversation.get(ref.id);
    return { ...i, team: team ?? null };
  });
}

/** How many unread message rows the first page reads to count each chat's; past this a count stops growing. */
const UNREAD_CHAT_ROWS = 500;

/** The bell's message rows: every unread one (newest first, capped) and the newest read ones, for chats with none unread. */
async function readChatRows(supabase: ServerClient, userId: string, cutoff: string, limit: number) {
  const rows = () =>
    supabase
      .from('golf_calendar_notifications')
      .select('id, notification_type, title, message, action_url, created_at, read_at')
      .eq('user_id', userId)
      .eq('notification_type', BELL_CHAT_TYPE)
      .gte('created_at', cutoff)
      .order('created_at', { ascending: false });
  const [unread, read] = await Promise.all([rows().is('read_at', null).limit(UNREAD_CHAT_ROWS), rows().not('read_at', 'is', null).limit(limit)]);
  return { data: [...(unread.data ?? []), ...(read.data ?? [])], error: unread.error ?? read.error };
}

/** The names of the chats those rows belong to. A failed read leaves each named by its sender, and is logged. */
async function chatNames(supabase: ServerClient, items: readonly UnifiedNotificationItem[]): Promise<ReadonlyMap<string, ChatName>> {
  const ids = [...new Set(items.map((i) => conversationIdOf(i.action_url)).filter((id): id is string => !!id))];
  if (!ids.length) return new Map();
  try {
    const { data, error } = await supabase.from('golf_conversations').select('id, title, is_team_chat, is_team_channel').in('id', ids);
    if (error) throw error;
    return new Map((data ?? []).map((c) => [c.id, { title: c.title, group: !!(c.is_team_chat || c.is_team_channel) }]));
  } catch (error) {
    await logServerError(`getUnifiedNotifications: chat names failed: ${describeError(error)}`, { action: 'getUnifiedNotifications', featureArea: 'notifications' });
    return new Map();
  }
}

// ============================================================================
// GET UNIFIED NOTIFICATIONS (the feed panel + home "Latest" module)
// ============================================================================

async function getUnifiedNotificationsImpl(
  params: { limit?: number; before?: string } = {},
): Promise<ActionResult<UnifiedNotificationsResult>> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // No session (or one the auth server couldn't confirm) is not an empty feed: nothing was read (see the header).
    return { success: false, error: 'Not signed in', authExpired: true };
  }

  const limit = clampNotificationsLimit(params.limit);
  const before = params.before;

  try {
    let notificationsQuery = supabase
      .from('notifications')
      .select('id, type, title, body, action_url, created_at, read_at, data')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (before) notificationsQuery = notificationsQuery.lt('created_at', before);

    // Calendar rows older than the cutoff no longer count as unread and are
    // collapsed into one summary item on the first page (audit row 56).
    const calendarCutoff = calendarUnreadCutoffIso();

    let calendarQuery = supabase
      .from('golf_calendar_notifications')
      .select('id, notification_type, title, message, action_url, created_at, read_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (before) calendarQuery = calendarQuery.lt('created_at', before);
    // The first page shows one row per chat (item 67), from message rows read on their own below.
    else calendarQuery = calendarQuery.gte('created_at', calendarCutoff).neq('notification_type', BELL_CHAT_TYPE);
    const messageRows = before ? Promise.resolve({ data: [], error: null }) : readChatRows(supabase, user.id, calendarCutoff, limit);

    const [notificationsResult, calendarResult, messagesResult, notificationsUnread, calendarUnread, staleReads] = await Promise.all([
      notificationsQuery,
      calendarQuery,
      messageRows,
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('read_at', null)
        .or(countsAsUnread()),
      bellCalendarUnread(supabase, user.id) as PromiseLike<{ count: number | null; error: { message?: string; code?: string } | null }>,
      // How many rows are older than the cutoff, then how many of those are each kind the summary names apart.
      Promise.all(
        [null, ...OLDER_KINDS].map((kind): PromiseLike<{ count: number | null; error: { message?: string; code?: string } | null }> => {
          if (before) return Promise.resolve({ count: 0, error: null });
          const older = supabase
            .from('golf_calendar_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .lt('created_at', calendarCutoff);
          return kind ? older.eq('notification_type', kind) : older;
        }),
      ),
    ]);
    const staleCalendar = {
      count: staleReads[0]?.count ?? 0,
      error: staleReads.find((read) => read.error)?.error ?? null,
    };

    // Any read that failed fails the feed: what loaded alone would draw a short list, or "You're all caught up", for a
    // feed that wasn't read whole, and its unread count would be short too (placeholders audit, 3 Dec 2026, #2).
    const failedReads = (
      [
        ['notifications', notificationsResult.error],
        ['golf_calendar_notifications', calendarResult.error],
        ['golf_calendar_notifications message rows', messagesResult.error],
        ['notifications unread count', notificationsUnread.error],
        ['golf_calendar_notifications unread count', calendarUnread.error],
        ['golf_calendar_notifications older count', staleCalendar.error],
      ] as const
    ).filter(([, error]) => error);
    if (failedReads.length) {
      await logServerError(
        `getUnifiedNotifications: ${failedReads.map(([read, error]) => `${read} query failed: ${error?.message}`).join('; ')}`,
        {
          action: 'getUnifiedNotifications',
          featureArea: 'notifications',
          extra: { errorCode: failedReads[0]?.[1]?.code, failedReads: failedReads.map(([read, error]) => `${read}: ${error?.code}`) },
        },
      );
      return { success: false, error: 'Failed to load notifications' };
    }

    const notificationRows = (notificationsResult.data ?? []) as RawNotificationRow[];
    const { expired, expiredUnread } = await expiredReceipts(supabase, user.id, notificationRows);

    const notificationItems = notificationRows
      .filter((row) => !expired.has(row.id))
      .map((row) => normalizeNotificationRow(row));
    const chatRows = (messagesResult.data ?? []) as RawCalendarNotificationRow[];
    const calendarRows = [...((calendarResult.data ?? []) as RawCalendarNotificationRow[]), ...chatRows];
    const eventItems = ((calendarResult.data ?? []) as RawCalendarNotificationRow[]).map((row) => normalizeCalendarNotificationRow(row));
    const chatItems = chatRows.map((row) => normalizeCalendarNotificationRow(row));
    const calendarItems = before ? eventItems : [...eventItems, ...groupChatRows(chatItems, await chatNames(supabase, chatItems))];
    const teamRefs = new Map<string, NotificationTeamRef>();
    for (const row of notificationRows) {
      const ref = notificationTeamRef(row);
      if (ref) teamRefs.set(`notifications:${row.id}`, ref);
    }
    for (const row of calendarRows) {
      const ref = notificationTeamRef(row);
      if (ref) teamRefs.set(`golf_calendar_notifications:${row.id}`, ref);
    }
    const page = before
      ? mergeAndSortNotifications(notificationItems, calendarItems, limit)
      : composeFirstPage({
          notifications: notificationItems,
          calendar: calendarItems,
          staleCalendarCount: staleCalendar.count,
          staleByKind: Object.fromEntries(OLDER_KINDS.map((kind, i) => [kind, staleReads[i + 1]?.count ?? 0])),
          limit,
        });
    const items = await withTeams(supabase, page, teamRefs);

    const unreadCount =
      Math.max(0, (notificationsUnread.count ?? 0) - expiredUnread) + (calendarUnread.count ?? 0);

    return { success: true, data: { items, unreadCount } };
  } catch (error) {
    await logServerError(`getUnifiedNotifications failed: ${describeError(error)}`, {
      action: 'getUnifiedNotifications',
      featureArea: 'notifications',
    });
    return { success: false, error: 'Failed to load notifications' };
  }
}

const observedGetUnifiedNotifications = withAdminObserved(
  'getUnifiedNotifications',
  { sport: 'golf', feature: 'notifications' },
  getUnifiedNotificationsImpl,
);

export async function getUnifiedNotifications(
  params: { limit?: number; before?: string } = {},
): Promise<ActionResult<UnifiedNotificationsResult>> {
  return observedGetUnifiedNotifications(params);
}

// ============================================================================
// GET UNREAD COUNT (lightweight — for the badge poll's existing 45s cycle;
// `golf_calendar_notifications` unread is already covered by
// getCoachNotificationCounts/getPlayerNotificationCounts' `calendarNotifications`
// field, so this covers ONLY the `notifications` table to avoid a redundant
// second count of the same rows on every poll tick).
// ============================================================================

async function getNotificationsUnreadCountImpl(): Promise<ActionResult<{ unread: number }>> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: true, data: { unread: 0 }, authExpired: true };
  }

  try {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .is('read_at', null)
      .or(countsAsUnread());

    if (error) {
      return { success: false, error: 'Failed to fetch unread count' };
    }

    // Same expiry as the feed, so the badge never counts a receipt the feed hides.
    const { expiredUnread } = await expiredReceipts(supabase, user.id, []);
    return { success: true, data: { unread: Math.max(0, (count ?? 0) - expiredUnread) } };
  } catch (error) {
    await logServerError(`getNotificationsUnreadCount failed: ${describeError(error)}`, {
      action: 'getNotificationsUnreadCount',
      featureArea: 'notifications',
    });
    return { success: false, error: 'Failed to fetch unread count' };
  }
}

const observedGetNotificationsUnreadCount = withAdminObserved(
  'getNotificationsUnreadCount',
  { sport: 'golf', feature: 'notifications' },
  getNotificationsUnreadCountImpl,
);

export async function getNotificationsUnreadCount(): Promise<ActionResult<{ unread: number }>> {
  return observedGetNotificationsUnreadCount();
}

// ============================================================================
// MARK ONE READ
// ============================================================================

async function markNotificationReadImpl(id: string, source: NotificationSource): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: true, authExpired: true };
  }

  try {
    const readAt = new Date().toISOString();

    if (source === 'notifications') {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true, read_at: readAt })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('golf_calendar_notifications')
        .update({ read_at: readAt })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;
    }

    revalidatePath('/golf/dashboard');
    return { success: true };
  } catch (error) {
    await logServerError(`markNotificationRead failed: ${describeError(error)}`, {
      action: 'markNotificationRead',
      featureArea: 'notifications',
      extra: { source },
    });
    return { success: false, error: 'Failed to mark notification read' };
  }
}

const observedMarkNotificationRead = withAdminObserved(
  'markNotificationRead',
  { sport: 'golf', feature: 'notifications' },
  markNotificationReadImpl,
);

export async function markNotificationRead(id: string, source: NotificationSource): Promise<ActionResult> {
  return observedMarkNotificationRead(id, source);
}

/** A chat's grouped row (item 67): marks each of the caller's own calendar rows in it. */
async function markNotificationRowsReadImpl(ids: string[]): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: true, authExpired: true };
  }

  try {
    const readAt = new Date().toISOString();
    for (const chunk of chunkIds(ids.slice(0, UNREAD_CHAT_ROWS))) {
      const { error } = await supabase
        .from('golf_calendar_notifications')
        .update({ read_at: readAt })
        .in('id', chunk)
        .eq('user_id', user.id);
      if (error) throw error;
    }
    revalidatePath('/golf/dashboard');
    return { success: true };
  } catch (error) {
    await logServerError(`markNotificationRowsRead failed: ${describeError(error)}`, {
      action: 'markNotificationRowsRead',
      featureArea: 'notifications',
    });
    return { success: false, error: 'Failed to mark notification read' };
  }
}

const observedMarkNotificationRowsRead = withAdminObserved(
  'markNotificationRowsRead',
  { sport: 'golf', feature: 'notifications' },
  markNotificationRowsReadImpl,
);

export async function markNotificationRowsRead(ids: string[]): Promise<ActionResult> {
  return observedMarkNotificationRowsRead(ids);
}

// ============================================================================
// MARK ALL READ (both sources, own rows only)
// ============================================================================

async function markAllNotificationsReadImpl(): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: true, authExpired: true };
  }

  try {
    const readAt = new Date().toISOString();
    const [notificationsUpdate, calendarUpdate] = await Promise.all([
      supabase
        .from('notifications')
        .update({ read: true, read_at: readAt })
        .eq('user_id', user.id)
        .is('read_at', null),
      supabase
        .from('golf_calendar_notifications')
        .update({ read_at: readAt })
        .eq('user_id', user.id)
        .is('read_at', null),
    ]);

    if (notificationsUpdate.error) throw notificationsUpdate.error;
    if (calendarUpdate.error) throw calendarUpdate.error;

    revalidatePath('/golf/dashboard');
    return { success: true };
  } catch (error) {
    await logServerError(`markAllNotificationsRead failed: ${describeError(error)}`, {
      action: 'markAllNotificationsRead',
      featureArea: 'notifications',
    });
    return { success: false, error: 'Failed to mark all notifications read' };
  }
}

const observedMarkAllNotificationsRead = withAdminObserved(
  'markAllNotificationsRead',
  { sport: 'golf', feature: 'notifications' },
  markAllNotificationsReadImpl,
);

export async function markAllNotificationsRead(): Promise<ActionResult> {
  return observedMarkAllNotificationsRead();
}
