// The picture gallery: every picture says who, live or not, which day and which commit, and an unlabelled one is refused.
import { describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demoPeople, folderOf, keep, labelsOf, nameOf, page, prune, readSets, sawLive, setName, statusOf, toRemove, toSet } from '../gallery.mjs';
import { choose, matches } from '../find.mjs';

const LIVE = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const live = { checkedAt: '2026-12-22T15:00:00Z', commit: LIVE, seen: [{ commit: OLD, first: '2026-12-16T15:00:00Z', last: '2026-12-21T15:00:00Z' }, { commit: LIVE, first: '2026-12-22T15:00:00Z', last: '2026-12-22T15:00:00Z' }] };
const shot = (over = {}) => ({
  url: '/golf/dashboard/calendar', route: '/golf/dashboard/calendar', product: 'golf', access: 'signed-in', session: 'golf:coach',
  viewport: 'phone', theme: 'light', scroll: '0', status: 200, finalPath: '/golf/dashboard/calendar', signInWall: false, shot: 'shots/a.webp', ...over,
});
const report = (over = {}) => ({ commit: LIVE, branch: null, edited: false, database: 'staging', at: '2026-12-22T15:00:00Z', results: [shot()], skipped: [], ...over });
const set = (takenAt, commit, branch = null, edited = false) => ({ dir: `${takenAt.slice(0, 10)}-${branch ?? 'main'}-${commit[0]}${edited ? '-edited' : ''}`, manifest: { takenAt, commit, branch, edited, database: 'staging', pictures: [], missing: [] } });

describe('names', () => {
  it('turns a route into a folder and into words a person reads', () => {
    expect(folderOf('/golf/dashboard')).toBe('golf/home');
    expect(folderOf('/golf/dashboard/roster/[id]')).toBe('golf/roster/id');
    expect(folderOf('/clubhouse-preview/calendar?state=empty')).toBe('clubhouse-preview/calendar/state-empty');
    expect(nameOf('/golf/dashboard')).toBe('Home');
    expect(nameOf('/golf/dashboard/roster/[id]')).toBe('Roster, one');
    expect(nameOf('/clubhouse-preview/calendar?state=empty')).toBe('Calendar (state empty)');
  });
  it('names a set by day, branch and commit, never by live', () => {
    expect(setName(set('2026-12-22T15:00:00Z', LIVE).manifest)).toBe('2026-12-22-aaaaaaaaa');
    expect(setName(set('2026-12-22T15:00:00Z', LIVE, 'agent/ask-maximize', true).manifest)).toBe('2026-12-22-ask-maximize-aaaaaaaaa-edited');
    expect(setName({ ...set('2026-12-22T15:00:00Z', LIVE).manifest, database: 'made-up data' })).toBe('2026-12-22-aaaaaaaaa-made-up-data');
  });
});

describe('toSet', () => {
  it('refuses a sweep that does not say its commit', () => {
    expect(() => toSet(report({ commit: null }))).toThrow(/which commit/);
  });
  it('labels each picture, and lists what has none with why', () => {
    const { manifest } = toSet(report({
      results: [
        shot(),
        shot({ session: 'golf:player', viewport: 'desktop', theme: 'dark', shot: 'shots/b.webp' }),
        shot({ url: '/golf/coach', route: '/golf/coach', finalPath: '/golf/dashboard' }),
        shot({ url: '/golf/dashboard/live', route: '/golf/dashboard/live', status: 500 }),
        shot({ url: '/golf/dashboard/team', route: '/golf/dashboard/team', signInWall: true, finalPath: '/golf/login' }),
        shot({ url: '/golf/dashboard/team', route: '/golf/dashboard/team', signInWall: true, finalPath: '/golf/login', theme: 'dark' }),
      ],
      skipped: [{ route: '/golf/dashboard/rounds/[id]', why: 'a paid call' }],
    }));
    expect(manifest.pictures.map((p) => [p.file, p.who, p.size, p.theme])).toEqual([
      ['golf/calendar/coach-phone-light.webp', 'coach', 'phone', 'light'],
      ['golf/calendar/player-desk-dark.webp', 'player', 'desk', 'dark'],
    ]);
    expect(manifest.missing).toEqual([
      { route: '/golf/dashboard/rounds/[id]', who: 'anyone', why: 'a paid call' },
      { route: '/golf/coach', who: 'coach', why: 'went to /golf/dashboard' },
      { route: '/golf/dashboard/live', who: 'coach', why: 'answered 500' },
      { route: '/golf/dashboard/team', who: 'coach', why: 'asked to sign in' },
    ]);
  });
});

