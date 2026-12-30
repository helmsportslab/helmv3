import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const bell = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock('@/lib/notifications/in-app', () => ({ recordInAppNotification: bell }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: push }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));

import { fanOutTournamentLineup } from '../tournament-fanout';

beforeEach(() => {
  bell.mockReset().mockResolvedValue(undefined);
  push.mockReset().mockResolvedValue({ failed: 0 });
});

describe('the lineup notice (TRN-C38)', () => {
  it('opens the event it is about, from the bell and from the push', async () => {
    await fanOutTournamentLineup('t-1', ['u-1', 'u-1', 'u-2'], 'Winter Links', true);
    expect(bell).toHaveBeenCalledWith(expect.objectContaining({ userIds: ['u-1', 'u-2'], title: 'Lineup posted: Winter Links', body: 'See if you’re in.', actionUrl: '/golf/dashboard/tournaments/t-1' }));
    expect(push).toHaveBeenCalledWith('tournament_lineup', ['u-1', 'u-2'], expect.objectContaining({ url: '/golf/dashboard/tournaments/t-1' }));
  });
});
