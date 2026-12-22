import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ coaches: [] as unknown[], pages: [] as unknown[], saved: [] as Array<{ key: string; result: string; changes: unknown[]; due_at: string; complete: boolean; started_at: string }>, claims: [] as string[], saveError: null as { message: string; code?: string; details?: string } | null, failFrom: 'claim' as 'claim' | 'save' }));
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
      // Before it reads a school it puts it down as tried, due tomorrow.
      const isClaim = !db.claims.includes(p_read.key);
      if (isClaim) db.claims.push(p_read.key);
      else db.saved.push(p_read);
      return { data: p_read.changes.length, error: isClaim && db.failFrom === 'save' ? null : db.saveError };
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
  Object.assign(db, { coaches: [], pages: [], saved: [], claims: [], saveError: null, failFrom: 'claim' });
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

  it('puts a school down as tried, due tomorrow, before it reads it', async () => {
    db.coaches = [coach(1)];
    db.pages = [site(1), away];
    const order: string[] = [];
    web.read.mockImplementation(async (url: string) => { order.push(`${db.claims.length} claimed, ${url}`); return { why: 'missing' }; });
    await get();
    expect(order[0]).toBe('1 claimed, https://teams1.example.org/staff-directory');
  });

  it('loses a day and not the run over a school that won’t save, and logs no row of it', async () => {
    db.coaches = [coach(1), coach(2)];
    db.pages = [site(1), site(2), away];
    Object.assign(db, { failFrom: 'save', saveError: { code: '23514', message: 'a check failed', details: 'Failing row contains (Sam Fairway)' } });
    const response = await get();
    expect(response.status).toBe(500);
    expect(db.claims).toEqual(['school 1', 'school 2']);
    const { logServerException } = await import('@/lib/server-error-logger');
    const logged = String(vi.mocked(logServerException).mock.lastCall![0]);
    expect(logged).toContain('23514');
    expect(logged).not.toContain('Fairway');
  });

  it('goes on to the next school when one breaks the reader', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    db.coaches = [coach(1), coach(2)];
    db.pages = [site(1), site(2), away];
    const answer = web.read.getMockImplementation()!;
    web.read.mockImplementation(async (url: string) => { if (url.includes('teams1')) throw new TypeError('a page nobody thought of'); return answer(url); });
    expect(await (await get()).json()).toMatchObject({ tried: 2, read: 1, couldNotRead: 1, notSaved: 0 });
    expect(db.saved.find((read) => read.key === 'school 1')).toMatchObject({ result: 'unreachable', complete: false, changes: [] });
    quiet.mockRestore();
  });

  it('never asks for a page that somebody typed into a public form', async () => {
    const typed = (n: number, source: string, over: object = {}) => ({ ...coach(1), id: `form${n}`, name: `Visitor ${n}`, email: `x@stranger${n}.example`, athletics_url: `https://stranger${n}.example/golf`, source, ...over });
    db.coaches = [{ ...coach(1), email: null }, typed(1, 'website'), typed(2, 'demo_gate'), typed(3, 'website', { school: 'A School Nobody Has' })];
    db.pages = [away];
    expect(await (await get()).json()).toMatchObject({ due: 1, tried: 1 });
    expect(web.read.mock.calls.filter(([url]) => String(url).includes('stranger'))).toEqual([]);
    // The same rows put in by hand would be looked up.
    db.coaches = [{ ...coach(1), email: null }, typed(1, 'manual')];
    Object.assign(db, { claims: [], saved: [] });
    await get();
    expect(web.read.mock.calls.some(([url]) => String(url).includes('stranger1.example'))).toBe(true);
  });
});