describe('live or not', () => {
  const st = (s, l = live) => { const { live: is, label, detail } = statusOf(s.manifest, l); return [is, label, detail]; };
  it('follows the commit production serves, not a name', () => {
    expect(st(set('2026-12-22T15:00:00Z', LIVE))).toEqual([true, 'LIVE', 'as of Dec 22, 2026']);
    expect(st(set('2026-12-16T15:00:00Z', OLD))).toEqual([false, 'NOT LIVE', 'was live Dec 16, 2026 to Dec 21, 2026']);
    expect(st(set('2026-12-22T15:00:00Z', 'c'.repeat(40), 'agent/x'))).toEqual([false, 'NOT LIVE', 'branch agent/x']);
  });
  it('never calls unsaved changes live, and says unknown when production was not asked', () => {
    expect(st(set('2026-12-22T15:00:00Z', LIVE, null, true))).toEqual([false, 'NOT LIVE', 'main, with unsaved changes']);
    expect(st(set('2026-12-22T15:00:00Z', LIVE), null)[0]).toBe(null);
  });
  it('remembers the days a commit was seen live', () => {
    const next = sawLive(live, LIVE, '2026-12-24T15:00:00Z');
    expect(next.seen.find((s) => s.commit === LIVE)).toEqual({ commit: LIVE, first: '2026-12-22T15:00:00Z', last: '2026-12-24T15:00:00Z' });
    expect(sawLive(null, OLD, '2026-12-24T15:00:00Z').commit).toBe(OLD);
  });
});

describe('toRemove', () => {
  const now = '2026-12-22T16:00:00Z';
  const c = 'c'.repeat(40);
  const sets = [
    set('2026-12-22T15:00:00Z', LIVE), set('2026-12-20T15:00:00Z', LIVE), set('2026-11-20T15:00:00Z', c), set('2026-11-02T15:00:00Z', c),
    set('2025-10-02T15:00:00Z', c), set('2026-12-21T15:00:00Z', c, 'agent/open'), set('2026-12-19T15:00:00Z', c, 'agent/open'), set('2026-12-18T15:00:00Z', c, 'agent/gone'),
  ];
  it('keeps the live set, one a month for a year, and the newest of each open branch', () => {
    expect(toRemove(sets, { live, branches: ['agent/open'], now }).map((s) => s.dir)).toEqual([
      '2026-12-20-main-a', '2026-12-19-agent/open-c', '2026-12-18-agent/gone-c', '2026-11-02-main-c', '2025-10-02-main-c',
    ]);
  });
  it('looks at staging and made-up data separately', () => {
    const demo = { ...sets[0], dir: 'demo', manifest: { ...sets[0].manifest, database: 'made-up data' } };
    expect(toRemove([sets[0], demo], { live, branches: [], now })).toEqual([]);
  });
  it('removes nothing when production or GitHub did not answer', () => {
    expect(toRemove(sets, { live: null, branches: [], now })).toEqual([]);
    expect(toRemove(sets, { live, branches: null, now })).toEqual([]);
  });
});

