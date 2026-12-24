/**
 * v3 CoachHelm notification DISPATCHER (P1-10).
 * ----------------------------------------------------------------------------
 * The single production entry point that makes notification preferences govern
 * REAL delivery. Before this, `routeNotification()` (router.ts) had no callsite,
 * so the per-category prefs / quiet mode in `golf_player_notification_state`
 * were a hollow setting. This wires them end-to-end:
 *
 *   1. Load the player's per-category prefs + quiet_mode from
 *      `golf_player_notification_state` (defaults when no row).
 *   2. `routeNotification(category, prefs)` → the channel decision (push / email
 *      / in_app), honouring category prefs + quiet mode (with the Part-XXII
 *      quiet-exempt categories).
 *   3. Throttle: one dispatch per (player, throttle_key) per UTC day via the
 *      Upstash KV we already use (fail-open when KV isn't configured).
 *   4. Deliver each enabled channel:
 *        • in_app → a receipt row in `notifications` (always when in_app=true).
 *        • push   → sendPushNotification (which only asks the user's quiet mode).
 *        • email  → sendEmailNotification (the same).
 *
 * NEVER throws — a notification failure must never break the engine caller. All
 * CoachHelm notifications (insight landed/matured/resolved, goal achieved/missed,
 * coach-assigned goal, etc.) route through here.
 * ========================================================================== */

import { Redis } from '@upstash/redis';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendPushNotification } from '@/lib/notifications/push';
import { sendEmailNotification } from '@/lib/notifications/email';
import { logServerError } from '@/lib/server-error-logger';
import type { NotificationType } from '@/lib/notifications/types';
import type { Database, Json } from '@/lib/types/database';
import {
  NOTIFICATION_CATEGORIES,
  routeNotification,
  type NotificationCategory,
  type NotificationPrefs,
  type PrefsByCategory,
  type RoutingDecision,
} from './router';
import { describeError } from '@/lib/utils/describe-error';

type DbNotificationType = Database['public']['Enums']['notification_type'];

/**
 * Map a CoachHelm category to the foundation push/email `NotificationType`, so
 * the delivery clients' own per-user gate lines up. `coach_assigned_goal` goes
 * through `coachhelm_insight` like every other category: the settings panel
 * describes the CoachHelm group as "AI insights, goals and coaching signals",
 * and `dev_plan_assigned` rendered the push as "New Development Plan" with an
 * empty body.
 */
const CATEGORY_DELIVERY_TYPE: Record<NotificationCategory, NotificationType> = {
  round_review_ready: 'coachhelm_insight',
  coach_assigned_goal: 'coachhelm_insight',
  goal_achieved: 'coachhelm_insight',
  goal_missed: 'coachhelm_insight',
  new_insight: 'coachhelm_insight',
  composite_insight: 'coachhelm_insight',
  weekly_digest: 'coachhelm_insight',
  coach_commented: 'coachhelm_insight',
  engine_suggested_goal: 'coachhelm_insight',
  standing_percentile_changed: 'coachhelm_insight',
};

/**
 * Per-category in-app receipt type (`coachhelm_<category>`).
 *
 * `notifications.type` is the Postgres enum `notification_type`. The
 * `coachhelm_*` values come from
 * supabase/migrations/20260928140000_coachhelm_alert_type_enum_values.sql,
 * applied in production (HELD.md, verified 2026-10-07) and present in
 * src/lib/types/database.ts. On since 2026-12-14 (owner: "Entire coachhelm is
 * shipped with all flags on"). Readers classify CoachHelm rows by
 * `data.coachhelm_category` first, then the `coachhelm_` prefix
 * (unified-notifications-model.ts), so older `dev_plan_assigned` receipts and
 * new ones read the same.
 */
export const COACHHELM_PER_CATEGORY_IN_APP_TYPES = true;

/** The legacy value every CoachHelm receipt was stamped with. */
export const LEGACY_COACHHELM_IN_APP_TYPE = 'dev_plan_assigned' as const;

/** The per-category enum value. */
export function coachHelmInAppTypeName(category: NotificationCategory): `coachhelm_${NotificationCategory}` {
  return `coachhelm_${category}`;
}

/**
 * The `notifications.type` value a receipt for `category` is written with.
 * `perCategory` defaults to the module switch; it's a parameter so the test
 * can pin both branches.
 */
export function inAppTypeFor(
  category: NotificationCategory,
  perCategory: boolean = COACHHELM_PER_CATEGORY_IN_APP_TYPES,
): DbNotificationType {
  if (!perCategory) return LEGACY_COACHHELM_IN_APP_TYPE;
  return coachHelmInAppTypeName(category);
}

