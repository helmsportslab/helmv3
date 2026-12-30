import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The browser's own reads behind the new-program check: a read that failed is "unread", never a yes or a no. */
const answer = vi.hoisted(() => ({ value: { data: null, error: null } as { data: unknown; error: unknown } }));
const chReport = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/coach-entry', () => ({ getGolfCoachEntry: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getUser: vi.fn() }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => answer.value }) }) }) }),
}));

import { browserCoachGuard } from '../coach-guard';

beforeEach(() => {
  vi.clearAllMocks();
  answer.value = { data: null, error: null };
});

describe.each(['hasCoachRow', 'hasPlayerRow'] as const)('%s', (read) => {
  it('answers yes or no only when the row was read', async () => {
    expect(await browserCoachGuard()[read]('u1')).toBe(false);
    answer.value = { data: { id: 'r1' }, error: null };
    expect(await browserCoachGuard()[read]('u1')).toBe(true);
    answer.value = { data: null, error: { message: 'timeout' } };
    expect(await browserCoachGuard()[read]('u1')).toBe('unread');
    expect(chReport).toHaveBeenCalledTimes(1);
  });
});
