import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

/** A read that failed was answered as "no choices saved", which a caller could then save over every stored choice. */
let fake: FakeSupabase;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { loadMyNotificationPrefs, setAllChannels } from '../v3/notification-prefs';

const stored = { practice: { push: false, email: true, in_app: true } };
function seed(queryErrors?: Record<string, unknown>) {
  fake = createFakeSupabase({
    user: { id: 'u1' },
    tables: {
      golf_players: [{ id: 'p1', user_id: 'u1' }],
      golf_player_notification_state: [{ player_id: 'p1', prefs: stored, quiet_mode: true }],
    },
    queryErrors,
  });
}
const timeout = { message: 'canceling statement due to statement timeout' };
afterEach(() => vi.clearAllMocks());

describe('a player’s notification choices', () => {
  it('are answered as stored', async () => {
    seed();
    expect(await loadMyNotificationPrefs()).toEqual({ ok: true, prefs: { prefs: stored, quiet_mode: true } });
  });
  it.each(['golf_players', 'golf_player_notification_state'])('are not answered as none when %s fails to read', async (table) => {
    seed({ [table]: timeout });
    expect(await loadMyNotificationPrefs()).toEqual({ ok: false, error: 'Internal error' });
  });
  it('are not replaced, nor quiet mode reported off, when the row fails to read first', async () => {
    seed({ golf_player_notification_state: timeout });
    expect((await setAllChannels({})).ok).toBe(false);
    // The same database, answering again.
    expect((await loadMyNotificationPrefs()).prefs?.prefs).toEqual(stored);
  });
});
