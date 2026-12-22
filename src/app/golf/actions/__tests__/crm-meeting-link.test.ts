import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ admin: true, event: {} as Record<string, unknown>, moved: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock('@/lib/crm/require-crm-admin', () => ({ requireAdmin: async () => { if (!mocks.admin) throw new Error('Admins only'); } }));
vi.mock('@/lib/crm/calendar-bookings', () => ({ moveCoachOn: mocks.moved }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => undefined) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: mocks.event, error: null }) }) }) }) }) }));

import { linkMeeting } from '../crm-meeting-path';

const ID = '3f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f';
const soon = new Date(Date.now() + 86_400_000).toISOString();

beforeEach(() => { vi.clearAllMocks(); mocks.admin = true; mocks.event = { coach_id: 'c1', start_time: soon, status: 'scheduled' }; });

it('moves the coach on to the meeting', async () => {
  await linkMeeting(ID);
  expect(mocks.moved).toHaveBeenCalledWith(expect.anything(), 'c1', soon);
});

it.each([['with no coach', { coach_id: null }], ['that is over', { start_time: '2026-01-01T00:00:00Z' }], ['that is off', { status: 'cancelled' }]])('does nothing for one %s', async (_which, over) => {
  Object.assign(mocks.event, over);
  await linkMeeting(ID);
  expect(mocks.moved).not.toHaveBeenCalled();
});

it('is for admins', async () => {
  mocks.admin = false;
  await expect(linkMeeting(ID)).rejects.toThrow('Admins only');
  expect(mocks.moved).not.toHaveBeenCalled();
});
