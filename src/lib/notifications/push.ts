import { describeError } from '@/lib/utils/describe-error';
import 'server-only';

/**
 * SECURITY: this module intentionally has NO 'use server' directive. Per
 * Next.js's server-actions guidance, EVERY exported async function in a
 * 'use server' file becomes a public, directly-POSTable endpoint — keyed by
 * its build-time action id, and registered whether or not any client
 * component imports it. Both exports here (`sendPushNotification`,
 * `sendBulkPushNotification`) read `device_tokens` with createAdminClient()
 * (full RLS bypass) on a caller-supplied userId and then fan out to the paid
 * APNs/FCM edge functions, so as actions they would let anyone deliver a
 * spoofed push to any user's real devices. Their auth is the CALLER's:
 * every real call site (server actions under src/app/golf/actions/**, the
 * v3 notification dispatch, the event-reminders cron) derives userId from
 * the DB or an authenticated session before calling in. Keep this a plain
 * server module — the same shape src/lib/notifications/email.ts and
 * src/lib/notifications/golf-message-fanout.ts already use, and the same
 * rationale spelled out at src/lib/golf/progress-drivers.ts:1-28. Import it
 * directly from server code (static or dynamic import); never re-export it
 * from a 'use server' file's export surface.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { surfaceHref } from '@/lib/golf/surface-registry';
import type { NotificationType, NotificationPreferences } from './types';
import { getUserNotificationPreferences } from './email';
import { decidedByCoachHelmList, gatedDelivery, type DeliveryNotificationKey } from '@/lib/coachhelm/v3/notifications/types';
import { logServerError, logServerEvent, logServerException } from '@/lib/server-error-logger';
import { readAppIconNumber } from '@/lib/golf/app-icon-number';
import { answerablePush } from '@/lib/native/push-answers';
import { recordPush } from '@/lib/observability/metrics';
import { helmLog } from '@/lib/observability/structured-log';
import { enqueueJob, isHelmQueueEnabled } from '@/lib/jobs/enqueue';
import { observeEdgeInvoke } from '@/lib/observability/supabase/observe-edge';
import { holdSpecFor } from './class-hold-core';
import { holdOrPass } from './class-hold';

/**
 * Maps a notification type to the `push_*` preference key that gates it.
 * `null` means there's no dedicated push preference for this type — it
 * always sends (matches the pre-existing default fall-through below).
 */
export function pushDeliveryKeyFor(type: NotificationType): DeliveryNotificationKey | null {
  switch (type) {
    case 'practice_plan':
    case 'tournament_lineup':
    case 'trip_changed':
      return 'push_events';
    case 'new_message':
      return 'push_messages';
    // Announcements had NO switch of their own in the settings matrix — the
    // Announcements row rendered an em-dash in the PUSH column — while still
    // pushing here under 'push_events'. So a user who turned off calendar
    // pushes silently lost announcement pushes too, including urgent and
    // acknowledgement-required ones, with nothing in the UI saying so. Same
    // defect as the CoachHelm one called out immediately below; this is the
    // twin that was missed.
    case 'team_announcement':
    case 'team_join_approved': // the team's own news, to one person
      return 'push_announcements';
    case 'qualifier_created':
    case 'qualifier_updated':
    case 'event_rsvp_reminder':
    case 'round_submitted':
      return 'push_events';
    // Was grouped under 'push_events' — copy/paste drift from before
    // CoachHelm push had its own settings toggle. A user who left
    // "CoachHelm AI" push ON but "Events & reminders" push OFF never
    // received insight pushes even though the switch they saved has
    // nothing to do with push_events.
    case 'coachhelm_insight':
      return 'push_coachhelm';
    case 'task_reminder':
    case 'task_assigned':
    case 'task_completed':
    case 'dev_plan_assigned':
      return 'push_task_reminders';
    default:
      return null;
  }
}

/**
 * Check if user wants push notifications for a specific type.
 *
 * Routed through `gatedDelivery` — the same single source of truth the
 * settings UI (FairwaySettingsGeneral) and `DELIVERY_NOTIFICATION_GROUPS`
 * are built around — so this can't drift from the toggle the user actually
 * sees again, and so `quiet_mode` (persisted on the same
 * users.notification_preferences row `prefs` is read from, even though it
 * isn't part of the `NotificationPreferences` shape) is honoured for push.
 */
