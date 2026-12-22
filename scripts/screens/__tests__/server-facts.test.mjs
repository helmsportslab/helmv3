// What a running server says about itself: the version and the database behind every picture label. Nothing is taken from
// the command line, and what cannot be read is unknown, never a guess.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROD_REF, STAGING_REF } from '../../clubhouse/audit/staging-guard.mjs';
import { databaseIn, readServer } from '../server-facts.mjs';
import { checkGuard, provenance, sameServer } from '../sweep.mjs';

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const TREE = 'd'.repeat(40);
const url = (ref) => `https://${ref}.supabase.co`;
const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });
const folder = (files = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'server-'));
  dirs.push(dir);
  mkdirSync(join(dir, '.next/dev'), { recursive: true });
  for (const [f, v] of Object.entries(files)) writeFileSync(join(dir, f), JSON.stringify(v));
  return dir;
};

/** A stand-in for this Mac: who holds the port, and what git says. */
const mac = ({ dir, pids = ['77'], status = '', onMain = true, log = '', kind = 'commit' }) => (cmd, args) => {
  const a = args.join(' ');
  if (cmd === 'lsof') return a.includes('-t') ? pids.join('\n') : `p77\nfcwd\nn${dir}`;
  if (a.startsWith('log origin/main')) return log;
  if (a.startsWith('log ')) return '';
  if (a === 'rev-parse HEAD') return HEAD;
  if (a.endsWith('status --porcelain')) return status;
  if (a.startsWith('merge-base')) return onMain ? '' : null;
  if (a === 'branch --show-current') return 'agent/x';
  if (a.startsWith('for-each-ref')) return 'refs/remotes/origin/agent/y';
  if (a.startsWith('cat-file')) return kind;
  return null;
};
/** Its sign-in page and one script, with a security header's worth of production named in the page itself. */
const site = (script) => async (u) => (u.endsWith('/golf/login') ? `<meta content="${url(PROD_REF)}"><script src="/_next/static/chunks/a.js"></script>` : u.endsWith('/a.js') ? script : null);
const staging = site(`x="${url(STAGING_REF)}"`);
const DEV = { '.next/dev/lock': { pid: 77, port: 3000 } };

describe('databaseIn', () => {
  it('reads the one database the scripts name', () => {
    expect(databaseIn(url(STAGING_REF)).database).toBe('staging');
    expect(databaseIn('"http://127.0.0.1:54321"').database).toBe('local');
    expect(databaseIn(`${url(STAGING_REF)} ${url(PROD_REF)}`).database).toBe('production');
  });
  it('is unknown when they name none, two, or a project nobody knows', () => {
    expect(databaseIn('').why).toMatch(/no database/);
    expect(databaseIn(`${url(STAGING_REF)} http://127.0.0.1:54321`).why).toMatch(/more than one/);
    expect(databaseIn(url('z'.repeat(20))).why).toMatch(/unknown Supabase project/);
  });
});

