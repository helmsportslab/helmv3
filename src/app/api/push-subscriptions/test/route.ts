/**
 * Push-to-self test (owner decision D1-6; Settings › Notifications › "Send a test", P008-C3).
 *
 * POST only. Sends one fixed test notification to the signed-in user's OWN
 * devices (browsers with push on, and phones signed in to the app) and nothing else: the user id comes from the
 * session, never from the request, and the request body is ignored. The
 * text is fixed, so this can't be used to send arbitrary content.
 *
 * Rate limited per user (3 a minute). Dead subscriptions (404/410) are
 * removed, as the reminder sender does. A phone Apple turns away only counts
 * as failed here; the everyday sender (lib/notifications/push.ts) retires it.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { observeEdgeInvoke } from '@/lib/observability/supabase/observe-edge';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { isWebPushAvailable, sendWebPush, type StoredPushSubscription } from '@/lib/coachhelm/v3/foundation/push';

const TEST_RATE_LIMIT = { maxAttempts: 3, windowMs: 60 * 1000 };
/** A user has a handful of devices; anything past this is not a test. */
const MAX_DEVICES = 10;
const TEST = { title: 'Test from Clubhouse', body: 'Push works on this device.' };
const TEST_URL = '/golf/dashboard/settings?section=notifications';

type Read<T> = { data: T[] | null; error: { message: string } | null };
type Phone = { user_id: string; token: string; platform: string };

/** One phone, through the same sender every alert uses. True when Apple (or Google) took it. */
async function sendToPhone(admin: ReturnType<typeof createAdminClient>, phone: Phone): Promise<boolean> {
  const functionName = phone.platform === 'android' ? 'send-fcm-push' : 'send-apns-push';
  const { error } = await admin.functions.invoke(functionName, {
    body: { deviceToken: phone.token, platform: phone.platform, ...TEST, data: { url: TEST_URL, kind: 'push-test' } },
  });
  observeEdgeInvoke({ error, functionName, feature: 'push_notifications', action: 'send_test' });
  return !error;
}

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const limit = await checkRateLimit(`push-test:user:${user.id}`, TEST_RATE_LIMIT);
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many tests. Try again in a minute.' }, { status: 429 });
    }

    const admin = createAdminClient();
    const browserPush = isWebPushAvailable();
    const [browsers, phones] = await Promise.all([
      browserPush
        ? (fromUntyped(admin, 'push_subscriptions').select('id, user_id, endpoint, keys, expiration_time').eq('user_id', user.id).limit(MAX_DEVICES) as Promise<Read<StoredPushSubscription>>)
        : Promise.resolve<Read<StoredPushSubscription>>({ data: [], error: null }),
      fromUntyped(admin, 'device_tokens').select('user_id, token, platform').eq('user_id', user.id).eq('active', true).limit(MAX_DEVICES) as Promise<Read<Phone>>,
    ]);
    const readError = browsers.error ?? phones.error;
    if (readError) {
      await logServerError(`push-subscriptions/test read: ${readError.message}`, { action: 'push_subscriptions.test' });
      return NextResponse.json({ error: 'Couldn’t read your devices' }, { status: 500 });
    }

    const subs = (browsers.data ?? []).filter((s) => s.user_id === user.id);
    const own = (phones.data ?? []).filter((p) => p.user_id === user.id);
    if (!subs.length && !own.length) {
      return browserPush
        ? NextResponse.json({ sent: 0, failed: 0, error: 'No device has push on yet.' }, { status: 404 })
        : NextResponse.json({ error: 'Push isn’t set up on this server.' }, { status: 503 });
    }

    const [web, native] = await Promise.all([
      Promise.all(subs.map((s) => sendWebPush(s, { ...TEST, url: TEST_URL, data: { kind: 'push-test' } }))),
      Promise.all(own.map((p) => sendToPhone(admin, p))),
    ]);
    const dead = subs.filter((_, i) => web[i]!.shouldDeleteSubscription).map((s) => s.id);
    if (dead.length) {
      await fromUntyped(admin, 'push_subscriptions').delete().eq('user_id', user.id).in('id', dead);
    }
    const sent = web.filter((r) => r.delivered).length + native.filter(Boolean).length;
    return NextResponse.json({ sent, failed: web.length + native.length - sent }, { status: sent ? 200 : 502 });
  } catch (err) {
    await logServerError(`push-subscriptions/test exception: ${describeError(err)}`, { action: 'push_subscriptions.test' });
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  }
}