export function shouldSendPush(
  type: NotificationType,
  prefs: NotificationPreferences,
  data?: Record<string, unknown> | null,
): boolean {
  const key = pushDeliveryKeyFor(type);
  if (!key) return true;
  // The player's CoachHelm list already said yes to this kind: only quiet mode is left to ask.
  if (decidedByCoachHelmList(type, data)) return gatedDelivery({ ...prefs, [key]: true }, key);
  return gatedDelivery(prefs, key);
}

/**
 * Generate push notification payload based on notification type
 */
export function generatePushPayload(
  type: NotificationType,
  data: Record<string, unknown>
): { title: string; body: string; data: Record<string, unknown> } {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  // Golf's practice plan: the caller's own words and link (N-00 Wiring gap 1).
  if (type === 'practice_plan' || type === 'tournament_lineup' || type === 'trip_changed') {
    return { title: String(data.title ?? 'Practice plan'), body: String(data.body ?? ''), data: { ...data, url: String(data.url ?? '/golf/dashboard') } };
  }
  // Deep-link contract (NAV-IA3): open the exact item when the sender supplies
  // its id, else the list it lives in.
  const idOf = (key: string): string | null => {
    const v = data[key];
    return typeof v === 'string' && /^[\w-]+$/.test(v) ? v : null;
  };

  switch (type) {
    case 'new_message': {
      // P260: deep-link to the originating thread when the caller supplies its id
      // (?conversation=<id>); fall back to the inbox root otherwise.
      const messagesUrl = data.conversationId
        ? `${baseUrl}/golf/dashboard/messages?conversation=${data.conversationId}`
        : `${baseUrl}/golf/dashboard/messages`;
      // A message kind with its own title (P-2: "Poll from Coach Reyes") passes `title`; plain messages don't.
      const ownTitle = typeof data.title === 'string' && data.title.trim() ? data.title : null;
      return {
        title: ownTitle ?? `Message from ${data.senderName || 'Someone'}`,
        body: String(data.preview || '').slice(0, 100),
        data: { url: messagesUrl, type },
      };
    }
    case 'team_announcement':
      return {
        title: typeof data.teamName === 'string' && data.teamName.trim() ? `Announcement from ${data.teamName.trim()}` : 'Team Announcement',
        body: String(data.title || ''),
        data: { url: idOf('announcementId') ? `${baseUrl}/golf/dashboard/team-hub?tab=ann&post=${idOf('announcementId')}` : `${baseUrl}/golf/dashboard/announcements`, type },
      };
    case 'task_assigned':
      return {
        title: 'New Task Assigned',
        body: String(data.taskTitle || ''),
        data: { url: idOf('taskId') ? `${baseUrl}/golf/dashboard/tasks?task=${idOf('taskId')}` : `${baseUrl}/golf/dashboard/tasks`, type },
      };
    case 'task_reminder':
      return {
        title: 'Task Reminder',
        body: `"${data.taskTitle}" is due ${typeof data.dueOn === 'string' && data.dueOn ? `on ${data.dueOn}` : 'soon'}`,
        data: { url: idOf('taskId') ? `${baseUrl}/golf/dashboard/tasks?task=${idOf('taskId')}` : `${baseUrl}/golf/dashboard/tasks`, type },
      };
    case 'event_rsvp_reminder':
      return {
        title: 'RSVP Reminder',
        body: `Please RSVP for ${data.eventName || 'an event'}`,
        data: {
          url: idOf('eventId')
            ? `${baseUrl}/golf/dashboard/calendar?event=${idOf('eventId')}`
            : `${baseUrl}/golf/dashboard/calendar`,
          type,
        },
      };
    case 'qualifier_created':
      return {
        title: 'New Qualifier Posted',
        body: String(data.qualifierName || ''),
        data: { url: `${baseUrl}/golf/dashboard/qualifiers${idOf('qualifierId') ? `/${idOf('qualifierId')}` : ''}`, type },
      };
    case 'round_submitted':
      return {
        title: `Round from ${data.playerName || 'a player'}`,
        body: `${data.playerName || 'A player'} shot ${data.totalScore}${data.scoreToPar ? ` (${Number(data.scoreToPar) > 0 ? '+' : ''}${data.scoreToPar})` : ''} at ${data.courseName || 'a course'}`,
        data: {
          // Without a round id, Stats (a coach's team view; /stats/team redirects there, GAP-R-10).
          url: idOf('roundId') ? `${baseUrl}/golf/dashboard/rounds/${idOf('roundId')}` : `${baseUrl}/golf/dashboard/stats`,
          type,
        },
      };
    case 'coachhelm_insight': {
      // Role-aware deep link. This used to hardcode `/golf/dashboard/coachhelm`
      // — the PLAYER-only front door — for every recipient, but the only sender
      // (insights.ts `triggerPlayerInsightsAfterRound`, which fires whenever a
      // player submits a round) resolves the TEAM COACH's user_id. So tapping
      // "New CoachHelm Insight" on a coach's phone deep-linked them into a page
      // that renders "This CoachHelm dashboard is the player view" with nothing
      // but a button back to Brief — the in-app dead end the owner reported on
      // 2026-08-26, reached through an OS notification instead. Coaches land on
      // the insights view of their own Signals surface (the same destination
      // FocusAreaCard sends a coach to); a player recipient keeps the player
      // front door. Hrefs come from the surface registry, never hand-written.
      const audience = data.audience === 'player' ? 'player' : 'coach';
      // The CoachHelm dispatcher (v3/notifications/dispatch.ts) sends its own
      // title, body and in-app path for each category. Without these the push
      // read "New CoachHelm Insight / New coaching insight available" for a
      // missed goal or a round review. Only same-site paths are taken.
      const ownTitle = typeof data.title === 'string' && data.title.trim() ? data.title : null;
      const ownBody = typeof data.body === 'string' && data.body.trim() ? data.body : null;
      const ownPath =
        typeof data.url === 'string' && /^\/golf\/[^/]/.test(data.url) ? data.url : null;
      return {
        title: ownTitle ?? 'New CoachHelm Insight',
        body: ownBody ?? String(data.insightTitle || 'New coaching insight available'),
        data: {
          url: `${baseUrl}${ownPath ?? (audience === 'coach' ? surfaceHref('insights') : surfaceHref('overview'))}`,
          type,
        },
      };
    }
    case 'qualifier_updated':
      // A selection-outcome notice (qualifying/player-notify.ts) composes its
      // own title/body per outcome; without this every player saw the same
      // "Qualifier Updated" whether selected, not selected or unscored.
      return {
        title: typeof data.title === 'string' && data.title.trim() ? data.title : 'Qualifier Updated',
        body:
          typeof data.body === 'string' && data.body.trim()
            ? data.body
            : String(data.qualifierName || 'A qualifier has been updated'),
        data: { url: `${baseUrl}/golf/dashboard/qualifiers${idOf('qualifierId') ? `/${idOf('qualifierId')}` : ''}`, type },
      };
    case 'task_completed':
      return {
        title: 'Task Completed',
        body: `${data.playerName || 'A player'} completed "${data.taskTitle || 'a task'}"`,
        data: { url: `${baseUrl}/golf/dashboard/tasks`, type },
      };
    case 'dev_plan_assigned':
      return {
        title: 'New Development Plan',
        body: String(data.planTitle || ''),
        // The player's plan tab directly, not the /my-development redirect shim.
        data: { url: `${baseUrl}${surfaceHref('tab-plan-player')}`, type },
      };
    case 'team_join_approved':
      return {
        title: "You're on the team",
        body: `${data.teamName ? `${data.teamName} let you in` : 'Your request was approved'}. Open the app to get started.`,
        data: { url: `${baseUrl}/golf/dashboard`, type },
      };
    case 'class_summary':
      // P-10: the one "While you were in class" push a release sends. The composer wrote the text; nothing is added here.
      return {
        title: typeof data.title === 'string' && data.title ? data.title : 'While you were in class',
        body: String(data.body || ''),
        data: { url: sameOrigin(data.link, baseUrl) ? String(data.link) : `${baseUrl}/golf/dashboard`, type },
      };
    default:
      return {
        title: typeof data.title === 'string' && data.title.trim() ? data.title : PLAIN_TITLE[type],
        body: typeof data.body === 'string' && data.body.trim() ? data.body : 'Open the app to see it.',
        data: { url: baseUrl, type },
      };
  }
}