describe('keep, page and find', () => {
  const made = () => {
    const root = mkdtempSync(join(tmpdir(), 'gallery-'));
    const sweep = join(root, 'sweep');
    mkdirSync(join(sweep, 'shots'), { recursive: true });
    writeFileSync(join(sweep, 'shots/a.webp'), 'picture');
    return { root: join(root, 'gallery'), sweep };
  };
  it('adds to the same day and version instead of replacing it', () => {
    const { root, sweep } = made();
    keep(sweep, report({ skipped: [{ route: '/golf/dashboard/roster', why: 'no link' }, { route: '/golf/dashboard/live', why: 'no link' }] }), root);
    const roster = shot({ url: '/golf/dashboard/roster', route: '/golf/dashboard/roster', finalPath: '/golf/dashboard/roster' });
    const { manifest } = keep(sweep, report({ results: [roster] }), root);
    expect(manifest.pictures.map((p) => p.file)).toEqual(['golf/calendar/coach-phone-light.webp', 'golf/roster/coach-phone-light.webp']);
    expect(manifest.missing.map((m) => m.route)).toEqual(['/golf/dashboard/live']);
  });
  it('files the pictures by screen', () => {
    const { root, sweep } = made();
    const { dir } = keep(sweep, report(), root);
    expect(readFileSync(join(dir, 'golf/calendar/coach-phone-light.webp'), 'utf8')).toBe('picture');
    expect(readdirSync(root)).toEqual(['2026-12-22-aaaaaaaaa']);
    expect(readSets(root)[0].manifest.pictures[0]).not.toHaveProperty('from');
    expect(() => keep(sweep, report({ results: [] }), root)).toThrow(/nothing to keep/);
    expect(existsSync(dir)).toBe(true);
  });
  it('puts the live set first on the page and cannot be broken by a route', () => {
    const { root, sweep } = made();
    keep(sweep, report(), root);
    keep(sweep, report({ commit: OLD, branch: 'agent/x', at: '2026-12-23T15:00:00Z', skipped: [{ route: '</script><b>', why: 'x' }] }), root);
    const html = page(readSets(root), live);
    expect(html.indexOf('"dir":"2026-12-22-aaaaaaaaa"')).toBeLessThan(html.indexOf('"dir":"2026-12-23-x-bbbbbbbbb"'));
    expect(html).not.toContain('</script><b>');
  });
  it('finds by screen, person, size and theme, in the live set first', () => {
    const { manifest } = toSet(report());
    const [p] = manifest.pictures;
    expect(matches(p, ['calendar', 'coach', 'phone', 'light'])).toBe(true);
    expect(matches(p, ['calendar', 'player'])).toBe(false);
    const sets = [set('2026-12-23T15:00:00Z', OLD, 'agent/x'), set('2026-12-22T15:00:00Z', LIVE)];
    expect(choose(sets, live, {}).sets[0].manifest.commit).toBe(LIVE);
    expect(choose(sets, live, { branch: 'x' }).sets[0].manifest.commit).toBe(OLD);
    expect(choose([sets[0]], live, {}).note).toMatch(/No pictures of the live version/);
  });
});

describe('what a set may say', () => {
  it('refuses a sweep without a database, and one taken on production', () => {
    expect(() => toSet(report({ database: null }))).toThrow(/which database/);
    expect(() => toSet(report({ database: 'production' }))).toThrow(/real people/);
    expect(() => toSet(report({ base: 'https://www.helmsportslabs.com' }))).toThrow(/real people/);
  });
  it('calls preview pages made-up data, whatever database their server has', () => {
    const preview = shot({ url: '/clubhouse-preview/calendar', route: '/clubhouse-preview/calendar', finalPath: '/clubhouse-preview/calendar', access: 'fixture', session: 'signed-out' });
    expect(toSet(report({ results: [preview] })).manifest.database).toBe('made-up data');
    expect(toSet(report({ results: [preview, shot()] })).manifest.database).toBe('staging');
  });
});

