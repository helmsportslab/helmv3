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
import { readAppIconNumber } from '@/lib/golf/app-icon-number';
import { notificationFacts, type NoticeRow } from '@/lib/golf/notification-details';
import { countUnreadNotifications, countsAsUnread, expiredReceipts } from '@/lib/golf/bell-count';
import {
  MESSAGE_NOTIFICATION_TYPE,
  calendarUnreadCutoffIso,
  clampNotificationsLimit,
  composeFirstPage,
  conversationIdOf,
  mergeAndSortNotifications,
  normalizeCalendarNotificationRow,
  normalizeNotificationRow,
  notificationTeamRef,
  withChatName,
  type NotificationSource,
  type NotificationTeam,
  type NotificationTeamRef,
  type RawCalendarNotificationRow,
  type RawNotificationRow,
  type UnifiedNotificationItem,
} from './unified-notifications-model';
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

/**
 * The team each item is for (coach audit 13 Nov 2026, §2 and §7: with Guilford active, the bell showed Demo University's
 * messages with nothing to say whose they were). Neither table has a team column: a message's team is its conversation's,
 * and an event's, task's, practice plan's or player's is read the same way, each kind in one embedded read with the
 * team's name, beside the names of teams a row's data names. Never fails the feed: a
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
  const idsOf = (kind: NotificationTeamRef['kind']) => [...new Set(wanted.filter((r) => r.kind === kind).map((r) => r.id))];
  const conversationIds = idsOf('conversation');
  const teamIds = idsOf('team');
  const eventIds = idsOf('event');
  const taskIds = idsOf('task');
  const planIds = idsOf('plan');
  const playerIds = idsOf('player');
  const none = Promise.resolve({ data: [], error: null });
  const teamOf = new Map<string, NotificationTeam | null>();
  const refKey = (r: NotificationTeamRef) => `${r.kind}:${r.id}`;
  const chatNames = new Map<string, string>();
  try {
    const [conversations, teams, events, tasks, plans, members] = await Promise.all([
      conversationIds.length
        ? supabase.from('golf_conversations').select('id, title, is_team_chat, team:golf_teams(id, name)').in('id', conversationIds)
        : none,
      teamIds.length ? supabase.from('golf_teams').select('id, name').in('id', teamIds) : none,
      eventIds.length ? supabase.from('golf_events').select('id, team:golf_teams(id, name)').in('id', eventIds) : none,
      taskIds.length ? supabase.from('golf_tasks').select('id, team:golf_teams(id, name)').in('id', taskIds) : none,
      planIds.length ? supabase.from('golf_practice_plans').select('id, team:golf_teams(id, name)').in('id', planIds) : none,
      playerIds.length
        ? supabase.from('golf_team_members').select('player_id, team:golf_teams(id, name)').in('player_id', playerIds).eq('status', 'active')
        : none,
    ]);
    const failed = conversations.error ?? teams.error ?? events.error ?? tasks.error ?? plans.error ?? members.error;
    // One kind that can't be read leaves the others their teams.
    if (failed) {
      await logServerError(`getUnifiedNotifications: team lookup failed: ${describeError(failed)}`, {
        action: 'getUnifiedNotifications',
        featureArea: 'notifications',
      });
    }
    for (const c of conversations.data ?? []) {
      teamOf.set(`conversation:${c.id}`, c.team ? { id: c.team.id, name: c.team.name } : null);
      const name = c.title?.trim() || (c.is_team_chat ? 'Team chat' : '');
      if (name) chatNames.set(c.id, name);
    }
    for (const t of teams.data ?? []) teamOf.set(`team:${t.id}`, { id: t.id, name: t.name });
    for (const [kind, rows] of [['event', events.data], ['task', tasks.data], ['plan', plans.data]] as const) {
      for (const r of rows ?? []) teamOf.set(`${kind}:${r.id}`, r.team);
    }
    // A player on two teams belongs to neither alone: their stats open on the team on screen.
    for (const m of members.data ?? []) teamOf.set(`player:${m.player_id}`, teamOf.has(`player:${m.player_id}`) ? null : m.team);
  } catch (error) {
    await logServerError(`getUnifiedNotifications: team lookup failed: ${describeError(error)}`, {
      action: 'getUnifiedNotifications',
      featureArea: 'notifications',
    });
    return items.map((i) => ({ ...i, team: null }));
  }
  return items.map((i) => {
    const ref = refs.get(keyOf(i));
    const team = ref ? teamOf.get(refKey(ref)) : null;
    const chat = (ref?.kind === 'conversation' && chatNames.get(ref.id)) || null;
    return { ...withChatName(i, chat), ...(chat ? { chat } : {}), team: team ?? null };
  });
}

/** What `notificationFacts` needs of each listed item: the writer's own kind, and the player a team notice names. */
function noticeRows(page: readonly UnifiedNotificationItem[], notices: readonly RawNotificationRow[], calendar: readonly RawCalendarNotificationRow[]): NoticeRow[] {
  const kindOf = new Map(calendar.map((r) => [`golf_calendar_notifications:${r.id}`, r.notification_type]));
  // Someone who left is not introduced again (their class year, where they are from): that notice keeps its words alone.
  const playerOf = new Map(notices.map((r) => [`notifications:${r.id}`, r.data && typeof r.data === 'object' && !Array.isArray(r.data) && !r.data.left ? r.data.player_id : null]));
  return page.map((item) => {
    const key = `${item.source}:${item.id}`;
    const player = playerOf.get(key);
    return { key, item, kind: kindOf.get(key) ?? null, playerId: typeof player === 'string' ? player : null };
  });
}

