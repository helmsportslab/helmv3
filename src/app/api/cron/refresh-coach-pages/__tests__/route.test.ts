import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ coaches: [] as unknown[], pages: [] as unknown[], saved: [] as Array<{ key: string; result: string; changes: unknown[] }>, saveError: null as { message: string } | null }));
const web = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock('@/lib/crm/coach-pages/athletics-sites.json', () => ({ default: [{ names: ['Away College'], site: 'teams99.example.org', division: 'D3', conference: 'Away Conference' }, { names: ['Ours', 'Our College'], site: 'teams98.example.org', division: null, conference: null }] }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (_job: string, run: () => Promise<Response>) => run() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => undefined), logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/crm/coach-pages/polite-fetch', () => ({ createReader: () => web }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const query = { select: () => query, order: () => query, range: async (from: number) => ({ data: from === 0 ? (table === 'crm_coaches' ? db.coaches : db.pages) : [], error: null }) };
      return query;
    },
    // Reading and this one call are all the job may do. A write to a coach, or an approval, has nothing to land on here.
    rpc: async (name: string, { p_read }: { p_read: (typeof db.saved)[number] }) => {
      if (name !== 'crm_save_school_read') throw new Error(`The job called ${name}`);
      db.saved.push(p_read);
      return { data: p_read.changes.length, error: db.saveError };
    },
  }),
}));

import { GET } from '../route';

const get = (secret = 'test-secret') => GET(new Request('https://x.test/api/cron/refresh-coach-pages', { headers: { authorization: `Bearer ${secret}` } }));
const coach = (n: number) => ({ id: `c${n}`, name: 'Sam Fairway', title: 'Head Coach', email: `sam@school${n}.example`, phone: null, cell_phone: null, school: `School ${n}`, division: 'NAIA', program: 'mens', athletics_url: null, is_archived: false });
const site = (n: number) => ({ school_key: `school ${n}`, site: `teams${n}.example.org`, site_from: 'homepage', due_at: '2026-01-01T00:00:00Z' });

/** The member the CRM has nobody at, read already. */
const away = { school_key: 'away college', site: null, site_from: null, due_at: '2999-01-01T00:00:00Z' };

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'test-secret');
  Object.assign(db, { coaches: [], pages: [], saved: [], saveError: null });
  web.read.mockReset().mockImplementation(async (url: string) => (!url.endsWith('/staff-directory') ? { why: 'missing' } : { url, html: `<table><tr><th>Name</th><th>Title</th><th>Email</th><th>Phone</th></tr><tr><td>Sam Fairway</td><td>Head Golf Coach</td><td>sam@${new URL(url).host.replace('teams', 'school').replace('.example.org', '.example')}</td><td>555-255-0111</td></tr></table>` }));
});

describe('refresh-coach-pages', () => {
  it('turns away anybody without the secret, before reading anything', async () => {
    expect((await get('wrong')).status).toBe(401);
    expect(web.read).not.toHaveBeenCalled();
  });

  it('saves what a due school’s page says as suggestions', async () => {
    db.coaches = [coach(1)];
    db.pages = [site(1), away];
    expect(await (await get()).json()).toEqual({ ok: true, due: 1, tried: 1, read: 1, couldNotRead: 0, suggestions: 1, notSaved: 0 });
    expect(db.saved[0]).toMatchObject({ key: 'school 1', result: 'read', site: 'teams1.example.org', changes: [{ kind: 'phone', coach_id: 'c1', old_value: null, new_value: '555-255-0111' }] });
  });

  it('looks for coaches at a member the CRM has nobody at, after the schools it has', async () => {
    db.coaches = [coach(1)];
    db.pages = [site(1)];
    expect(await (await get()).json()).toMatchObject({ due: 2, tried: 2 });
    expect(db.saved.find((read) => read.key === 'away college')).toMatchObject({
      school: 'Away College', result: 'read',
      changes: [{ kind: 'new_coach', coach_id: null, person: { name: 'Sam Fairway', email: 'sam@school99.example', division: 'D3', conference: 'Away Conference', newSchool: true, program: null } }],
    });
  });

  it('offers nobody there when the school turns out to be in the CRM under another name', async () => {
    db.coaches = [{ ...coach(1), email: 'sam@school99.example' }];
    db.pages = [{ ...site(1), due_at: '2999-01-01T00:00:00Z' }];
    await get();
    expect(db.saved).toEqual([expect.objectContaining({ key: 'away college', result: 'read', changes: [], checks: [] })]);
  });

  it('stops at once when nothing is due', async () => {
    db.coaches = [coach(1)];
    db.pages = [{ ...site(1), due_at: '2999-01-01T00:00:00Z' }, away];
    expect(await (await get()).json()).toMatchObject({ due: 0, tried: 0 });
    expect(web.read).not.toHaveBeenCalled();
  });

  it('takes only so many schools a run, one time each', async () => {
    db.coaches = Array.from({ length: 40 }, (_, n) => coach(n));
    db.pages = [...Array.from({ length: 40 }, (_, n) => site(n)), away];
    expect(await (await get()).json()).toMatchObject({ due: 40, tried: 32 });
    expect(new Set(db.saved.map((read) => read.key)).size).toBe(32);
  });

  it('saves a refusal with nothing about anybody', async () => {
    db.coaches = [coach(1)];
    db.pages = [site(1), away];
    web.read.mockResolvedValue({ why: 'refused' });
    expect(await (await get()).json()).toMatchObject({ read: 0, couldNotRead: 1, suggestions: 0 });
    expect(db.saved[0]).toMatchObject({ result: 'refused', checks: [], changes: [] });
  });

  it('fails when nothing could be saved', async () => {
    db.coaches = [coach(1)];
    db.pages = [site(1), away];
    db.saveError = { message: 'down' };
    expect((await get()).status).toBe(500);
  });
});