export interface DispatchArgs {
  /** golf_players.id of the recipient player. */
  player_id: string;
  category: NotificationCategory;
  /** Notification title (push/in-app headline). */
  title: string;
  /** Body copy (push/email/in-app body). */
  body: string;
  /** In-app deep link + push `data.url`. */
  action_url?: string;
  /** Extra payload merged into push/email `data` and the in-app receipt. */
  data?: Record<string, unknown>;
  /**
   * Throttle bucket key — one dispatch per (player, throttle_key) per UTC day.
   * Defaults to the category (so e.g. one new_insight/day). Pass a finer key
   * (e.g. `new_insight:${insightId}`) to scope the throttle per-entity instead.
   * Pass `null` to skip throttling entirely (e.g. coach-assigned goals).
   */
  throttle_key?: string | null;
}

export interface DispatchResult {
  decision: RoutingDecision;
  throttled: boolean;
  in_app: boolean;
  push: boolean;
  email: boolean;
}

const SKIPPED: DispatchResult = {
  decision: { push: false, email: false, in_app: false, exempted_from_quiet: false },
  throttled: false,
  in_app: false,
  push: false,
  email: false,
};

// ── Throttle (Upstash KV, fail-open) ────────────────────────────────────────
let cachedRedis: Redis | null | undefined;

function getRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  cachedRedis = url && token ? new Redis({ url, token }) : null;
  return cachedRedis;
}



function todayUtcStamp(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Claim today's slot for (player, key). Returns true when claimed (safe to
 * dispatch), false when already taken (throttle). Fail-open on KV error / when
 * KV isn't configured — we'd rather let a notification through than drop signal.
 */
async function tryClaimDailySlot(playerId: string, key: string): Promise<boolean> {
  const client = getRedis();
  if (!client) return true;
  try {
    const k = `dispatch:player:${playerId}:${key}:${todayUtcStamp()}`;
    const res = await client.set(k, '1', { ex: 60 * 60 * 24, nx: true });
    return res === 'OK';
  } catch (err) {
    await logServerError(
      `coachhelm dispatch: throttle check failed: ${describeError(err)}`,
      { action: 'v3.notifications.dispatch.throttle', handled: true },
      'warning',
    );
    return true;
  }
}

// ── Prefs load ──────────────────────────────────────────────────────────────

/** A player with no saved row: every kind falls to its default (`DEFAULT_CHANNELS`). */
const DEFAULT_PREFS: NotificationPrefs = { prefs: {}, quiet_mode: false };

/** The read failed, so an "off" may be saved that can't be seen: the bell only, never a push or an email. */
const UNREAD_PREFS: NotificationPrefs = {
  prefs: Object.fromEntries(
    NOTIFICATION_CATEGORIES.map((c) => [c, { push: false, email: false, in_app: true }]),
  ),
  quiet_mode: false,
};

async function loadPlayerPrefs(playerId: string): Promise<NotificationPrefs> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('golf_player_notification_state')
      .select('prefs, quiet_mode')
      .eq('player_id', playerId)
      .maybeSingle();
    if (error) return UNREAD_PREFS;
    if (!data) return DEFAULT_PREFS;
    return {
      prefs: (data.prefs && typeof data.prefs === 'object' ? data.prefs : {}) as PrefsByCategory,
      quiet_mode: Boolean(data.quiet_mode),
    };
  } catch {
    return UNREAD_PREFS;
  }
}

/** Resolve golf_players.id → (user_id, email) for the foundation clients. */
async function resolveRecipient(
  playerId: string,
): Promise<{ userId: string; email: string | null } | null> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('golf_players')
      .select('user_id, users:user_id(email)')
      .eq('id', playerId)
      .maybeSingle();
    if (error || !data?.user_id) return null;
    const usersRel = (data as { users?: { email?: string | null } | null }).users;
    return { userId: data.user_id, email: usersRel?.email ?? null };
  } catch {
    return null;
  }
}

// ── In-app receipt ──────────────────────────────────────────────────────────

/**
 * The unread receipt a new one replaces: the same kind of notice about the same thing. A notice about one round or one
 * goal only replaces another about that round or goal; the rest (goal suggestions, team standing, the weekly summary, new
 * insights) stand for "the latest", so an unread one is brought up to date rather than repeated down the bell.
 */
function sameNoticeKeys(category: NotificationCategory, data: Record<string, unknown> | undefined): Record<string, string> {
  const keys: Record<string, string> = { coachhelm_category: category };
  for (const key of ['roundId', 'goalId', 'kind'] as const) {
    const value = data?.[key];
    if (typeof value === 'string') keys[key] = value;
  }
  return keys;
}

