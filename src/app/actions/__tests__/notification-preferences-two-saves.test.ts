import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

/**
 * SET-C50: the switches live in one column that is written back whole. Two saves that started from the same copy ended with the
 * second undoing the first, and both people (or both devices) were told "Saved".
 */
type Row = Record<string, unknown>;
const state: { users: Row[]; beforeWrite: (() => void) | null } = { users: [], beforeWrite: null };

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const real = createFakeSupabase({ user: { id: 'u1' }, tables: { users: state.users } });
    return {
      ...real,
      from: (table: string) => {
        const b = real.from(table);
        return {
          ...b,
          update: (row: Row) => {
            state.beforeWrite?.();
            return b.update(row);
          },
        };
      },
    };
  },
}));

import { updateNotificationPreferences } from '../notification-preferences';

const saved = () => state.users[0]!.notification_preferences;

describe('two saves from the same start', () => {
  beforeEach(() => {
    state.beforeWrite = null;
  });

  it('both survive', async () => {
    state.users = [{ id: 'u1', notification_preferences: { email_messages: true, push_events: true } }];
    // The other device's save lands between this one's read and its write.
    state.beforeWrite = () => {
      state.beforeWrite = null;
      state.users[0]!.notification_preferences = { email_messages: false, push_events: true };
    };
    expect(await updateNotificationPreferences({ push_events: false })).toEqual({ success: true });
    expect(saved()).toEqual({ email_messages: false, push_events: false });
  });

  it('both survive when neither had saved anything before', async () => {
    state.users = [{ id: 'u1', notification_preferences: null }];
    state.beforeWrite = () => {
      state.beforeWrite = null;
      state.users[0]!.notification_preferences = { email_messages: false };
    };
    expect(await updateNotificationPreferences({ quiet_mode: true })).toEqual({ success: true });
    expect(saved()).toEqual({ email_messages: false, quiet_mode: true });
  });

  it('says it did not save when the column never holds still', async () => {
    let n = 0;
    state.users = [{ id: 'u1', notification_preferences: { email_messages: true } }];
    state.beforeWrite = () => {
      state.users[0]!.notification_preferences = { email_messages: true, tick: (n += 1) };
    };
    expect((await updateNotificationPreferences({ push_events: false })).success).toBe(false);
    expect(saved()).not.toHaveProperty('push_events');
  });
});
