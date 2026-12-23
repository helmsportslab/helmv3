/**
 * Tests for src/lib/notifications/push.ts — `sendPushNotification`.
 *
 * Covers parsing the APNs edge-function's JSON failure response: on 410
 * (Unregistered) / 400 (BadDeviceToken) it returns { shouldDeactivateToken:
 * true }. Before the fix that flag was silently discarded (the body was
 * only ever read via `.text()`), so a permanently-dead token accumulated
 * failed_count forever without ever being deactivated — retried on every
 * scheduled push sweep indefinitely.
 *
 * Also covers the info-severity prune log emitted when a dead token is
 * deactivated (ROOT CAUSE 1 follow-up): the send path is generic, so every
 * caller (message pushes, the CoachHelm v3 dispatcher, the roster-sweep
 * cron's downstream insight notifications, etc.) gets the prune + the log
 * for free instead of each caller reimplementing it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from '@/lib/notifications/types';

const getUserNotificationPreferencesMock = vi.fn(async (_userId: string) => DEFAULT_NOTIFICATION_PREFERENCES);
vi.mock('@/lib/notifications/email', () => ({
  getUserNotificationPreferences: (userId: string) => getUserNotificationPreferencesMock(userId),
}));

// These tests cover token pruning, not the class-awareness gate. With the flag on under vitest
// (development) the gate would call admin.rpc, which this admin mock does not have, and log a
// fail-open event that changes the logServerEvent counts below. The gate has its own suite
// (push-class-gate.test.ts).
// The class hold gate (P-10) runs on every send since class_awareness_v1 was removed (2026-12-10); these tests are about the
// APNs failure response, so the gate passes every push through.
vi.mock('@/lib/notifications/class-hold', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/notifications/class-hold')>()), holdOrPass: vi.fn(async () => 'pass') }));

const logServerEventMock = vi.fn(async (..._args: unknown[]) => {});
const logServerErrorMock = vi.fn(async (..._args: unknown[]) => {});
const logServerExceptionMock = vi.fn(async (..._args: unknown[]) => {});
vi.mock('@/lib/server-error-logger', () => ({
  logServerEvent: (...args: unknown[]) => logServerEventMock(...args),
  // sendPushNotification now records a delivery failure here. Without this
  // export the mock throws, the outer catch swallows it, and every assertion
  // below fails for a reason that has nothing to do with token pruning.
  logServerError: (...args: unknown[]) => logServerErrorMock(...args),
  // Sentry coverage-gaps pass: the per-token exception, and the outermost
  // catch, now call this too. Missing it here would throw synchronously
  // from inside `void logServerException(...)` at the call site.
  logServerException: (...args: unknown[]) => logServerExceptionMock(...args),
}));

type TokenRow = { token: string; platform: string };

/**
 * Mirror of `supabase.functions.invoke` failure semantics: non-2xx responses
 * surface as an error whose `context` is the raw Response (FunctionsHttpError
 * shape — push.ts duck-types `context.text()` rather than instanceof so the
 * mock only needs the shape).
 */
function makeFunctionsInvokeMock(failureResponse: Response | null) {
  return vi.fn(async () =>
    failureResponse
      ? {
          data: null,
          error: {
            message: 'Edge Function returned a non-2xx status code',
            context: failureResponse,
          },
        }
      : { data: { success: true }, error: null },
  );
}

