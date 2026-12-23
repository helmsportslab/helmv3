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
  composeOlderCalendarPage,
  insightIdOfReceipt,
  mergeAndSortNotifications,
  normalizeCalendarNotificationRow,
  partitionExpiredReceipts,
  normalizeNotificationRow,
  notificationTeamRef,
  type NotificationSource,
  type NotificationTeam,
  type NotificationTeamRef,
  type NotificationTeamRefKind,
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

const RECEIPT_EXPIRY_SCAN_LIMIT = 500;
/** Ids of the user's CoachHelm receipts whose insight is no longer visible,
 *  and how many of those are unread. */
async function expiredReceipts(
  supabase: ServerClient,
  userId: string,
  pageRows: ReadonlyArray<{ id: string; read_at: string | null; data: RawNotificationRow['data'] }>,
): Promise<{ expired: Set<string>; expiredUnread: number }> {
  const none = { expired: new Set<string>(), expiredUnread: 0 };
  try {
    const { data: unreadRows, error } = await supabase
      .from('notifications')
      .select('id, read_at, data')
      .eq('user_id', userId)
      .is('read_at', null)
      .not('data->>insightId', 'is', null)
      .limit(RECEIPT_EXPIRY_SCAN_LIMIT);
    if (error) return none;

    const rows = [...pageRows, ...((unreadRows ?? []) as typeof pageRows)];
    const insightIds = [...new Set(rows.map((r) => insightIdOfReceipt(r.data)).filter((id): id is string => !!id))];
    if (insightIds.length === 0) return none;

    const visible = await visibleReadIds(supabase, userId, insightIds);
    if (!visible) return none;
    return partitionExpiredReceipts(rows, visible);
  } catch {
    return none;
  }
}

interface NotificationsParams {
  limit?: number;
  before?: string;
  /** Reads the calendar updates older than the cutoff instead, past this many already listed. */
  olderCalendarSkip?: number;
}

/** Where each kind of thing a row can be about lives; every one has its team on it. */
const TEAM_TABLES = [
  ['conversation', 'golf_conversations'],
  ['event', 'golf_events'],
  ['task', 'golf_tasks'],
  ['qualifier', 'golf_qualifiers'],
  ['tournament', 'golf_tournaments'],
  ['round', 'golf_rounds'],
] as const satisfies ReadonlyArray<readonly [NotificationTeamRefKind, string]>;

/**
 * The team each item is for (coach audit 13 Nov 2026, §2 and §7: with Guilford active, the bell showed Demo University's
 * messages with nothing to say whose they were). Neither table has a team column: a row's team is that of what it is about
 * (its conversation, event, task, qualifier, tournament or round), read with the team's name in one embedded read for each
 * kind on the page, beside the names of teams a row's data names. Never fails the feed: a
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
  const teamOf = new Map<string, NotificationTeam | null>();
  const idsOf = (kind: NotificationTeamRefKind) => [...new Set(wanted.filter((r) => r.kind === kind).map((r) => r.id))];
  const teamIds = idsOf('team');
  try {
    await Promise.all([
      ...TEAM_TABLES.map(async ([kind, table]) => {
        const ids = idsOf(kind);
        if (!ids.length) return;
        const { data, error } = await supabase.from(table).select('id, team:golf_teams(id, name)').in('id', ids);
        if (error) throw error;
        for (const row of (data ?? []) as Array<{ id: string; team: NotificationTeam | null }>) {
          teamOf.set(`${kind}:${row.id}`, row.team ? { id: row.team.id, name: row.team.name } : null);
        }
      }),
      (async () => {
        if (!teamIds.length) return;
        const { data, error } = await supabase.from('golf_teams').select('id, name').in('id', teamIds);
        if (error) throw error;
        for (const t of data ?? []) teamOf.set(`team:${t.id}`, { id: t.id, name: t.name });
      })(),
    ]);
  } catch (error) {
    await logServerError(`getUnifiedNotifications: team lookup failed: ${describeError(error)}`, {
      action: 'getUnifiedNotifications',
      featureArea: 'notifications',
    });
    return items.map((i) => ({ ...i, team: null }));
  }
  return items.map((i) => {
    const ref = refs.get(keyOf(i));
    return { ...i, team: (ref && teamOf.get(`${ref.kind}:${ref.id}`)) ?? null };
  });
}

// ============================================================================
// GET UNIFIED NOTIFICATIONS (the feed panel + home "Latest" module)
// ============================================================================

const CALENDAR_COLUMNS = 'id, notification_type, title, message, action_url, created_at, read_at, event_id';

/** The calendar updates the first page's last line stands for, `skip` of them already listed (SET-C66). */
async function olderCalendarPage(supabase: ServerClient, userId: string, skip: number, limit: number): Promise<ActionResult<UnifiedNotificationsResult>> {
  const cutoffIso = calendarUnreadCutoffIso();
  // Several can share one time (a series written at once), so the page is by place in a settled order, never by time.
  const { data, count, error } = await supabase
    .from('golf_calendar_notifications')
    .select(CALENDAR_COLUMNS, { count: 'exact' })
    .eq('user_id', userId)
    .lt('created_at', cutoffIso)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(skip, skip + limit - 1);
  if (error) {
    await logServerError(`getUnifiedNotifications: older calendar query failed: ${error.message}`, {
      action: 'getUnifiedNotifications',
      featureArea: 'notifications',
      extra: { errorCode: error.code },
    });
    return { success: false, error: 'Failed to load notifications' };
  }
  const rows = (data ?? []) as RawCalendarNotificationRow[];
  const refs = new Map<string, NotificationTeamRef>();
  for (const row of rows) {
    const ref = notificationTeamRef(row);
    if (ref) refs.set(`golf_calendar_notifications:${row.id}`, ref);
  }
  const page = composeOlderCalendarPage({ calendar: rows.map(normalizeCalendarNotificationRow), total: count ?? 0, skip, cutoffIso });
  return { success: true, data: { items: await withTeams(supabase, page, refs), unreadCount: 0 } };
}

async function getUnifiedNotificationsImpl(
  params: NotificationsParams = {},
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
    if (params.olderCalendarSkip !== undefined) {
      const skip = Number.isFinite(params.olderCalendarSkip) ? Math.max(0, Math.floor(params.olderCalendarSkip)) : 0;
      return await olderCalendarPage(supabase, user.id, skip, limit);
    }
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
      .select(CALENDAR_COLUMNS)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (before) calendarQuery = calendarQuery.lt('created_at', before);
    else calendarQuery = calendarQuery.gte('created_at', calendarCutoff);

    const [notificationsResult, calendarResult, notificationsUnread, calendarUnread, staleCalendar] = await Promise.all([
      notificationsQuery,
      calendarQuery,
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('read_at', null),
      supabase
        .from('golf_calendar_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('read_at', null)
        .gte('created_at', calendarCutoff),
      before
        ? Promise.resolve({ count: 0, error: null })
        : supabase
            .from('golf_calendar_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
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
  params: NotificationsParams = {},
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
      .is('read_at', null);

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