// ============================================================================
// GET UNIFIED NOTIFICATIONS (the feed panel + home "Latest" module)
// ============================================================================

async function getUnifiedNotificationsImpl(
  params: { limit?: number; before?: string; details?: boolean } = {},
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
    else calendarQuery = calendarQuery.gte('created_at', calendarCutoff);

    const [notificationsResult, calendarResult, notificationsUnread, calendarUnread, staleCalendar, staleMessages] = await Promise.all([
      notificationsQuery,
      calendarQuery,
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('read_at', null)
        .or(countsAsUnread()),
      supabase
        .from('golf_calendar_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('read_at', null)
        .neq('notification_type', MESSAGE_NOTIFICATION_TYPE)
        .gte('created_at', calendarCutoff),
      before
        ? Promise.resolve({ count: 0, error: null })
        : supabase
            .from('golf_calendar_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .neq('notification_type', MESSAGE_NOTIFICATION_TYPE)
            .lt('created_at', calendarCutoff),
      before
        ? Promise.resolve({ count: 0, error: null })
        : supabase
            .from('golf_calendar_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .eq('notification_type', MESSAGE_NOTIFICATION_TYPE)
            .lt('created_at', calendarCutoff),
    ]);

    // Any read that failed fails the feed: what loaded alone would draw a short list, or "You're all caught up", for a
    // feed that wasn't read whole, and its unread count would be short too (placeholders audit, 3 Dec 2026, #2).
    const failedReads = (
      [
        ['notifications', notificationsResult.error],
        ['golf_calendar_notifications', calendarResult.error],
        ['notifications unread count', notificationsUnread.error],
        ['golf_calendar_notifications unread count', calendarUnread.error],
        ['golf_calendar_notifications older count', staleCalendar.error],
        ['golf_calendar_notifications older messages count', staleMessages.error],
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
    const calendarRows = (calendarResult.data ?? []) as RawCalendarNotificationRow[];
    const calendarItems = calendarRows.map((row) => normalizeCalendarNotificationRow(row));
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
          staleCalendarCount: staleCalendar.count ?? 0,
          staleMessageCount: staleMessages.count ?? 0,
          limit,
        });
    const [teamed, about] = await Promise.all([
      withTeams(supabase, page, teamRefs),
      params.details ? notificationFacts(supabase, user.id, noticeRows(page, notificationRows, calendarRows)) : null,
    ]);
    const items = about ? teamed.map((i) => ({ ...i, ...about.get(`${i.source}:${i.id}`) })) : teamed;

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
  /** `details`: also read what each item is about, for the bell's cards. */
  params: { limit?: number; before?: string; details?: boolean } = {},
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
    // Same expiry as the feed, so the badge never counts a receipt the feed hides.
    const unread = await countUnreadNotifications(supabase, user.id);
    if (unread === null) return { success: false, error: 'Failed to fetch unread count' };
    return { success: true, data: { unread } };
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
// THE NUMBER ON THE PHONE'S APP ICON (messages-18): Messages and the bell, every team's. `null`: couldn't be read.
// ============================================================================

async function getAppIconNumberImpl(): Promise<number | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? readAppIconNumber(supabase, user.id, { onBehalf: false }) : null;
}

const observedGetAppIconNumber = withAdminObserved(
  'getAppIconNumber',
  { sport: 'golf', feature: 'notifications' },
  getAppIconNumberImpl,
);

export async function getAppIconNumber(): Promise<number | null> {
  return observedGetAppIconNumber();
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
      const row = await supabase
        .from('golf_calendar_notifications')
        .select('notification_type, action_url, created_at')
        .eq('id', id)
        .eq('user_id', user.id)
        .maybeSingle();
      if (row.error) throw row.error;
      const { error } = await supabase
        .from('golf_calendar_notifications')
        .update({ read_at: readAt })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;
      // A chat is one line in the bell (`joinMessagesByChat`), so reading it reads its earlier rows too. A message that
      // came in after the line was drawn stays unread.
      const chat = row.data;
      if (chat?.created_at && chat.notification_type === MESSAGE_NOTIFICATION_TYPE && conversationIdOf(chat.action_url)) {
        const earlier = await supabase
          .from('golf_calendar_notifications')
          .update({ read_at: readAt })
          .eq('user_id', user.id)
          .eq('notification_type', MESSAGE_NOTIFICATION_TYPE)
          .eq('action_url', chat.action_url!)
          .lte('created_at', chat.created_at)
          .is('read_at', null);
        if (earlier.error) throw earlier.error;
      }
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

// ============================================================================
// MARK ALL READ (both sources, own rows only)
// ============================================================================

/** A timestamp as Postgres hands it back, kept whole: its microseconds decide what counts as already there. */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/;

async function markAllNotificationsReadImpl(upTo?: string): Promise<ActionResult> {
  if (upTo !== undefined && (typeof upTo !== 'string' || !TIMESTAMP.test(upTo))) {
    return { success: false, error: 'Failed to mark all notifications read' };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: true, authExpired: true };
  }

  try {
    const readAt = new Date().toISOString();
    let notificationsWrite = supabase
      .from('notifications')
      .update({ read: true, read_at: readAt })
      .eq('user_id', user.id)
      .is('read_at', null);
    let calendarWrite = supabase
      .from('golf_calendar_notifications')
      .update({ read_at: readAt })
      .eq('user_id', user.id)
      .is('read_at', null);
    if (upTo) {
      notificationsWrite = notificationsWrite.lte('created_at', upTo);
      calendarWrite = calendarWrite.lte('created_at', upTo);
    }
    const [notificationsUpdate, calendarUpdate] = await Promise.all([notificationsWrite, calendarWrite]);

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

/**
 * Marks every unread notification read. `upTo` is the newest one the person could see: the bell writes this once its
 * Undo has passed, and one that arrived in between is still theirs to read.
 */
export async function markAllNotificationsRead(upTo?: string): Promise<ActionResult> {
  return observedMarkAllNotificationsRead(upTo);
}