function makeDeviceTokensFromMock(opts: {
  tokens: TokenRow[];
  currentFailedCount?: number;
  updateSpy: (payload: Record<string, unknown>) => void;
  /** Simulate the deactivate UPDATE itself failing (e.g. RLS/connection). */
  updateError?: { message: string };
}) {
  const { tokens, currentFailedCount = 0, updateSpy, updateError = null } = opts;
  return vi.fn((table: string) => {
    if (table !== 'device_tokens') throw new Error(`unexpected table ${table}`);
    let mode: 'select-list' | 'update' = 'select-list';
    const builder: {
      select: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      eq: ReturnType<typeof vi.fn>;
      single: ReturnType<typeof vi.fn>;
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise<unknown>;
    } = {
      select: vi.fn(() => {
        mode = 'select-list';
        return builder;
      }),
      update: vi.fn((payload: Record<string, unknown>) => {
        mode = 'update';
        updateSpy(payload);
        return builder;
      }),
      eq: vi.fn(() => builder),
      single: vi.fn(() => Promise.resolve({ data: { failed_count: currentFailedCount } })),
      then: (resolve, reject) => {
        const result =
          mode === 'update' ? { data: null, error: updateError } : { data: tokens, error: null };
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  });
}

describe('sendPushNotification — APNs failure-response parsing', () => {
  beforeEach(() => {
    getUserNotificationPreferencesMock.mockClear();
    logServerEventMock.mockClear();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://xyz.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('deactivates the device token when the edge function returns shouldDeactivateToken=true (410/BadDeviceToken)', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'dead-token-1234567890', platform: 'ios' }],
      currentFailedCount: 130,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(
        JSON.stringify({
          success: false,
          error: 'APNs error 410: Unregistered',
          shouldDeactivateToken: true,
        }),
        { status: 410 },
      ),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    const result = await sendPushNotification('task_reminder', 'user-1', { taskTitle: 'Log rounds' });

    // Was `true` before: the function reported success even though the push
    // was rejected. Deactivation behaviour below is unchanged; only the
    // truthfulness of the return value is.
    expect(result.success).toBe(false);
    expect(invokeMock).toHaveBeenCalledWith(
      'send-apns-push',
      expect.objectContaining({
        body: expect.objectContaining({ deviceToken: 'dead-token-1234567890', platform: 'ios' }),
      }),
    );
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ active: false, failed_count: 131 }),
    );

    // Two logServerEvent calls now: the invoke-failure signal (Sentry
    // coverage-gaps pass — every token failure gets a Bridge row,
    // skipSentry:true so it never becomes a paged Issue) fires first, then
    // the prune confirmation once deactivation succeeds.
    expect(logServerEventMock).toHaveBeenCalledTimes(2);
    const pruneCall = logServerEventMock.mock.calls.find(([msg]) =>
      String(msg).includes('pruned'),
    )!;
    const [message, context, severity] = pruneCall;
    expect(message).toContain('pruned');
    expect(message).toContain('user-1');
    expect(context).toMatchObject({
      action: 'push.sendPushNotification.pruneDeadToken',
      userId: 'user-1',
    });
    expect(severity).toBe('info');

    const invokeFailCall = logServerEventMock.mock.calls.find(([msg]) =>
      String(msg).includes('token invoke failed'),
    )!;
    expect(invokeFailCall[1]).toMatchObject({
      action: 'push.sendPushNotification.tokenInvoke',
      userId: 'user-1',
      skipSentry: true,
    });
    expect(invokeFailCall[2]).toBe('warning');
  });

  it('does NOT deactivate the token on a generic/transient failure (no shouldDeactivateToken flag)', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'flaky-token-1234567890', platform: 'ios' }],
      currentFailedCount: 2,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(
        JSON.stringify({ success: false, error: 'APNs error 502: upstream timeout' }),
        { status: 502 },
      ),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    const result = await sendPushNotification('task_reminder', 'user-1', { taskTitle: 'Log rounds' });

    // Was `true` before: the function reported success even though the push
    // was rejected. Deactivation behaviour below is unchanged; only the
    // truthfulness of the return value is.
    expect(result.success).toBe(false);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    const payload = updateSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('active');
    expect(payload.failed_count).toBe(3);
    // No PRUNE log (token wasn't deactivated) — but the invoke failure
    // itself is now recorded, skipSentry:true so it stays off the Issues
    // stream (Sentry coverage-gaps pass, row 26 of the coverage matrix).
    expect(logServerEventMock).toHaveBeenCalledTimes(1);
    expect(logServerEventMock.mock.calls[0]![0]).toContain('token invoke failed');
    expect(logServerEventMock.mock.calls[0]![1]).toMatchObject({ skipSentry: true });
  });

  it('does not throw and does not deactivate when the failure body is not JSON', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'plain-text-failure-token', platform: 'ios' }],
      currentFailedCount: 0,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(new Response('Internal Server Error', { status: 500 }));
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    const result = await sendPushNotification('task_reminder', 'user-1', { taskTitle: 'Log rounds' });

    // Was `true` before: the function reported success even though the push
    // was rejected. Deactivation behaviour below is unchanged; only the
    // truthfulness of the return value is.
    expect(result.success).toBe(false);
    const payload = updateSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('active');
    expect(payload.failed_count).toBe(1);
    // Same as the previous test: the raw failure is recorded even though the
    // body wasn't JSON and no prune decision could be made.
    expect(logServerEventMock).toHaveBeenCalledTimes(1);
    expect(logServerEventMock.mock.calls[0]![0]).toContain('token invoke failed');
  });

  it('does not log the prune when the deactivating UPDATE itself errors', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'dead-token-but-update-fails', platform: 'ios' }],
      currentFailedCount: 5,
      updateSpy,
      updateError: { message: 'connection reset' },
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(
        JSON.stringify({
          success: false,
          error: 'APNs error 410: Unregistered',
          shouldDeactivateToken: true,
        }),
        { status: 410 },
      ),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    const result = await sendPushNotification('task_reminder', 'user-1', { taskTitle: 'Log rounds' });

    // Was `true` before: the function reported success even though the push
    // was rejected. Deactivation behaviour below is unchanged; only the
    // truthfulness of the return value is.
    expect(result.success).toBe(false);
    // The row is still asked to deactivate (the caller-side intent is
    // correct) — only the confirmation log is gated on the write succeeding,
    // so a token that silently fails to deactivate doesn't falsely claim to
    // be pruned in the admin feed / Sentry.
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
    // The prune CONFIRMATION is still gated on the deactivate write
    // succeeding (unchanged) — only the raw invoke-failure signal fires.
    expect(logServerEventMock).toHaveBeenCalledTimes(1);
    expect(logServerEventMock.mock.calls[0]![0]).toContain('token invoke failed');
    expect(logServerEventMock.mock.calls[0]![0]).not.toContain('pruned');
  });
});

