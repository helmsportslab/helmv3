import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  connected: { data: [] as Array<{ user_id: string }> | null, error: null as { message: string } | null },
  asked: [] as string[],
  read: vi.fn(),
  logged: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (_job: string, run: () => unknown) => run() }));
vi.mock('@/lib/crm/calendar-bookings', () => ({ readBookings: mocks.read }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: mocks.logged, logServerError: mocks.logged }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: async (column: string, value: string) => { mocks.asked = [column, value]; return mocks.connected; } }) }) }) }) }));

import { GET } from '../route';

const call = (secret = 'cron-secret') => GET(new Request('https://x.test/api/cron/crm-bookings', { headers: { authorization: `Bearer ${secret}` } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CRON_SECRET', 'cron-secret');
  mocks.connected = { data: [], error: null };
});

it('is for the scheduler only', async () => {
  expect((await call('wrong')).status).toBe(401);
  expect(mocks.read).not.toHaveBeenCalled();
});

it('says so when no calendar is connected', async () => {
  const response = await call();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ skipped: 'not-connected' });
});

it('adds up what each calendar had', async () => {
  mocks.connected.data = [{ user_id: 'a' }, { user_id: 'b' }];
  mocks.read.mockResolvedValueOnce({ added: 1, moved: 0, cancelled: 1, strangers: 0 }).mockResolvedValueOnce(null);
  expect(await (await call()).json()).toEqual({ success: true, added: 1, moved: 0, cancelled: 1, strangers: 0 });
});

it('reads nobody who is no longer an admin', async () => {
  await call();
  expect(mocks.asked).toEqual(['users.role', 'admin']);
});

it('fails out loud when a calendar can’t be read, after reading the others', async () => {
  mocks.connected.data = [{ user_id: 'a' }, { user_id: 'b' }];
  mocks.read.mockRejectedValueOnce(new Error('Google Calendar answered 403')).mockResolvedValueOnce(null);
  expect((await call()).status).toBe(500);
  expect(mocks.logged).toHaveBeenCalledTimes(1);
  expect(mocks.read).toHaveBeenCalledTimes(2);
});