/** The kinds with no words of their own above. A new kind won't compile until it has a title here or a case there. */
const PLAIN_TITLE: Record<'watchlist_add' | 'pipeline_stage_change' | 'camp_registration' | 'profile_view', string> = {
  watchlist_add: 'A coach added you to a watchlist',
  pipeline_stage_change: 'Your recruiting stage changed',
  camp_registration: 'New camp registration',
  profile_view: 'A coach viewed your profile',
};

/**
 * The stack a push joins on the lock screen (app-store-29). iOS groups by this name, so everything about one chat, event
 * or qualifier folds together and two chats stay apart. A sender's own `threadId` wins (`pushExtras`).
 */
export function pushThread(type: NotificationType, data: Record<string, unknown>): string {
  const about = (kind: string, key: string, rest: string) => {
    const id = data[key];
    return typeof id === 'string' && /^[\w-]+$/.test(id) ? `${kind}:${id}` : rest;
  };
  switch (type) {
    case 'new_message':
      return about('chat', 'conversationId', 'messages');
    case 'event_rsvp_reminder':
      return about('event', 'eventId', 'events');
    case 'qualifier_created':
    case 'qualifier_updated':
      return about('qualifier', 'qualifierId', 'qualifiers');
    case 'task_assigned':
    case 'task_reminder':
    case 'task_completed':
      return 'tasks';
    case 'practice_plan':
      // The plan's own page is its id: "published" and "changed" for one practice belong together.
      return typeof data.url === 'string' ? `practice:${data.url.split('/').pop()}` : 'practice';
    default:
      return type;
  }
}