/**
 * Regression coverage for the preference-routing fix: `coachhelm_insight`
 * used to be gated on `push_events` instead of the dedicated
 * `push_coachhelm` toggle (copy/paste drift vs. email.ts's shouldSendEmail,
 * which was already split correctly). Also covers `quiet_mode`, which
 * `gatedDelivery` — now wired into `shouldSendPush` — is the only code that
 * ever applied.
 *
 * These exercise `sendPushNotification` end-to-end and assert on whether the
 * device-token lookup ran at all: `shouldSendPush` returning false short-
 * circuits before `device_tokens` is ever queried, so "was the table
 * queried" is an observable proxy for "did the gate let it through".
 */
describe('sendPushNotification — preference routing (coachhelm_insight / quiet_mode)', () => {
  beforeEach(() => {
    getUserNotificationPreferencesMock.mockClear();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://xyz.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('sends a coachhelm_insight push when push_coachhelm is on, even with push_events off', async () => {
    // `quiet_mode` is persisted on the same users.notification_preferences
    // row as everything else but isn't part of NotificationPreferences —
    // assigned via a typed intermediate so it isn't a fresh-literal excess
    // property against the mock's inferred (NotificationPreferences) return type.
    const prefs: NotificationPreferences & { quiet_mode?: boolean } = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      push_events: false,
      push_coachhelm: true,
    };
    getUserNotificationPreferencesMock.mockResolvedValueOnce(prefs);
    const fromMock = makeDeviceTokensFromMock({ tokens: [], updateSpy: vi.fn() });
    vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: fromMock }) }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('coachhelm_insight', 'user-1', { insightTitle: 'New pattern found' });

    expect(fromMock).toHaveBeenCalledWith('device_tokens');
  });

  it('does NOT send a coachhelm_insight push when push_coachhelm is off, even with push_events on', async () => {
    const prefs: NotificationPreferences & { quiet_mode?: boolean } = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      push_events: true,
      push_coachhelm: false,
    };
    getUserNotificationPreferencesMock.mockResolvedValueOnce(prefs);
    const fromMock = makeDeviceTokensFromMock({ tokens: [], updateSpy: vi.fn() });
    vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: fromMock }) }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    const result = await sendPushNotification('coachhelm_insight', 'user-1', { insightTitle: 'New pattern found' });

    // A preference-gated non-send is a SUCCESS: the user opted out, so
    // nothing was owed to them. This is the same honest-non-delivery case
    // as a user with no registered devices, and is unaffected by the
    // delivery-truthfulness change.
    expect(result.success).toBe(true);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('quiet_mode suppresses a non-exempt push type (coachhelm_insight)', async () => {
    const prefs: NotificationPreferences & { quiet_mode?: boolean } = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      push_coachhelm: true,
      quiet_mode: true,
    };
    getUserNotificationPreferencesMock.mockResolvedValueOnce(prefs);
    const fromMock = makeDeviceTokensFromMock({ tokens: [], updateSpy: vi.fn() });
    vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: fromMock }) }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('coachhelm_insight', 'user-1', { insightTitle: 'New pattern found' });

    expect(fromMock).not.toHaveBeenCalled();
  });

  it('quiet_mode does NOT suppress a quiet-exempt push type (new_message)', async () => {
    const prefs: NotificationPreferences & { quiet_mode?: boolean } = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      push_messages: true,
      quiet_mode: true,
    };
    getUserNotificationPreferencesMock.mockResolvedValueOnce(prefs);
    const fromMock = makeDeviceTokensFromMock({ tokens: [], updateSpy: vi.fn() });
    vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: fromMock }) }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('new_message', 'user-1', { senderName: 'Coach', preview: 'Hey' });

    expect(fromMock).toHaveBeenCalledWith('device_tokens');
  });
});

