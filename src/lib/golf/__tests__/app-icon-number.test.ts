/**
 * messages-18: the number on the phone's app icon is a person's unread messages plus the bell, worked out once for the
 * push that carries it and for the app that clears it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/delivery/own-reads-client', () => ({ visibleReadIds: async () => new Set() }));
vi.mock('@/lib/notifications/email', () => ({ getUserNotificationPreferences: async () => ({ push_messages: true }) }));

const db = vi.hoisted(() => ({ client: null as unknown, sent: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => Object.assign(db.client as object, {
    functions: { invoke: async (_fn: string, { body }: { body: Record<string, unknown> }) => { db.sent.push(body); return { error: null }; } },
  }),
}));

import { readAppIconNumber } from '../app-icon-number';
import { sendPushNotificationDirect } from '@/lib/notifications/push';

const recent = new Date(Date.now() - 60_000).toISOString();
const message = (id: string, sender: string, conversation = 'c1') => ({ id, conversation_id: conversation, sender_id: sender, is_deleted: false, is_test: false, hidden_from_me: false, created_at: recent });
const seat = (conversation: string, extra = {}) => ({ user_id: 'me', conversation_id: conversation, last_read_at: '2020-01-01T00:00:00Z', hidden_at: null, notification_level: null, muted_until: null, ...extra });

let tables: Record<string, Record<string, unknown>[]>;
const client = () => createFakeSupabase({ user: { id: 'coach' }, tables } as never) as never;
const number = () => readAppIconNumber(client(), 'me', { onBehalf: true });

beforeEach(() => {
  db.sent = [];
  tables = {
    golf_conversation_participants: [seat('c1')],
    golf_messages: [message('m1', 'coach'), message('m2', 'sam'), message('m3', 'me')],
    golf_calendar_notifications: [
      { id: 'n1', user_id: 'me', read_at: null, notification_type: 'event_created', created_at: recent },
      { id: 'n2', user_id: 'me', read_at: null, notification_type: 'message', created_at: recent },
    ],
    notifications: [],
    golf_user_blocks: [],
    golf_content_reports: [],
    golf_coaches: [],
    golf_players: [{ id: 'p1', user_id: 'me' }],
    device_tokens: [{ user_id: 'me', active: true, token: 'tok_aaaaaaaa', platform: 'ios' }],
  };
});

const push = async () => {
  db.client = client();
  return sendPushNotificationDirect('new_message', 'me', { senderName: 'Coach', preview: 'now', conversationId: 'c1' });
};

describe('the number on the app icon', () => {
  it('is the unread messages and the bell, with a new message counted once', async () => {
    expect(await number()).toBe(3);
  });

  it('leaves out a muted chat, and what the person blocked or reported', async () => {
    tables.golf_conversation_participants = [seat('c1'), seat('c2', { notification_level: 'muted' })];
    tables.golf_messages!.push(message('m4', 'coach', 'c2'));
    expect(await number()).toBe(3);
    tables.golf_user_blocks = [{ blocker_id: 'me', blocked_id: 'sam' }];
    expect(await number()).toBe(2);
    tables.golf_content_reports = [{ reporter_id: 'me', message_id: 'm1' }];
    expect(await number()).toBe(1);
  });

  it('goes out with a push', async () => {
    await push();
    expect(db.sent).toHaveLength(1);
    expect(db.sent[0]).toMatchObject({ badge: 3 });
  });

  it('is left off the push, never guessed, when it can’t be read or the person isn’t in golf', async () => {
    const whole = tables.golf_players;
    tables.golf_players = [];
    await push();
    tables.golf_players = whole!;
    const working = client() as { from: (table: string) => unknown };
    const down: unknown = new Proxy({}, { get: (_t, key) => (key === 'then' ? (resolve: (v: unknown) => void) => resolve({ count: null, error: { message: 'down' } }) : () => down) });
    db.client = { from: (table: string) => (table === 'golf_calendar_notifications' ? down : working.from(table)) };
    await sendPushNotificationDirect('new_message', 'me', { senderName: 'Coach', preview: 'now', conversationId: 'c1' });
    expect(db.sent).toHaveLength(2);
    expect(db.sent.map((body) => body.badge)).toEqual([undefined, undefined]);
  });
});
