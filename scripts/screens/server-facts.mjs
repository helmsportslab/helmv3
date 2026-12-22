// Which version a running server shows and which database it uses, read from the server and never from what somebody
// typed. The picture labels in scripts/screens/gallery.mjs rest on this.
//
//   the version   on this Mac: the program that holds the port, and the folder it runs in. `next dev` shows that
//                 checkout as it stands, unsaved changes included. A build made by scripts/clubhouse/audit/live-compare.mjs
//                 carries the git tree it was made from. Any other build on this Mac could be of anything, so it stays
//                 unknown. A server elsewhere (a preview): the one commit stamped in its scripts, as
//                 scripts/release-status.mjs reads it for production.
//   the database  the Supabase address written into the scripts of its sign-in page.
//
// What cannot be read comes back as null, with why. It is never guessed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROD_REF, STAGING_REF } from '../clubhouse/audit/staging-guard.mjs';
import { ROOT } from './list.mjs';

const run = (cmd, args, cwd = ROOT) => {
  try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
};
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const isLocal = (host) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host);
const BUILD_STAMP = '.helm-live-compare.json';

/** The scripts of the sign-in page: the one page every server answers without a session, and it talks to the database. */
async function scriptsOf(base, get) {
  const html = await get(`${base}/golf/login`);
  const paths = [...new Set([...(html ?? '').matchAll(/\/_next\/static\/[^"'\\\s]+?\.js/g)].map((m) => m[0]))];
  const bodies = [];
  for (const p of paths) bodies.push((await get(base + p)) ?? '');
  return bodies.join('\n');
}

/** Which database a page's scripts name. The page's security header is not read: it names production on every server. */
export function databaseIn(scripts) {
  const refs = new Set([...scripts.matchAll(/https:\/\/([a-z]{20})\.supabase\.(?:co|in)\b/g)].map((m) => m[1]));
  const local = /https?:\/\/(?:127\.0\.0\.1|localhost):54321\b/.test(scripts);
  if (refs.has(PROD_REF)) return { database: 'production' };
  if (refs.size + Number(local) !== 1) return { database: null, why: refs.size || local ? 'its scripts name more than one database' : 'its scripts name no database' };
  if (local) return { database: 'local' };
  return refs.has(STAGING_REF) ? { database: 'staging' } : { database: null, why: `its scripts name an unknown Supabase project (${[...refs][0]})` };
}

/** The one commit of this repo stamped in a page's scripts, or null. */
function stampedIn(scripts, sh) {
  const shas = [...new Set(scripts.match(/(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])/g) ?? [])].filter((s) => sh('git', ['cat-file', '-t', s]) === 'commit');
  return shas.length === 1 ? shas[0] : null;
}

/** The commit whose files are `tree`: on main first, then on any branch. */
function commitOfTree(tree, sh) {
  for (const where of ['origin/main', '--all']) {
    const hit = (sh('git', ['log', where, '--format=%H %T']) ?? '').split('\n').find((l) => l.endsWith(` ${tree}`));
    if (hit) return hit.split(' ')[0];
  }
  return null;
}

/** The folder of the program that answers on `port`; null when there is none, or more than one. */
function serverFolder(port, sh) {
  const pids = [...new Set((sh('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']) ?? '').split('\n').filter(Boolean))];
  if (pids.length !== 1) return null;
  const dir = (sh('lsof', ['-a', '-p', pids[0], '-d', 'cwd', '-Fn']) ?? '').split('\n').find((l) => l.startsWith('n'))?.slice(1);
  return dir ? { pid: Number(pids[0]), dir } : null;
}

/** null for main, else the branch; a commit that is on main is main's, whatever branch the checkout is on. */
function branchOf(commit, dir, sh) {
  if (sh('git', ['merge-base', '--is-ancestor', commit, 'origin/main']) !== null) return null;
  const here = dir && sh('git', ['branch', '--show-current'], dir);
  if (here) return here;
  const holding = (sh('git', ['for-each-ref', '--contains', commit, '--format=%(refname)', 'refs/heads', 'refs/remotes/origin']) ?? '').split('\n').map((r) => r.replace(/^refs\/(heads|remotes\/origin)\//, ''));
  return holding.find((b) => b && b !== 'HEAD') ?? 'not on a branch';
}

/** @returns {Promise<{ commit: string|null, branch: string|null, edited: boolean, database: string|null, why: string[] }>} */
export async function readServer(base, { sh = run, get = fetchText } = {}) {
  const u = new URL(base);
  const why = [];
  const scripts = await scriptsOf(u.origin, get);
  const db = databaseIn(scripts);
  if (db.why) why.push(db.why);

  let commit = null;
  let edited = false;
  let dir = null;
  if (isLocal(u.hostname)) {
    const at = serverFolder(u.port || '80', sh);
    if (at) {
      const built = readJson(join(at.dir, BUILD_STAMP));
      const dev = readJson(join(at.dir, '.next/dev/lock'));
      if (built?.tree) commit = commitOfTree(built.tree, sh);
      else if (dev?.pid === at.pid && String(dev.port) === u.port) {
        dir = at.dir;
        commit = sh('git', ['rev-parse', 'HEAD'], dir);
        // Read without git's optional lock, so looking does not make the checkout look used to the clean-up sweep.
        edited = sh('git', ['--no-optional-locks', 'status', '--porcelain'], dir) !== '';
      }
    }
  } else commit = stampedIn(scripts, sh);
  if (!commit) why.push(isLocal(u.hostname) ? 'nothing on this Mac says which version that server runs' : 'its scripts carry no commit');
  return { commit, branch: commit ? branchOf(commit, dir, sh) : null, edited, database: db.database, why };
}

async function fetchText(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(120_000) }); return r.ok ? await r.text() : null; } catch { return null; }
}
