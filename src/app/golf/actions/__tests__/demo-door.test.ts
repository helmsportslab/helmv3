import { beforeEach, describe, expect, it, vi } from 'vitest';

const PAT = '3f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f';
const MERGED = '5f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f';
const mocks = vi.hoisted(() => ({
  coach: null as null | Record<string, string | null>,
  emailedAt: null as string | null,
  mergedInto: null as string | null,
  admin: false,
  persist: true,
  over: [] as string[],
  opened: vi.fn(async (_table: string, _row: Record<string, unknown>): Promise<{ error: { message: string } | null }> => ({ error: null })),
  afterwards: [] as Array<() => Promise<void>>,
  logged: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'user-agent': 'Mozilla/5.0 Safari/605.1', 'x-forwarded-for': '203.0.113.7' }) }));
vi.mock('next/server', () => ({ after: (work: () => Promise<void>) => { mocks.afterwards.push(work); } }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_name: string, _context: object, run: unknown) => run }));
vi.mock('@/lib/auth/rate-limit', () => ({ checkRateLimit: async (key: string) => ({ allowed: !mocks.over.some((k) => key.startsWith(k)) }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: mocks.logged }));
vi.mock('@/lib/crm/require-crm-admin', () => ({ requireAdmin: async () => { if (!mocks.admin) throw new Error('Forbidden'); return { userId: 'me' }; } }));
vi.mock('@/lib/telemetry-gate', () => ({ shouldPersistAdminTables: () => mocks.persist }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'crm_demo_opens') return { insert: (row: Record<string, unknown>) => mocks.opened(table, row) };
      const rows: Record<string, unknown> | null = table === 'crm_coaches' ? mocks.coach
        : table === 'crm_notes' ? (mocks.mergedInto ? { id: '', coach_id: mocks.mergedInto } : null)
          : mocks.emailedAt ? { id: '', contact_date: mocks.emailedAt } : null;
      let matches = true;
      let old: Record<string, unknown> | null = null;
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column !== 'id') return query;
          matches = rows?.id === value;
          old = mocks.mergedInto && value === MERGED ? { ...mocks.coach, id: MERGED, name: 'Old Name', is_archived: true } : null;
          return query;
        },
        like: () => query,
        ilike: () => query,
        order: () => query,
        limit: () => Object.assign(Promise.resolve({ data: rows ? [rows] : [], error: null }), query),
        maybeSingle: async () => ({ data: old ?? (matches ? rows : null), error: null }),
      };
      return query;
    },
  }),
}));

import { openDemoDoor } from '../demo-door';

const settle = () => Promise.all(mocks.afterwards.splice(0).map((work) => work()));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks, { coach: { id: PAT, name: 'Dr. Pat Rivera, Ph.D.', email: 'pat@example.edu', school: 'Example University' }, emailedAt: null, mergedInto: null, admin: false, persist: true, over: [], afterwards: [] });
});

describe('at the demo’s door', () => {
  it('greets the coach the link names, tells the page nothing else, and writes down that they looked', async () => {
    expect(await openDemoDoor({ c: PAT })).toEqual({ id: PAT, name: 'Coach Rivera', school: 'Example University' });
    expect(mocks.opened).not.toHaveBeenCalled();
    await settle();
    expect(mocks.opened).toHaveBeenCalledWith('crm_demo_opens', expect.objectContaining({ coach_id: PAT, source: 'email', traffic_quality: 'unknown' }));
  });

  it('marks a mail scanner as one', async () => {
    mocks.emailedAt = new Date(Date.now() - 20_000).toISOString();
    await openDemoDoor({ c: PAT });
    await settle();
    expect(mocks.opened).toHaveBeenCalledWith('crm_demo_opens', expect.objectContaining({ traffic_quality: 'automated' }));
  });

  it('writes down an older invite, and never says whether we know the address', async () => {
    expect(await openDemoDoor({ ref: 'Pat@Example.edu' })).toBeNull();
    await settle();
    expect(mocks.opened).toHaveBeenCalledTimes(1);
    mocks.coach = null;
    expect(await openDemoDoor({ ref: 'nobody@example.edu' })).toBeNull();
    await settle();
    expect(mocks.opened).toHaveBeenCalledTimes(1);
  });

  it('follows a merged coach’s old link to the record that stayed', async () => {
    mocks.mergedInto = PAT;
    expect(await openDemoDoor({ c: MERGED })).toEqual({ id: PAT, name: 'Coach Rivera', school: 'Example University' });
    await settle();
    expect(mocks.opened).toHaveBeenCalledWith('crm_demo_opens', expect.objectContaining({ coach_id: PAT }));
  });

  it('greets nobody we have put away', async () => {
    mocks.coach = { ...mocks.coach, is_archived: true } as never;
    expect(await openDemoDoor({ c: PAT })).toBeNull();
  });

  it('leaves no trace on the coach when one of us tries their link', async () => {
    mocks.admin = true;
    expect(await openDemoDoor({ c: PAT })).toMatchObject({ name: 'Coach Rivera' });
    await settle();
    expect(mocks.opened).not.toHaveBeenCalled();
  });

  it('knows nobody on a link that is made up, and writes nothing from a preview or under a flood', async () => {
    for (const c of ['nonsense', '4f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f', '', null, { id: PAT } as never]) expect(await openDemoDoor({ c })).toBeNull();
    mocks.persist = false;
    expect(await openDemoDoor({ c: PAT })).not.toBeNull();
    await settle();
    mocks.persist = true;
    mocks.over = ['crm:demo-open'];
    expect(await openDemoDoor({ c: PAT })).not.toBeNull();
    await settle();
    mocks.over = ['demo:door'];
    expect(await openDemoDoor({ c: PAT })).toBeNull();
    await settle();
    expect(mocks.opened).not.toHaveBeenCalled();
  });

  it('greets them with no name to use, and still opens when the note can’t be saved', async () => {
    mocks.coach = { id: PAT, name: 'pat', email: 'pat@example.edu', school: 'example' };
    mocks.opened.mockResolvedValueOnce({ error: { message: 'down' } });
    expect(await openDemoDoor({ c: PAT })).toEqual({ id: PAT, name: 'Coach', school: '' });
    await settle();
    expect(mocks.logged).toHaveBeenCalledTimes(1);
  });
});
