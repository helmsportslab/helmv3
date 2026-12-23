/**
 * Item 18: pushes carried no app icon number. It is the unread chat messages plus the bell's number without chat rows.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));

import { appBadgeCount } from '../app-badge-count';

const ME = 'me';
const now = new Date().toISOString();
const msg = (id: string, sender_id = 'other') => ({ id, conversation_id: 'c1', sender_id, is_deleted: false, is_test: false, created_at: now, hidden_from_me: false });
const bellRow = (id: string, notification_type: string, read_at: string | null = null) => ({ id, user_id: ME, notification_type, read_at, created_at: now });
const tables = () => ({
  golf_conversation_participants: [{ conversation_id: 'c1', user_id: ME, last_read_at: '2020-01-01T00:00:00Z' }],
  golf_messages: [msg('m1'), msg('m2'), msg('mine', ME)],
  notifications: [{ id: 'n1', user_id: ME, read_at: null, created_at: now, data: {} }],
  golf_calendar_notifications: [bellRow('r1', 'message'), bellRow('r2', 'event_reminder_24h'), bellRow('r3', 'event_cancelled', now)],
});

afterEach(() => vi.useRealTimers());

describe('the number on the app icon', () => {
  it('is the unread messages plus the bell without its message rows', async () => {
    // 2 messages + 1 notification + 1 reminder; the message's own bell row is not counted twice.
    expect(await appBadgeCount(createFakeSupabase({ tables: tables() }) as never, ME)).toBe(4);
  });

  it('is no number at all when a read fails, so the icon keeps what it had', async () => {
    const broken = { from: () => { throw new Error('down'); } };
    expect(await appBadgeCount(broken as never, ME)).toBeNull();
  });
});
