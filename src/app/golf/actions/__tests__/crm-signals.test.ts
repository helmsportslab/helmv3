// The three Signals lists that were read here are now Today's plan, worked out from the coaches already on the page. Their
// rules (an unset archive flag counts as not archived, nobody who can't be emailed is asked for a next step) are in
// admin/crm/components/today/__tests__/today-plan.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: { id: 'admin-1' } as { id: string } | null, update: vi.fn(), eq: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: mocks.user } }) },
    from: () => ({ update: mocks.update }),
  }),
}));

import { setNextFollowUp } from '../crm-signals';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = { id: 'admin-1' };
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockResolvedValue({ error: null });
});

describe('setNextFollowUp', () => {
  it('sets and clears the date on that coach only', async () => {
    await setNextFollowUp('c1', '2026-12-24T14:00:00Z');
    await setNextFollowUp('c1', null);
    expect(mocks.update.mock.calls).toEqual([[{ next_follow_up_at: '2026-12-24T14:00:00Z' }], [{ next_follow_up_at: null }]]);
    expect(mocks.eq).toHaveBeenCalledWith('id', 'c1');
  });
  it('writes nothing when signed out, and says when a write failed', async () => {
    mocks.eq.mockResolvedValue({ error: { message: 'down' } });
    await expect(setNextFollowUp('c1', null)).rejects.toThrow('down');
    mocks.update.mockClear();
    mocks.user = null;
    await expect(setNextFollowUp('c1', null)).rejects.toThrow('Unauthorized');
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
