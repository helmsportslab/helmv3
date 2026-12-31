/**
 * Codex review of PR #2717: the notices after a score correction and a squad reopen resolved as "told" even when no
 * channel reached the player (allSettledReported never throws, a push reports failure as `success: false`, and the bell
 * insert logs and swallows). They now resolve whether every player was reached on at least one channel: the bell row
 * written, or a push that reached a device.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import type { Database } from '@/lib/types/database';

type Sb = SupabaseClient<Database>;

const channel = vi.hoisted(() => ({
  bell: 'written' as 'written' | 'failed' | 'threw',
  push: {} as Record<string, { success: boolean; delivered?: number } | 'threw'>,
}));

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => createFakeSupabase({ tables: {} }) }));
vi.mock('@/lib/notifications/in-app', () => ({
  recordInAppNotification: vi.fn(async () => {
    if (channel.bell === 'threw') throw new Error('bell down');
    return channel.bell === 'written';
  }),
  recordInAppNotificationOnce: vi.fn(async () => {
    if (channel.bell === 'threw') throw new Error('bell down');
    return channel.bell;
  }),
}));
vi.mock('@/lib/notifications/push', () => ({
  sendPushNotification: vi.fn(async (_type: string, userId: string) => {
    const r = channel.push[userId] ?? { success: true };
    if (r === 'threw') throw new Error('push down');
    return r;
  }),
}));

const { notifyScoreCorrected, notifySquadReopened } = await import('../player-notify');

const players = (rows: Array<{ id: string; user_id: string | null }>) => createFakeSupabase({ tables: { golf_players: rows } }) as unknown as Sb;
const corrected = (sb: Sb) => notifyScoreCorrected(sb, { qualifierId: 'q1', qualifierName: 'Fall Qualifier', playerId: 'p1', roundNumber: 2, total: 74, once: { key: ['c1'], repeat: false } });
const reopened = (sb: Sb, playerIds: string[]) => notifySquadReopened(sb, { qualifierId: 'q1', qualifierName: 'Fall Qualifier', playerIds });

beforeEach(() => {
  channel.bell = 'written';
  channel.push = {};
});

describe('score corrected: told means at least one channel reached the player', () => {
  const sb = () => players([{ id: 'p1', user_id: 'u1' }]);

  it('the bell row written is a player told, though the push only queued or found no device', async () => {
    await expect(corrected(sb())).resolves.toBe(true);
  });

  it('a push that reached a device is a player told, though the bell failed', async () => {
    channel.bell = 'failed';
    channel.push = { u1: { success: true, delivered: 1 } };
    await expect(corrected(sb())).resolves.toBe(true);
  });

  it('both channels failing is not told: the bell insert failed and the push reported failure', async () => {
    channel.bell = 'failed';
    channel.push = { u1: { success: false } };
    await expect(corrected(sb())).resolves.toBe(false);
  });

  it('both channels throwing is not told, and still never throws', async () => {
    channel.bell = 'threw';
    channel.push = { u1: 'threw' };
    await expect(corrected(sb())).resolves.toBe(false);
  });

  it('a push that only reported success (opted out, no device, queued) with a failed bell is not told', async () => {
    channel.bell = 'failed';
    await expect(corrected(sb())).resolves.toBe(false);
  });
});

describe('squad reopened: false when any player on it got nothing', () => {
  it('every player reached by the bell is told', async () => {
    await expect(reopened(players([{ id: 'p1', user_id: 'u1' }, { id: 'p2', user_id: 'u2' }]), ['p1', 'p2'])).resolves.toBe(true);
  });

  it('with the bell down, one player whose push reached a device and one whose did not is not everyone told', async () => {
    channel.bell = 'failed';
    channel.push = { u1: { success: true, delivered: 2 }, u2: { success: false } };
    await expect(reopened(players([{ id: 'p1', user_id: 'u1' }, { id: 'p2', user_id: 'u2' }]), ['p1', 'p2'])).resolves.toBe(false);
  });

  it('a player with no account could not be told', async () => {
    await expect(reopened(players([{ id: 'p1', user_id: 'u1' }, { id: 'p2', user_id: null }]), ['p1', 'p2'])).resolves.toBe(false);
  });

  it('no players is nothing to tell', async () => {
    await expect(reopened(players([]), [])).resolves.toBe(true);
  });
});
