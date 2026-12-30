import { afterEach, describe, expect, it, vi } from 'vitest';

const row = vi.hoisted(() => ({ value: null as { id: string } | null }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'coach1' }, error: null }) }) }) }),
  }),
}));
vi.mock('@/lib/coachhelm/v3/chat/ask-db', () => {
  const q: Record<string, unknown> = {};
  for (const k of ['update', 'insert', 'eq', 'select']) q[k] = () => q;
  q.maybeSingle = async () => ({ data: row.value, error: null });
  return { askTables: () => ({ from: () => q }) };
});

import { saveCoachFact } from '../coachhelm-ask';

afterEach(() => {
  row.value = null;
});

describe('saveCoachFact', () => {
  it('a change that matches no fact is a failure, never "saved"', async () => {
    const res = await saveCoachFact({ teamId: 't1', text: 'We practice on Mondays', id: 'gone' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('That fact was removed, so the change wasn’t saved. Add it again instead.');
  });

  it('a change that lands answers with the fact’s id', async () => {
    row.value = { id: 'f1' };
    expect(await saveCoachFact({ teamId: 't1', text: 'We practice on Mondays', id: 'f1' })).toEqual({ success: true, id: 'f1' });
  });
});