/**
 * Send a push notification to a single user via the APNs Edge Function.
 *
 * SECURITY CONTRACT: `userId` MUST be server-sourced (authenticated session or
 * trusted DB lookup) — NEVER raw user input. The device-token read below uses
 * the service-role client (so it works from background notifier/cron contexts),
 * which BYPASSES RLS; a user-supplied `userId` would leak another user's device
 * tokens. All current callers pass DB-derived ids.
 */
/**
 * Emits `helm.push.*` (metrics.ts `recordPush`) + one `helmLog` line for
 * `sendPushNotification` — deliberately only for calls that actually TRIED
 * to reach a device. "User opted out" and "genuinely no registered devices"
 * both return `{ success: true }` at the call site (correct: nothing was
 * owed), but recording a `recordPush` attempt for either would inflate the
 * attempt counter with calls that were never real delivery attempts. Those
 * two get an `helmLog.info` line ONLY (`opted_out` / `no_devices`) so the
 * silence stays visible without corrupting what "attempt" means for this
 * metric — see the bulk-sender's own header comment on the neighboring
 * mistake this file already fixed once (reporting delivery that never
 * happened) for why an honest non-attempt still deserves a signal.
 */
function recordPushOutcome(
  type: NotificationType,
  outcome: 'success' | 'failure' | 'opted_out' | 'no_devices',
  errorCode?: string,
): void {
  const runtime = process.env.NEXT_RUNTIME;
  if (outcome === 'opted_out' || outcome === 'no_devices') {
    helmLog.info('push.send_skipped', {
      feature: 'push_notifications',
      action: type,
      result: outcome,
      runtime,
    });
    return;
  }
  recordPush({ feature: 'push_notifications', action: type, outcome, runtime, errorCode });
  helmLog[outcome === 'success' ? 'info' : 'warn']('push.send_finished', {
    feature: 'push_notifications',
    action: type,
    result: outcome,
    runtime,
    error_code: errorCode,
  });
}

/**
 * Send a push notification.
 *
 * Database Plan D6: when `HELM_QUEUE_ENABLED=true` and the pgmq facade
 * migration is applied, this enqueues the send onto the `push_send` queue
 * instead of sending inline. `enqueueJob` fails open (queue off or facade
 * missing), falling through to the exact inline path below, unchanged. The
 * jobs-consume route calls `sendPushNotificationDirect` (below), never this
 * function, so a queued send is never re-enqueued.
 */
export async function sendPushNotification(
  type: NotificationType,
  userId: string,
  data: Record<string, unknown>
): Promise<PushResult> {
  if (isHelmQueueEnabled()) {
    const result = await enqueueJob('push_send', { type, userId, data });
    if (result.queued) {
      return { success: true };
    }
    // fails open — fall through to the inline send below.
  }
  return sendPushNotificationDirect(type, userId, data);
}