describe('labelsOf', () => {
  const says = (over) => async () => ({ commit: LIVE, branch: null, edited: false, database: 'staging', why: [], ...over });
  it('refuses production, HELM_ALLOW_PRODUCTION=1 or not, without asking it anything', async () => {
    const saved = process.env.HELM_ALLOW_PRODUCTION;
    process.env.HELM_ALLOW_PRODUCTION = '1';
    const read = vi.fn(says());
    try {
      await expect(labelsOf('https://helmsportslabs.com', read)).rejects.toThrow(/does not open production/);
      expect(read).not.toHaveBeenCalled();
      await expect(labelsOf('http://localhost:3000', says({ database: 'production' }))).rejects.toThrow(/production database/);
    } finally {
      if (saved === undefined) delete process.env.HELM_ALLOW_PRODUCTION; else process.env.HELM_ALLOW_PRODUCTION = saved;
    }
  });
  it('refuses a server that cannot be labelled, and says why', async () => {
    await expect(labelsOf('http://localhost:3000', says({ commit: null, why: ['nothing on this Mac says which version that server runs'] }))).rejects.toThrow(/which version that server runs/);
    await expect(labelsOf('http://localhost:3000', says({ database: null, why: ['its scripts name no database'] }))).rejects.toThrow(/no database/);
    expect((await labelsOf('http://localhost:3000', says())).commit).toBe(LIVE);
  });
});

describe('demoPeople', () => {
  it('signs in once, again after 40 minutes, and ends exactly the sessions it made', async () => {
    let clock = 0;
    const log = [];
    let n = 0;
    const mint = async ({ role }) => { const id = `${role}${++n}`; log.push(`in ${id}`); return { state: id, signOut: async () => { log.push(`out ${id}`); return true; } }; };
    const people = demoPeople('http://localhost:1', mint, () => clock);
    const coach = people.state('coach');
    expect([await coach(), await coach(), await people.state('player')()]).toEqual(['coach1', 'coach1', 'player2']);
    clock = 41 * 60_000;
    expect(await coach()).toBe('coach3');
    await people.end();
    await people.end();
    expect(log).toEqual(['in coach1', 'in player2', 'out coach1', 'in coach3', 'out player2', 'out coach3']);
  });
  it('ends a sign-in that was still under way when the run was stopped', async () => {
    const out = [];
    let done;
    const people = demoPeople('http://localhost:1', ({ role }) => new Promise((r) => { done = () => r({ state: role, signOut: async () => { out.push(role); return true; } }); }));
    const asked = people.state('coach')();
    const ended = people.end();
    done();
    await Promise.all([asked, ended]);
    expect(out).toEqual(['coach']);
  });
  it('says so when staging did not end one, and still ends the other', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const out = [];
    const people = demoPeople('http://localhost:1', async ({ role }) => ({ state: role, signOut: async () => { out.push(role); if (role === 'coach') throw new Error('offline'); return true; } }));
    await people.state('coach')();
    await people.state('player')();
    await people.end();
    expect(out).toEqual(['coach', 'player']);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

describe('prune', () => {
  const root = () => {
    const dir = mkdtempSync(join(tmpdir(), 'gallery-'));
    for (const s of [set('2026-12-22T15:00:00Z', LIVE), set('2026-12-20T15:00:00Z', LIVE)]) {
      mkdirSync(join(dir, s.dir), { recursive: true });
      writeFileSync(join(dir, s.dir, 'manifest.json'), JSON.stringify(s.manifest));
    }
    writeFileSync(join(dir, 'live.json'), JSON.stringify(live));
    return dir;
  };
  const quiet = () => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); };
  it('deletes nothing when production does not answer, whatever live.json still holds', () => {
    quiet();
    const dir = root();
    expect(prune(dir, true, { ask: () => ({ live, answered: false }), heads: () => [] })).toBe(1);
    expect(readSets(dir)).toHaveLength(2);
    expect(prune(dir, true, { ask: () => ({ live, answered: true }), heads: () => null })).toBe(1);
    expect(readSets(dir)).toHaveLength(2);
    vi.restoreAllMocks();
  });
  it('lists first, and deletes the older live set only with --yes', () => {
    quiet();
    const dir = root();
    const answered = { ask: () => ({ live, answered: true }), heads: () => [] };
    prune(dir, false, answered);
    expect(readSets(dir)).toHaveLength(2);
    prune(dir, true, answered);
    expect(readSets(dir).map((s) => s.dir)).toEqual(['2026-12-22-main-a']);
    vi.restoreAllMocks();
  });
});
