// What a signed-in run leaves behind: nothing. The staging key it fetched is deleted, its own demo sign-ins are ended and
// its working folder goes, whether the run worked or not. A key that was there before stays.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const it_ = vi.hoisted(() => ({ key: '', log: [], sweep: null, shows: null }));
vi.mock('../server-facts.mjs', () => ({ readServer: async () => it_.shows }));
vi.mock('../../clubhouse/audit/session.mjs', () => ({
  get KEYFILE() { return it_.key; },
  mintState: async ({ role }) => {
    writeFileSync(it_.key, 'key');
    it_.log.push(`in ${role}`);
    return { state: { role }, signOut: async () => { it_.log.push(`out ${role}`); return true; } };
  },
}));
vi.mock('../sweep.mjs', () => ({ main: (argv, o) => it_.sweep(argv, o) }));
const { shoot } = await import('../gallery.mjs');

const COMMIT = 'a'.repeat(40);
const get = (name) => ({ '--base': 'http://localhost:3000' })[name];
const outOf = (argv) => argv[argv.indexOf('--out') + 1];
const shot = (session) => ({ url: '/golf/dashboard', route: '/golf/dashboard', product: 'golf', access: 'signed-in', session, viewport: 'phone', theme: 'light', scroll: '0', status: 200, finalPath: '/golf/dashboard', signInWall: false, shot: 'a.webp' });
let root;
beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'gallery-run-'));
  root = join(dir, 'gallery');
  it_.key = join(dir, 'key.json');
  it_.log = [];
  it_.shows = { commit: COMMIT, branch: null, edited: false, database: 'staging', why: [] };
  it_.sweep = async (argv, { sessions }) => {
    for (const s of Object.values(sessions)) await s();
    mkdirSync(outOf(argv), { recursive: true });
    writeFileSync(join(outOf(argv), 'a.webp'), 'picture');
    writeFileSync(join(outOf(argv), 'results.json'), JSON.stringify({ base: 'http://localhost:3000', at: '2026-12-22T15:00:00Z', ...it_.shows, results: Object.keys(sessions).map(shot), skipped: [] }));
  };
  return () => rmSync(dir, { recursive: true, force: true });
});

describe('a signed-in run', () => {
  it('signs both demo people out and deletes the key it fetched', async () => {
    const { manifest } = await shoot([], get, root);
    expect(manifest.pictures.map((p) => p.who).sort()).toEqual(['coach', 'player']);
    expect(it_.log).toEqual(['in coach', 'in player', 'out coach', 'out player']);
    expect(existsSync(it_.key)).toBe(false);
    expect(readdirSync(root)).toEqual(['2026-12-22-aaaaaaaaa']);
  });
  it('does the same when the run fails, and keeps no picture', async () => {
    const works = it_.sweep;
    it_.sweep = async (...a) => { await works(...a); throw new Error('STAGING GUARD: production contacted'); };
    await expect(shoot([], get, root)).rejects.toThrow(/production contacted/);
    expect(it_.log).toEqual(['in coach', 'in player', 'out coach', 'out player']);
    expect(existsSync(it_.key)).toBe(false);
    expect(readdirSync(root)).toEqual([]);
  });
  it('leaves a key that was there before', async () => {
    writeFileSync(it_.key, 'mine');
    await shoot([], get, root);
    expect(existsSync(it_.key)).toBe(true);
  });
  it('does not sign anybody in with --signed-out, or on a server that is not on staging', async () => {
    it_.shows = { ...it_.shows, database: 'local' };
    await expect(shoot([], get, root)).rejects.toThrow(/are on staging/);
    await expect(shoot(['--signed-out'], get, root)).rejects.toThrow(/nothing to keep/);
    expect(it_.log).toEqual([]);
  });
});
