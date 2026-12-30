import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const answer = vi.hoisted(() => ({ value: { data: null, error: null } as { data: { token: string } | null; error: unknown } }));
const logServerError = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));
const broken = vi.hoisted(() => ({ client: false }));
const client = () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => answer.value }) }) }) });
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    if (broken.client) throw new Error('not set up');
    return client();
  },
}));

import { resolveStaffInviteCode } from '../staff-invite-lookup';

beforeEach(() => {
  vi.clearAllMocks();
  broken.client = false;
  answer.value = { data: null, error: null };
});

describe('finding the invite behind a staff code', () => {
  it('answers with the invite, or null when no invite has that code', async () => {
    expect(await resolveStaffInviteCode('ABCD2345')).toBeNull();
    answer.value = { data: { token: 'signed.invite' }, error: null };
    expect(await resolveStaffInviteCode(' abcd2345 ')).toBe('signed.invite');
  });

  it('throws when the read fails, so a failure is never taken for no invite', async () => {
    answer.value = { data: null, error: { message: 'timeout' } };
    await expect(resolveStaffInviteCode('ABCD2345')).rejects.toThrow();
    expect(logServerError).toHaveBeenCalledTimes(1);
    broken.client = true;
    await expect(resolveStaffInviteCode('ABCD2345')).rejects.toThrow();
    expect(logServerError).toHaveBeenCalledTimes(2);
  });
});