/**
 * `delivered` is how many devices a push really reached. It is set only by the path that sent one: an opted-out user, a user with no device
 * and a push that was only queued all report `success: true` and leave it unset, so a caller that must know a push went out (the "Notified
 * anyway" stamp) checks `delivered`, never `success`.
 */
export type PushResult = { success: boolean; error?: string; delivered?: number };

/** `data` without the P-10 `hold` instruction (the same object when there is none). */
function stripHold(data: Record<string, unknown>): Record<string, unknown> {
  if (!('hold' in data)) return data;
  const rest = { ...data };
  delete rest.hold;
  return rest;
}

/**
 * P-10: APNs presentation fields a sender may attach to `data` (the release job's summary uses all four). They are forwarded to the edge
 * function only when present and well formed. Every push carries a thread (`pushThread`).
 */
function pushExtras(type: NotificationType, data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { threadId: pushThread(type, data) };
  const level = data.interruptionLevel;
  if (level === 'passive' || level === 'active' || level === 'time-sensitive') out.interruptionLevel = level;
  if (typeof data.threadId === 'string' && data.threadId) out.threadId = data.threadId;
  if (typeof data.collapseId === 'string' && data.collapseId) out.collapseId = data.collapseId;
  if (typeof data.relevanceScore === 'number' && Number.isFinite(data.relevanceScore)) out.relevanceScore = data.relevanceScore;
  return out;
}

/** A push never waits longer than this for the app icon's number: it goes out without one. */
const ICON_NUMBER_WAIT_MS = 2_000;

/**
 * `{ badge }`: how much this person has left to read, for the phone's app icon (messages-18). Empty when it can't be worked
 * out in time, and for anyone who isn't a golf person, whose unread isn't counted here: Apple then leaves the icon as it is.
 */
async function iconNumber(
  supabase: ReturnType<typeof createAdminClient>,
  userId: string,
  isGolfPerson: () => Promise<boolean>,
): Promise<{ badge?: number }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const count = async () => ((await isGolfPerson()) ? readAppIconNumber(supabase, userId, { onBehalf: true }) : null);
  try {
    const badge = await Promise.race([
      count(),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ICON_NUMBER_WAIT_MS); }),
    ]);
    return badge === null ? {} : { badge };
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whether a push's recipient is a golf coach or player, for the Bridge and the app icon's number: a failure logged with `sport: 'golf'` from the
 * job queue or a cron is tagged Clubhouse (server-error-logger), so a push that failed for a golf person shows in the
 * Bridge's Clubhouse-only views however it was sent. Read at most once per send, and never
 * throws: an unreadable answer leaves the row as it was.
 */