/** Bring the player's unread receipt of the same kind up to date. False when there is none (or it can't be read). */
async function refreshUnreadReceipt(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  keys: Record<string, string>,
  values: { title: string; body: string; action_url: string | null; data: Json },
): Promise<boolean> {
  const { data: unread, error } = await admin
    .from('notifications')
    .select('id')
    .eq('user_id', userId)
    .is('read_at', null)
    .contains('data', keys)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new Error(`unread receipt lookup failed: ${error.message}`);
  const id = unread?.[0]?.id;
  if (!id) return false;
  // Still unread at the moment of the write: one opened in between stays as it was read, and a new line is added.
  const { data: updated, error: updateError } = await admin
    .from('notifications')
    .update({ ...values, created_at: new Date().toISOString() })
    .eq('id', id)
    .is('read_at', null)
    .select('id');
  if (updateError) throw new Error(`unread receipt update failed: ${updateError.message}`);
  return (updated?.length ?? 0) > 0;
}

async function createInAppReceipt(args: {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  action_url?: string;
  data?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const values = {
      title: args.title,
      body: args.body,
      action_url: args.action_url ?? null,
      // Preserve the true semantic category + any extra payload.
      data: { ...(args.data ?? {}), coachhelm_category: args.category } as Json,
    };
    try {
      if (await refreshUnreadReceipt(admin, args.userId, sameNoticeKeys(args.category, args.data), values)) return true;
    } catch (err) {
      // A repeated line is better than a missed notice: say so, then add it as before.
      await logServerError(
        `coachhelm dispatch: ${describeError(err)}`,
        { action: 'v3.notifications.dispatch.in_app_refresh', handled: true },
        'warning',
      );
    }
    const { error } = await admin.from('notifications').insert({
      user_id: args.userId,
      type: inAppTypeFor(args.category),
      ...values,
      read: false,
    });
    if (error) {
      await logServerError(`coachhelm dispatch: in-app receipt insert failed: ${error.message}`, {
        action: 'v3.notifications.dispatch.in_app',
        handled: true,
      });
      return false;
    }
    return true;
  } catch (err) {
    await logServerError(
      `coachhelm dispatch: in-app receipt threw: ${describeError(err)}`,
      { action: 'v3.notifications.dispatch.in_app', handled: true },
    );
    return false;
  }
}

// ── Public dispatch ─────────────────────────────────────────────────────────

/**
 * Route + deliver one CoachHelm notification through the per-category prefs +
 * quiet mode + throttle, then fan out to the enabled channels. Never throws.
 */
export async function dispatchCoachHelmNotification(args: DispatchArgs): Promise<DispatchResult> {
  try {
    // 1. Prefs → routing decision.
    const prefs = await loadPlayerPrefs(args.player_id);
    const decision = routeNotification(args.category, prefs);

    // Quiet mode (non-exempt category) silenced everything → nothing to do.
    if (!decision.push && !decision.email && !decision.in_app) {
      return { ...SKIPPED, decision };
    }

    // 2. Throttle (unless explicitly skipped with throttle_key === null).
    const throttleKey = args.throttle_key === null ? null : (args.throttle_key ?? args.category);
    if (throttleKey !== null) {
      const claimed = await tryClaimDailySlot(args.player_id, throttleKey);
      if (!claimed) return { ...SKIPPED, decision, throttled: true };
    }

    // 3. Resolve the recipient once for the channels that need it.
    const recipient = decision.push || decision.email || decision.in_app
      ? await resolveRecipient(args.player_id)
      : null;
    if (!recipient) return { ...SKIPPED, decision };

    const out: DispatchResult = {
      decision,
      throttled: false,
      in_app: false,
      push: false,
      email: false,
    };

    // 4a. In-app receipt.
    if (decision.in_app) {
      out.in_app = await createInAppReceipt({
        userId: recipient.userId,
        category: args.category,
        title: args.title,
        body: args.body,
        action_url: args.action_url,
        data: args.data,
      });
    }

    const deliveryType = CATEGORY_DELIVERY_TYPE[args.category];
    const payload: Record<string, unknown> = {
      ...(args.data ?? {}),
      coachhelm_category: args.category,
      // Every dispatch goes to a PLAYER. push.ts picks the coach or player
      // destination from `audience` and defaults to coach, which sent a
      // player's tap to the coach Signals surface.
      audience: 'player',
      title: args.title,
      body: args.body,
      ...(args.action_url ? { url: args.action_url } : {}),
    };

    // 4b. Push (the list of kinds decided; the client only asks quiet mode).
    if (decision.push) {
      const r = await sendPushNotification(deliveryType, recipient.userId, payload);
      out.push = r.success;
    }

    // 4c. Email (the same).
    if (decision.email && recipient.email) {
      const r = await sendEmailNotification(deliveryType, recipient.userId, recipient.email, payload);
      out.email = r.success;
    }

    return out;
  } catch (err) {
    // A notification failure must NEVER break the engine caller.
    await logServerError(
      `coachhelm dispatch: unhandled failure: ${describeError(err)}`,
      { action: 'v3.notifications.dispatch', handled: true },
      'warning',
    );
    return SKIPPED;
  }
}