describe('sendPushNotification — deployed-vs-repo edge-function drift', () => {
  beforeEach(() => {
    getUserNotificationPreferencesMock.mockClear();
    logServerEventMock.mockClear();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://xyz.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /**
   * The function ACTUALLY deployed to production (slug send-apns-push, v5)
   * returns only `{ success, error, apnsStatus }` — the string
   * "shouldDeactivateToken" does not appear in it, even though the copy in
   * this repo returns it. So the flag was permanently `undefined` and no
   * token was ever deactivated: production had a token at failed_count 364
   * still `active: true`, re-sent to by the hourly cron forever.
   *
   * Pruning must therefore key off `apnsStatus` as well, so it works against
   * both versions without requiring an edge-function redeploy first.
   */
  it('deactivates on apnsStatus 410 even when shouldDeactivateToken is absent (deployed shape)', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'dead-token-deployed-shape', platform: 'ios' }],
      currentFailedCount: 364,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(
        JSON.stringify({ success: false, error: 'APNs error: Unregistered', apnsStatus: 410 }),
        { status: 410 },
      ),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('new_message', 'user-1', { senderName: 'Coach', preview: 'Hi' });

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ active: false, failed_count: 365 }),
    );
  });

  it('deactivates on a 400 whose REASON is BadDeviceToken', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'bad-device-token-abc', platform: 'ios' }],
      currentFailedCount: 2,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(
        JSON.stringify({ success: false, error: 'BadDeviceToken', apnsStatus: 400 }),
        { status: 400 },
      ),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('new_message', 'user-1', { senderName: 'Coach', preview: 'Hi' });

    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
  });

  /**
   * THE ONE THAT MATTERS. Apple returns 400 for ~14 reasons, most of which are
   * CONFIGURATION faults (BadTopic, MissingTopic, PayloadEmpty...). A config
   * fault is identical for every token in the sweep, so matching on the bare
   * 400 status would deactivate every live device in the batch the first time
   * someone mistyped a bundle id. An earlier draft of this very fix did that.
   */
  it('does NOT deactivate on a 400 whose reason is a CONFIG fault (BadTopic)', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'perfectly-live-token-1', platform: 'ios' }],
      currentFailedCount: 0,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(
        JSON.stringify({ success: false, error: 'BadTopic', apnsStatus: 400 }),
        { status: 400 },
      ),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('new_message', 'user-1', { senderName: 'Coach', preview: 'Hi' });

    const payload = updateSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).toMatchObject({ failed_count: 1 });
    expect(payload).not.toHaveProperty('active');
  });

  /**
   * The other half of the contract, and the one that matters for not making
   * things worse: a TRANSIENT Apple status must never deactivate a live
   * token. 429/500/503 are retryable; only 410/400 mean "this token is dead".
   */
  it('does NOT deactivate on a transient apnsStatus (503) — only increments failed_count', async () => {
    const updateSpy = vi.fn();
    const fromMock = makeDeviceTokensFromMock({
      tokens: [{ token: 'live-token-transient-fail', platform: 'ios' }],
      currentFailedCount: 1,
      updateSpy,
    });
    const invokeMock = makeFunctionsInvokeMock(
      new Response(JSON.stringify({ success: false, apnsStatus: 503 }), { status: 503 }),
    );
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }),
    }));

    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('new_message', 'user-1', { senderName: 'Coach', preview: 'Hi' });

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const payload = updateSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).toMatchObject({ failed_count: 2 });
    expect(payload).not.toHaveProperty('active');
  });
});