async function readRecipientSport(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  userId: string,
): Promise<'golf' | undefined> {
  try {
    const [coach, player] = await Promise.all([
      supabase.from('golf_coaches').select('id').eq('user_id', userId).limit(1),
      supabase.from('golf_players').select('id').eq('user_id', userId).limit(1),
    ]) as [{ data: unknown[] | null }, { data: unknown[] | null }];
    return (coach.data?.length ?? 0) > 0 || (player.data?.length ?? 0) > 0 ? 'golf' : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The real work of sending a push notification. Called directly by
 * `sendPushNotification` when the queue is off/unavailable, and by the
 * jobs-consume route's `push_send` handler when a queued message is
 * processed. Never call this from a new call site expecting queue
 * durability — use `sendPushNotification`.
 */
export async function sendPushNotificationDirect(
  type: NotificationType,
  userId: string,
  rawData: Record<string, unknown>
): Promise<PushResult> {
  // P-10: a sender may attach `hold` (a hold instruction for the class gate) to the data it queues. It is an instruction to this function,
  // never part of the push, so it is removed before a payload is built.
  const data = stripHold(rawData);
  const extras = pushExtras(type, rawData);
  try {
    // Check user preferences
    const prefs = await getUserNotificationPreferences(userId);
    if (!shouldSendPush(type, prefs, data)) {
      recordPushOutcome(type, 'opted_out');
      return { success: true }; // User opted out
    }

    // Service-role client: sendPushNotification is invoked from BOTH request
    // scopes (a coach posts a message) AND background contexts (the CoachHelm
    // insight-notifier hook fired from the upsert/cron path). The cookie-based
    // server client calls `cookies()`, which throws "cookies was called outside
    // a request scope" in the background path — surfacing as recurring
    // "insight-notifier: push send reported failure" warnings. The admin client
    // never reads cookies and works in both contexts; device-token reads/writes
    // here are server-trusted and keyed by user_id.
    const supabase = createAdminClient();
    let recipientSport: Promise<'golf' | undefined> | null = null;
    const sportForLog = () => (recipientSport ??= readRecipientSport(supabase, userId));

    // Get user's active device tokens
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: tokens, error: tokenError } = await (supabase as any)
      .from('device_tokens')
      .select('token, platform')
      .eq('user_id', userId)
      .eq('active', true) as { data: Array<{ token: string; platform: string }> | null; error: { message: string } | null };

    // A FAILED READ is not "this user has no devices". Bundling them meant a
    // dropped connection reported a delivered notification.
    if (tokenError) {
      await logServerError(
        `[push] device-token read failed for user ${userId}; reporting non-delivery instead of a phantom send: ${tokenError.message}`,
        { action: 'push.sendPushNotification.readTokens', featureArea: 'notifications', userId, sport: await sportForLog() },
      );
      recordPushOutcome(type, 'failure', 'token_read_failed');
      return { success: false, error: 'Could not read device tokens' };
    }

    // Genuinely no registered devices: nothing was owed, so this is a success.
    if (!tokens || tokens.length === 0) {
      recordPushOutcome(type, 'no_devices');
      return { success: true };
    }

    // Counted so the return value reflects what actually happened.
    let delivered = 0;

    const payload = generatePushPayload(type, data);
    // Accept and Reply on the Lock Screen (lib/native/push-answers.ts). Older binaries ignore the category.
    const answer = answerablePush(type, data, userId);

    // P-10 class hold. A push the class would hold is stored for the release job and this send ends here; any doubt (an error, a timeout,
    // a missing function) falls through to the send.
    const spec = holdSpecFor(type, rawData);
    if (spec && spec !== 'bypass' && (await holdOrPass(supabase, userId, type, payload, data, spec, { sendPushNotificationDirect, shouldSendPush })) === 'held') {
      helmLog.info('push.send_held', { feature: 'push_notifications', action: type, result: 'held', runtime: process.env.NEXT_RUNTIME });
      return { success: true };
    }

    const onIcon = tokens.some((t) => t.platform !== 'android')
      ? await iconNumber(supabase, userId, async () => (await sportForLog()) === 'golf')
      : {};

    // Send to each device token via the Edge Function — invoked through the
    // admin client so the service-role auth travels inside the client instead
    // of a raw key in a hand-built header (helmv3-service-role-outside-admin).
    for (const deviceToken of tokens) {
      try {
        // Route by transport, not by one hardcoded function. `send-apns-push`
        // talks to Apple; an Android FCM token sent there is rejected, and a
        // rejection only bumps failed_count, so it fails silently forever.
        // Anything not explicitly 'android' keeps the historical APNs path —
        // rows predating platform-aware registration are iOS.
        //
        // DEPLOY GATE (verified against production 2026-08-26): `send-fcm-push`
        // is NOT deployed — the live function list has only send-apns-push,
        // create-admin-user, personalize-email, verify-emails. An 'android'
        // token therefore invokes a nonexistent slug, the Functions gateway
        // answers with its HTML 404 page, the non-JSON body is classified as a
        // transient failure below, and the token is retried forever without
        // ever being deactivated. Harmless today (device_tokens holds zero
        // android rows) but a guaranteed silent total-failure for the first
        // Android user: `supabase functions deploy send-fcm-push` MUST ship
        // before any Android build reaches users. Tracked as RISK-041 in
        // docs/qa/helm-bug-risk-register.md.
        const fn = deviceToken.platform === 'android' ? 'send-fcm-push' : 'send-apns-push';
        const { error: invokeError } = await supabase.functions.invoke(fn, {
          body: {
            deviceToken: deviceToken.token,
            platform: deviceToken.platform,
            title: payload.title,
            body: payload.body,
            data: answer ? { ...payload.data, ...answer.data } : payload.data,
            ...onIcon,
            ...extras,
            ...(answer ? { category: answer.category } : {}),
          },
        });
        observeEdgeInvoke({
          error: invokeError,
          functionName: fn,
          feature: 'push_notifications',
          action: 'send_push',
        });

        if (invokeError) {
          // send-apns-push returns { success: false, error, shouldDeactivateToken? }
          // on 410 (Unregistered) / 400 (BadDeviceToken) — Apple's own "this token
          // is dead" signal. Parse it so a permanently-dead token stops being
          // retried on every cron sweep instead of accumulating failed_count
          // forever with zero corrective action. On a non-2xx the error's
          // `context` is the raw Response (FunctionsHttpError); network-level
          // failures have no readable body and fall back to the message.
          let errorText = invokeError.message;
          const errorContext = (invokeError as { context?: Response }).context;
          if (errorContext && typeof errorContext.text === 'function') {
            try {
              errorText = await errorContext.text();
            } catch {
              /* body unreadable — keep the generic error message */
            }
          }
          // Two independent signals, because the DEPLOYED edge function and
          // the copy in this repo have drifted.
          //
          // `supabase/functions/send-apns-push/index.ts` returns
          // `shouldDeactivateToken: true` on 410/400 — but the function
          // actually live in production (slug send-apns-push, v5) returns only
          // `{ success, error, apnsStatus }`; the string
          // "shouldDeactivateToken" does not appear in it. So that flag was
          // permanently `undefined`, no token was ever deactivated, and in
          // production one token reached failed_count 364 while still
          // `active: true` — hammered by the hourly cron forever.
          //
          // Reading the deployed shape as well makes pruning work against BOTH
          // versions, so this self-heals without an edge-function redeploy.
          //
          // BUT: match on the REASON, never on a bare 400. Apple returns 400
          // for roughly fourteen unrelated reasons — BadTopic, MissingTopic,
          // PayloadEmpty, BadExpirationDate, TopicDisallowed, InvalidPushType
          // and friends — of which only a couple are about the token. Those
          // others are CONFIGURATION faults, and a config fault is by nature
          // identical for every token in the sweep. Treating 400 as "dead
          // token" would therefore mass-deactivate every live device in the
          // batch the first time someone mistyped a bundle id — the exact
          // "worse than the bug being fixed" outcome this prune exists to
          // avoid. (Caught in review of this very change, which did do that.)
          //
          // 410 is safe to match on its status alone: Apple only ever returns
          // it for Unregistered, and it is per-token by construction.
          const DEAD_TOKEN_REASONS = new Set([
            'Unregistered',
            'BadDeviceToken',
            'DeviceTokenNotForTopic',
          ]);
          let shouldDeactivateToken = false;
          try {
            const parsed = JSON.parse(errorText) as {
              shouldDeactivateToken?: boolean;
              apnsStatus?: number;
              /** The deployed function puts Apple's `reason` string here. */
              error?: string;
              reason?: string;
            };
            const reason = parsed.reason ?? parsed.error ?? '';
            shouldDeactivateToken =
              parsed.shouldDeactivateToken === true ||
              parsed.apnsStatus === 410 ||
              [...DEAD_TOKEN_REASONS].some((r) => reason.includes(r));
          } catch {
            /* not JSON — fall through, treated as a transient failure */
          }
          console.error(`Push failed for token ${deviceToken.token.slice(0, 8)}...:`, errorText);
          // Previously console.error-only: an edge-function-reported delivery
          // failure for one token had no Bridge row at all — invisible unless
          // someone happened to be tailing server logs. skipSentry:true keeps
          // this off the Issues stream (per-token failures are expected and
          // high-volume; the aggregate "no device accepted" check below still
          // pages when EVERY token for a user fails).
          void logServerEvent(
            `[push] token invoke failed (platform=${deviceToken.platform}, willDeactivate=${shouldDeactivateToken})`,
            {
              action: 'push.sendPushNotification.tokenInvoke',
              featureArea: 'notifications',
              userId,
              sport: await sportForLog(),
              skipSentry: true,
              extra: { tokenPrefix: deviceToken.token.slice(0, 8) },
            },
            'warning',
          );

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data: currentToken } = await (supabase as any)
            .from('device_tokens')
            .select('failed_count')
            .eq('token', deviceToken.token)
            .single() as { data: { failed_count: number } | null };

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { error: deactivateError } = await (supabase as any)
            .from('device_tokens')
            .update({
              failed_count: (currentToken?.failed_count || 0) + 1,
              ...(shouldDeactivateToken ? { active: false } : {}),
            })
            .eq('token', deviceToken.token) as { error: { message: string } | null };

          // Prune confirmation: the row's `active: true` gate on the token
          // read above means a deactivated token is never selected again, so
          // this fires exactly once per dead token. Logged at info (not
          // error/warning) so it surfaces as a routine Sentry message / admin
          // feed entry, not an Error issue competing with real incidents.
          if (shouldDeactivateToken && !deactivateError) {
            await logServerEvent(
              `device_tokens pruned: dead APNs token deactivated (user=${userId}, platform=${deviceToken.platform})`,
              {
                action: 'push.sendPushNotification.pruneDeadToken',
                featureArea: 'notifications',
                userId,
                extra: { tokenPrefix: deviceToken.token.slice(0, 8), platform: deviceToken.platform },
              },
              'info',
            );
          }
        } else {
          delivered += 1;
          // Update last_push_at
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (supabase as any)
            .from('device_tokens')
            .update({ last_push_at: new Date().toISOString(), failed_count: 0 })
            .eq('token', deviceToken.token);
        }
      } catch (err) {
        console.error('Push send error:', describeError(err));
        // Previously console.error-only: an exception thrown while invoking
        // the edge function (network failure, thrown JSON parse, etc.) for
        // one token had no Sentry/Bridge signal at all — distinct from the
        // handled invokeError response path above.
        void logServerException(err, {
          action: 'push.sendPushNotification.tokenException',
          featureArea: 'notifications',
          userId,
          sport: await sportForLog(),
          extra: { tokenPrefix: deviceToken.token.slice(0, 8), platform: deviceToken.platform },
        }, 'warning');
      }
    }

    // The loop used to swallow BOTH failure paths and return success anyway, so
    // sendBulkPushNotification counted `sent++` for a user whose every device
    // rejected the push. A coach assigning a task or posting an announcement got
    // a confident "sent" for a notification nobody received.
    //
    // Partial delivery still counts as delivered — the person got it on at least
    // one device, and the dead ones are already being pruned above.
    if (delivered === 0) {
      await logServerError(
        `[push] no device accepted this ${type} for user ${userId} (${tokens.length} token(s) tried); previously reported as sent`,
        { action: 'push.sendPushNotification.deliver', featureArea: 'notifications', userId, sport: await sportForLog() },
      );
      recordPushOutcome(type, 'failure', 'no_device_accepted');
      return { success: false, error: 'No device accepted the notification' };
    }

    recordPushOutcome(type, 'success');
    return { success: true, delivered };
  } catch (error) {
    console.error('Failed to send push notification:', describeError(error));
    // Previously console.error-only: this is the outermost catch for the
    // whole call (generatePushPayload throwing, an unhandled Supabase
    // client error, etc.) — the most severe failure mode in this function
    // and the one most likely to indicate a real bug, so it reaches Sentry
    // as an issue rather than a suppressed Bridge-only row.
    void logServerException(error, {
      action: 'push.sendPushNotification.uncaught',
      featureArea: 'notifications',
      userId,
    }, 'error');
    recordPushOutcome(type, 'failure', 'exception');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Send push notifications to multiple users
 */
export async function sendBulkPushNotification(
  type: NotificationType,
  userIds: string[],
  data: Record<string, unknown>
): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;

  // P-10: each send may wait up to 300 ms on the class hold gate, so a bulk send runs a pool of 8 (30 recipients take about 1.2 s, not 9 s).
  const count = (result: { success: boolean }) => {
    if (result.success) sent++;
    else failed++;
  };
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, userIds.length) }, async () => {
      while (next < userIds.length) count(await sendPushNotification(type, userIds[next++]!, data));
    }),
  );
  return { sent, failed };
}

/** A link only counts as ours when its origin is exactly ours: a prefix match would also pass https://helmsportslabs.com.evil.test. */
function sameOrigin(link: unknown, baseUrl: string): boolean {
  if (typeof link !== 'string') return false;
  try {
    return new URL(link).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}
