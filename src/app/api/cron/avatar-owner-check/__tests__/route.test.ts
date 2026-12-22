import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const OWNED = '00000000-0000-4000-8000-00000000a001';
const GONE = '00000000-0000-4000-8000-00000000a002';
const LOGIN_ONLY = '00000000-0000-4000-8000-00000000a003';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  usersIn: vi.fn(),
  getUserById: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: { from: (bucket: string) => ({ list: (path: string, opts: { offset: number }) => mocks.list(bucket, path, opts), remove: mocks.remove }) },
    from: () => ({ select: () => ({ in: (_c: string, ids: string[]) => mocks.usersIn(ids) }) }),
    auth: { admin: { getUserById: mocks.getUserById } },
  }),
}));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: async <T,>(_job: string, fn: () => Promise<T>): Promise<T> => fn() }));

const request = (secret = 'cron-secret') =>
  new NextRequest('https://helmsportslabs.com/api/cron/avatar-owner-check', { headers: { authorization: `Bearer ${secret}` } });
const run = async (secret?: string) => (await import('@/app/api/cron/avatar-owner-check/route')).GET(request(secret));

describe('GET /api/cron/avatar-owner-check', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('CRON_SECRET', 'cron-secret');
    Object.values(mocks).forEach((m) => m.mockReset());
    mocks.list.mockResolvedValue({ data: [{ name: OWNED }, { name: GONE }, { name: LOGIN_ONLY }, { name: 'readme.txt' }], error: null });
    mocks.usersIn.mockImplementation(async (ids: string[]) => ({ data: ids.filter((id) => id === OWNED).map((id) => ({ id })), error: null }));
    mocks.getUserById.mockImplementation(async (id: string) =>
      id === LOGIN_ONLY ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { status: 404, code: 'user_not_found' } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('lists only the photo folder whose account is gone, and removes nothing', async () => {
    const res = await run();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, foldersChecked: 3, foldersWithNoAccount: 1, unreadableNames: 1, wouldRemove: GONE });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('reads past the first 1,000 folders', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ name: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }));
    mocks.usersIn.mockImplementation(async (ids: string[]) => ({ data: ids.filter((id) => id !== GONE).map((id) => ({ id })), error: null }));
    mocks.list.mockImplementation(async (_b: string, _p: string, { offset }: { offset: number }) => ({ data: offset === 0 ? full : [{ name: GONE }], error: null }));
    await expect((await run()).json()).resolves.toMatchObject({ foldersChecked: 1001, foldersWithNoAccount: 1, wouldRemove: GONE });
  });

  it.each([
    ['the folder list', () => mocks.list.mockResolvedValue({ data: null, error: { message: 'down' } })],
    ['the accounts', () => mocks.usersIn.mockResolvedValue({ data: null, error: { message: 'down' } })],
    ['a login', () => mocks.getUserById.mockResolvedValue({ data: { user: null }, error: { status: 500 } })],
  ])('fails the run when %s can’t be read, instead of calling a photo ownerless', async (_what, breakIt) => {
    breakIt();
    await expect(run()).rejects.toThrow(/avatar owner check/);
  });

  it('answers nobody without the cron secret', async () => {
    expect((await run('wrong')).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
  });
});