describe('sendPushNotification — a failure names a golf recipient, so the Bridge can show it as Clubhouse', () => {
  beforeEach(() => {
    logServerEventMock.mockClear();
    logServerErrorMock.mockClear();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://xyz.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** device_tokens as the other tests mock it, plus the two golf role reads (`select().eq().limit()`). */
  function withGolfRoles(rows: { coach?: boolean; player?: boolean }, golfReads: string[]) {
    const tokensFrom = makeDeviceTokensFromMock({ tokens: [{ token: 'flaky-token-1234567890', platform: 'ios' }], currentFailedCount: 0, updateSpy: vi.fn() });
    return vi.fn((table: string) => {
      if (table !== 'golf_coaches' && table !== 'golf_players') return tokensFrom(table);
      golfReads.push(table);
      const found = table === 'golf_coaches' ? rows.coach : rows.player;
      const chain = { select: () => chain, eq: () => chain, limit: async () => ({ data: found ? [{ id: 'x' }] : [], error: null }) };
      return chain;
    });
  }

  async function failOnce(from: ReturnType<typeof vi.fn>) {
    const invokeMock = makeFunctionsInvokeMock(new Response(JSON.stringify({ success: false, error: 'APNs error 502: upstream timeout' }), { status: 502 }));
    vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, functions: { invoke: invokeMock } }) }));
    const { sendPushNotification } = await import('@/lib/notifications/push');
    return sendPushNotification('task_reminder', 'user-1', { taskTitle: 'Log rounds' });
  }

  it('stamps sport golf on the token failure and the delivery failure, reading the roles once', async () => {
    const golfReads: string[] = [];
    const result = await failOnce(withGolfRoles({ player: true }, golfReads));
    expect(result.success).toBe(false);
    const invokeCall = logServerEventMock.mock.calls.find(([msg]) => String(msg).includes('token invoke failed'))!;
    expect(invokeCall[1]).toMatchObject({ action: 'push.sendPushNotification.tokenInvoke', sport: 'golf' });
    const deliverCall = logServerErrorMock.mock.calls.find(([, ctx]) => (ctx as { action?: string }).action === 'push.sendPushNotification.deliver')!;
    expect(deliverCall[1]).toMatchObject({ sport: 'golf' });
    expect(golfReads.sort()).toEqual(['golf_coaches', 'golf_players']);
  });

  it('leaves the sport unset for someone who is not a golf coach or player', async () => {
    const result = await failOnce(withGolfRoles({}, []));
    expect(result.success).toBe(false);
    const deliverCall = logServerErrorMock.mock.calls.find(([, ctx]) => (ctx as { action?: string }).action === 'push.sendPushNotification.deliver')!;
    expect((deliverCall[1] as { sport?: string }).sport).toBeUndefined();
  });
});

// Item 18: no push carried the app icon's number.
describe('sendPushNotification — the app icon number', () => {
  beforeEach(() => getUserNotificationPreferencesMock.mockClear());
  afterEach(() => {
    vi.doUnmock('@/lib/notifications/app-badge-count');
    vi.resetModules();
  });

  const send = async (count: number | null) => {
    const invokeMock = makeFunctionsInvokeMock(null);
    const fromMock = makeDeviceTokensFromMock({ tokens: [{ token: 'live-token-1234567890', platform: 'ios' }], updateSpy: vi.fn() });
    vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: fromMock, functions: { invoke: invokeMock } }) }));
    vi.doMock('@/lib/notifications/app-badge-count', () => ({ appBadgeCount: vi.fn(async () => count) }));
    const { sendPushNotification } = await import('@/lib/notifications/push');
    await sendPushNotification('task_reminder', 'user-1', { taskTitle: 'Log rounds' });
    return (invokeMock.mock.calls as unknown as Array<[string, { body: Record<string, unknown> }]>)[0]![1].body;
  };

  it('sends the count with the push', async () => {
    expect(await send(7)).toMatchObject({ badge: 7 });
  });

  it('sends none when it could not be told, so the icon keeps what it had', async () => {
    expect(await send(null)).not.toHaveProperty('badge');
  });
});
