import { beforeEach, describe, expect, it, vi } from 'vitest';

type Res = { data?: unknown; count?: number | null; error: { code: string; message: string } | null };
const tables: Record<string, Res> = {};
let user: { id: string } | null = { id: 'coach-user' };
const from = (t: string) => {
  const q = { select: () => q, in: async () => tables[t] };
  return q;
};
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, auth: { getUser: async () => ({ data: { user }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));

import { readPracticeOnEvent } from '../practice-event';

describe('what a calendar delete would take with it (PRAC-C11)', () => {
  beforeEach(() => {
    user = { id: 'coach-user' };
    tables.golf_practice_plans = { data: [{ id: 'p1' }], error: null };
    tables.golf_practice_drill_results = { count: 12, error: null };
  });
  it('names the plan and its scores', async () => {
    expect(await readPracticeOnEvent('e1')).toEqual({ success: true, plans: 1, scores: 12 });
  });
  it('an event with no plan has nothing on it', async () => {
    tables.golf_practice_plans = { data: [], error: null };
    expect(await readPracticeOnEvent('e1')).toEqual({ success: true, plans: 0, scores: 0 });
  });
  it('a failed read is never "nothing on it"', async () => {
    tables.golf_practice_drill_results = { count: null, error: { code: '57014', message: 'timeout' } };
    expect(await readPracticeOnEvent('e1')).toEqual({ success: false, error: 'Couldn’t check this practice for a plan or scores. Try again.' });
  });
  it('asks a signed out coach to sign in', async () => {
    user = null;
    expect(await readPracticeOnEvent('e1')).toMatchObject({ success: false });
  });
});
