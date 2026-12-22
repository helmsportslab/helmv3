// The picture gallery: every picture says who, live or not, which day and which commit, and an unlabelled one is refused.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { folderOf, keep, nameOf, page, readSets, sawLive, setName, statusOf, toRemove, toSet } from '../gallery.mjs';
import { choose, matches } from '../find.mjs';
import { provenance } from '../sweep.mjs';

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

describe('provenance', () => {
  const git = (args) => ({ 'rev-parse': args.includes('HEAD') ? LIVE : OLD, branch: 'agent/x', status: ' M a' })[args[0]];
  it('reads this checkout for its own server, and guesses nothing about another one', () => {
    expect(provenance({ startDev: true }, git)).toEqual({ commit: LIVE, branch: 'agent/x', edited: true, database: 'made-up data' });
    expect(provenance({ commit: 'bbb', database: 'staging' }, git)).toEqual({ commit: OLD, branch: null, edited: false, database: 'staging' });
    expect(provenance({}, git).commit).toBe(null);
  });
});
