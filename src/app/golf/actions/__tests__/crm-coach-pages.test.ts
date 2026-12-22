import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn(), updated: [] as Array<Record<string, unknown>>, rows: [{ school_key: 'x' }] as unknown[] }));
const admin = vi.hoisted(() => ({ requireAdmin: vi.fn() }));
vi.mock('@/lib/crm/require-crm-admin', () => admin);
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => undefined), logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: db.rpc,
    from: () => ({ update: (values: Record<string, unknown>) => { db.updated.push(values); return { eq: () => ({ select: async () => ({ data: db.rows, error: null }) }) }; } }),
  }),
}));

import { decideCoachUpdates, saveSchoolSite } from '../crm-coach-pages';

const id = (n: number) => `e3000000-0000-4000-8000-00000000000${n}`;

beforeEach(() => {
  vi.clearAllMocks();
  admin.requireAdmin.mockResolvedValue({ userId: 'admin' });
  Object.assign(db, { updated: [], rows: [{ school_key: 'x' }] });
});

describe('decideCoachUpdates', () => {
  it('tells what was saved from what the CRM had overtaken', async () => {
    db.rpc.mockResolvedValue({ data: [{ proposal_id: id(1), outcome: 'approved' }, { proposal_id: id(2), outcome: 'changed' }], error: null });
    expect(await decideCoachUpdates([id(1), id(2), id(3)], true)).toEqual({ done: [id(1)], changed: [id(2), id(3)], failed: [] });
    expect(db.rpc).toHaveBeenCalledWith('crm_decide_coach_proposals', { p_ids: [id(1), id(2), id(3)], p_approve: true });
  });
  it('asks 500 at a time, and names the ones that didn’t save', async () => {
    const many = Array.from({ length: 1_201 }, (_, n) => `e3000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
    db.rpc.mockImplementation(async (_name: string, { p_ids }: { p_ids: string[] }) =>
      p_ids.includes(many[600]!) ? { data: null, error: { code: '57014', message: 'timeout' } } : { data: p_ids.map((p) => ({ proposal_id: p, outcome: 'approved' })), error: null });
    expect(await decideCoachUpdates(many, true)).toEqual({ done: [...many.slice(0, 500), ...many.slice(1_000)], changed: [], failed: many.slice(500, 1_000) });
    expect(db.rpc.mock.calls.map(([, sent]) => (sent as { p_ids: string[] }).p_ids.length)).toEqual([500, 500, 201]);
  });
  it('asks the database nothing for a visitor, or for ids that aren’t ids', async () => {
    expect(await decideCoachUpdates(['1 or 1=1'], true)).toEqual({ error: 'Nothing was picked.' });
    admin.requireAdmin.mockRejectedValue(new Error('no'));
    await expect(decideCoachUpdates([id(1)], true)).rejects.toThrow();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it('says when it didn’t save', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'secret detail' } });
    expect(await decideCoachUpdates([id(1)], false)).toEqual({ error: 'That didn’t save. Try again.' });
  });
});

describe('saveSchoolSite', () => {
  it('keeps the site and makes the school due', async () => {
    expect(await saveSchoolSite('x', ' goexample.com/sports/golf ')).toEqual({ site: 'goexample.com' });
    expect(db.updated[0]).toMatchObject({ site: 'goexample.com', site_from: 'person', page_url: 'https://goexample.com/sports/golf', result: null });
  });
  it.each(['', 'golf', 'http://localhost/x', 'http://10.0.0.1/', 'https://goexample.com:8080/', 'https://a:b@goexample.com/', 'https://:b@goexample.com/', 'javascript:alert(1)'])('refuses %s', async (address) => {
    expect(await saveSchoolSite('x', address)).toHaveProperty('error');
    expect(db.updated).toEqual([]);
  });
});
