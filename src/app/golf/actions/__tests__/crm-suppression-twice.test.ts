import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers = vi.hoisted(() => [] as Array<{ data: unknown; error: { code?: string; message: string } | null }>);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } }, error: null }) },
    from: () => {
      const query: object = new Proxy({}, { get: (_t, step: string) => (step === 'single' ? async () => answers.shift() : () => query) });
      return query;
    },
  }),
}));

import { addSuppression } from '../crm-foundations';

beforeEach(() => { answers.length = 0; });

describe('addSuppression', () => {
  it('is done, not failed, when the address is already on the list', async () => {
    answers.push({ data: null, error: { code: '23505', message: 'duplicate key value' } }, { data: { id: 's1', email: 'a@x.edu' }, error: null });
    await expect(addSuppression({ email: 'a@x.edu', reason: 'manual' })).resolves.toMatchObject({ id: 's1' });
  });

  it('still fails when it could not be saved', async () => {
    answers.push({ data: null, error: { code: '42501', message: 'permission denied' } });
    await expect(addSuppression({ email: 'a@x.edu', reason: 'manual' })).rejects.toThrow('permission denied');
  });
});