describe('readServer', () => {
  it('reads a dev server\'s checkout, and its unsaved changes', async () => {
    const dir = folder(DEV);
    expect(await readServer('http://localhost:3000', { sh: mac({ dir }), get: staging })).toEqual({ commit: HEAD, branch: null, edited: false, database: 'staging', why: [] });
    const edited = await readServer('http://localhost:3000', { sh: mac({ dir, status: ' M src/a.tsx', onMain: false }), get: staging });
    expect(edited).toMatchObject({ commit: HEAD, branch: 'agent/x', edited: true });
    // Git did not answer: count it as edited, so it can never be called live.
    expect((await readServer('http://localhost:3000', { sh: mac({ dir, status: null }), get: staging })).edited).toBe(true);
  });
  it('finds the commit a live-compare build was made from by its files', async () => {
    const dir = folder({ '.helm-live-compare.json': { tree: TREE } });
    const log = `${HEAD} ${'e'.repeat(40)}\n${OLD} ${TREE}`;
    expect(await readServer('http://localhost:4000', { sh: mac({ dir, log }), get: staging })).toMatchObject({ commit: OLD, branch: null, edited: false });
    expect((await readServer('http://localhost:4000', { sh: mac({ dir }), get: staging })).commit).toBe(null);
  });
  it('does not guess: another build, a stale lock, two programs or none are unknown', async () => {
    const stamped = site(`${url(STAGING_REF)} "${HEAD}"`);
    for (const m of [
      { dir: folder() },
      { dir: folder({ '.next/dev/lock': { pid: 5, port: 3000 } }) },
      { dir: folder({ '.next/dev/lock': { pid: 77, port: 3001 } }) },
      { dir: folder(DEV), pids: ['77', '78'] },
      { dir: folder(DEV), pids: [] },
    ]) {
      const said = await readServer('http://localhost:3000', { sh: mac(m), get: stamped });
      expect(said.commit).toBe(null);
      expect(said.why).toEqual(['nothing on this Mac says which version that server runs']);
    }
  });
  it('reads a preview\'s commit from its scripts, only when there is exactly one', async () => {
    const at = (script, over) => readServer('https://x.vercel.app', { sh: mac(over ?? {}), get: site(`${url(STAGING_REF)} ${script}`) });
    expect((await at(`"${HEAD}"`)).commit).toBe(HEAD);
    expect((await at(`"${HEAD}"`, { onMain: false })).branch).toBe('agent/y');
    expect((await at(`"${HEAD}" "${OLD}"`)).commit).toBe(null);
    expect((await at(`"${HEAD}"`, { kind: null })).why).toEqual(['its scripts carry no commit']);
    expect(await readServer('https://x.vercel.app', { sh: mac({}), get: async () => null })).toMatchObject({ commit: null, database: null });
  });
});

describe('the sweep\'s label', () => {
  const git = (args) => (args.includes('status') ? ' M a' : args[0] === 'branch' ? 'agent/x' : args.at(-1).endsWith('^{tree}') ? `files of ${args.at(-1)}` : args.includes('HEAD') ? HEAD : OLD);
  const read = async () => ({ commit: HEAD, branch: null, edited: false, database: 'staging', why: [] });
  it('is this checkout with made-up data for its own server', async () => {
    expect(await provenance({ startDev: true }, { git, read })).toEqual({ commit: HEAD, branch: 'agent/x', edited: true, database: 'made-up data', why: [] });
  });
  it('is what the server says; a typed commit can only stop the run', async () => {
    expect((await provenance({ base: 'http://localhost:3000' }, { git, read })).commit).toBe(HEAD);
    await expect(provenance({ base: 'http://localhost:3000', commit: 'bbb' }, { git, read })).rejects.toThrow(/shows aaaaaaaaa, not bbbbbbbbb/);
    await expect(provenance({ base: 'http://localhost:3000', commit: 'bbb' }, { git, read: async () => ({ commit: null }) })).rejects.toThrow(/an unknown version/);
  });
  it('uses the commit asked for when the server\'s commit has the same files', async () => {
    const same = (args) => (args.at(-1).endsWith('^{tree}') ? TREE : OLD);
    expect((await provenance({ base: 'http://localhost:3000', commit: 'bbb' }, { git: same, read })).commit).toBe(OLD);
  });
  it('is one version from the first picture to the last', () => {
    const a = { commit: HEAD, branch: null, edited: false, database: 'staging' };
    expect(sameServer(a, { ...a, edited: true }).edited).toBe(true);
    expect(sameServer({ ...a, edited: true }, a).edited).toBe(true);
    expect(() => sameServer(a, { ...a, commit: OLD })).toThrow(/more than one version/);
    expect(() => sameServer(a, { ...a, database: 'local' })).toThrow(/more than one version/);
  });
  it('ends the run when a page called production, another project, or a database the label does not name', () => {
    const guard = (connections, clean = () => {}) => ({ connections: new Set(connections), assertClean: clean });
    expect(() => checkGuard(guard([STAGING_REF]), 'staging')).not.toThrow();
    expect(() => checkGuard(guard([]), 'local')).not.toThrow();
    expect(() => checkGuard(guard([STAGING_REF]), 'made-up data')).toThrow(/called staging/);
    expect(() => checkGuard(guard([], () => { throw new Error('production contacted'); }), 'staging')).toThrow(/production contacted/);
  });
});
