import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `delivered` is the one signal that a push really reached a device. The "Notified anyway" stamp keys on it, so it must be set by a real send
 * and by nothing else: opted out, no device and failure all leave it unset or zero.
 */

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
const prefs = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('./../email', () => ({ getUserNotificationPreferences: async () => prefs.current }));

let tokens: { token: string; platform: string }[] = [];
let invokeError: { message: string } | null = null;
let sent: Array<{ category?: string; data?: Record<string, unknown> }> = [];
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const node: Record<string, unknown> = {};
      const self = () => node;
      Object.assign(node, {
        select: self, eq: self, update: self,
        single: async () => ({ data: { failed_count: 0 }, error: null }),
        then: (r: (v: unknown) => unknown) => Promise.resolve(table === 'device_tokens' ? { data: tokens, error: null } : { data: null, error: null }).then(r),
      });
      return node;
    },
    functions: { invoke: async (_fn: string, opts: { body: { category?: string; data?: Record<string, unknown> } }) => { sent.push(opts.body); return { error: invokeError }; } },
  }),
}));

const send = async () => (await import('@/lib/notifications/push')).sendPushNotificationDirect('new_message', 'user-1', { senderName: 'Coach', preview: 'now', conversationId: 'c1' });

beforeEach(() => {
  prefs.current = { push_messages: true };
  tokens = [{ token: 'tok_aaaaaaaa', platform: 'ios' }, { token: 'tok_bbbbbbbb', platform: 'ios' }];
  invokeError = null;
  sent = [];
});

describe('sendPushNotificationDirect: delivered', () => {
  it('counts the devices a push reached', async () => {
    expect(await send()).toEqual({ success: true, delivered: 2 });
  });

  it('is unset when the user opted out, and when they have no device', async () => {
    prefs.current = { push_messages: false };
    expect(await send()).toEqual({ success: true });
    prefs.current = { push_messages: true };
    tokens = [];
    expect(await send()).toEqual({ success: true });
  });

  it('is absent from a failed send', async () => {
    invokeError = { message: 'BadDeviceToken' };
    const r = await send();
    expect(r.success).toBe(false);
    expect(r.delivered).toBeUndefined();
  });
});

describe('sendPushNotificationDirect: answering from the notification', () => {
  it('gives a message push its Reply button, naming the thread and the recipient', async () => {
    await send();
    expect(sent[0]).toMatchObject({ category: 'HELM_MESSAGE', data: { conversationId: 'c1', forUser: 'user-1', type: 'new_message' } });
  });

  it('gives an event reminder Accept, and a push with no item no button', async () => {
    const { sendPushNotificationDirect } = await import('@/lib/notifications/push');
    prefs.current = { push_events: true };
    await sendPushNotificationDirect('event_rsvp_reminder', 'user-1', { eventId: 'e1', eventName: 'Practice' });
    expect(sent[0]).toMatchObject({ category: 'HELM_EVENT', data: { eventId: 'e1', forUser: 'user-1' } });
    sent = [];
    await sendPushNotificationDirect('event_rsvp_reminder', 'user-1', { eventName: 'Practice' });
    expect(sent[0]?.category).toBeUndefined();
    expect(sent[0]?.data?.forUser).toBeUndefined();
  });
});
