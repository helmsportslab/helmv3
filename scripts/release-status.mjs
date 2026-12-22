#!/usr/bin/env node
/**
 * release-status.mjs — is production actually serving what we merged?
 *
 * WHY THIS EXISTS
 * ---------------
 * On 2026-09-01, seven fixes sat merged on `main` and none were in production.
 * Nobody ignored it; nothing said it. Between deploys nothing answered the
 * question that actually matters:
 *
 *     is the thing users are running the thing we merged?
 *
 * "Merged" and "released" had quietly become the same word.
 *
 * HOW IT DETERMINES THE DEPLOYED COMMIT
 * -------------------------------------
 * Not from metadata. A deploy that sets NEXT_PUBLIC_SENTRY_RELEASE to the
 * commit (`vercel deploy --prod --build-env NEXT_PUBLIC_SENTRY_RELEASE=<sha> --env NEXT_PUBLIC_SENTRY_RELEASE=<sha>`)
 * gets that value inlined by Next into the JS chunks, so the commit is IN THE
 * BYTES THE BROWSER RUNS. We fetch the live page, pull its chunk URLs, and walk main's history
 * backwards looking for the first SHA that appears in one.
 *
 * The walk covers all of main by default. Until 2026-10-23 it stopped at the
 * newest 60 commits, so once production fell 61 commits behind (d0f467a73
 * against a main 67 ahead) this script and the session-start probe both said
 * UNKNOWN exactly when the gap mattered most. The chunk text is scanned once
 * for 40-hex runs, so a deep walk is a set lookup per commit, not a scan.
 * `--depth N` still limits the walk to the newest N commits.
 *
 * That is deliberately stronger than reading a deployment record: a READY
 * deployment whose alias never moved serves nobody, and metadata cannot tell
 * you that. The bytes can.
 *
 * It never deploys; it reports. Use it after a deploy to confirm the served
 * SHA (AGENTS.md "Invariants").
 *
 * Exit: 0 for any determined status (in sync or behind), 2 undetermined.
 * With --strict, drift beyond --allow commits exits 1, which makes it a
 * post-deploy check: `npm run release:status -- --strict`. `--check` is an
 * alias for `--strict`, so the flag every other `*:check` script in this repo
 * uses does what a reader expects here instead of being silently ignored.
 * UNKNOWN is never reported as fine — that is the failure mode this replaces.
 *
 * FLAGS FOR THE SESSION-START HOOK (2026-09-01). .claude/hooks/session-context.sh
 * calls this at session start so a session is told what production actually
 * serves rather than what a machine-local marker last said. A hook has a
 * hard timeout and must not hang, so:
 *   --json            one JSON object on stdout ({deployed, mainSha, behind}
 *                     on success; {error} on failure) and nothing else
 *   --no-fetch        use origin/main as already fetched; never touch the network
 *                     for git (the page and chunk fetches still happen)
 *   --timeout-ms N    abort every fetch after N ms and exit 2 — bounded, so a
 *                     slow network degrades to "unknown", never to a stuck hook
 */
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const num = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i === -1 ? dflt : Number(argv[i + 1] ?? dflt);
};
const allow = num('--allow', 0);
const strict = argv.includes('--strict') || argv.includes('--check');
const depth = num('--depth', 0);
const timeoutMs = num('--timeout-ms', 0);
const json = argv.includes('--json');
const noFetch = argv.includes('--no-fetch');
const site = process.env.HELM_PROD_URL || 'https://helmsportslabs.com';

const sh = (c, a) => { try { return execFileSync(c, a, { encoding: 'utf-8', maxBuffer: 64e6 }).trim(); } catch { return null; } };
const die = (code, msg) => {
  if (json) console.log(JSON.stringify({ error: msg.split('\n')[0] }));
  else console.error(msg);
  process.exit(code);
};
// The watchdog is what makes --timeout-ms a real bound rather than a hint: a
// fetch that never resolves would otherwise hold the process (and the hook)
// open past its own timeout, and the hook's context would arrive empty.
const fetchOpts = () => (timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {});
if (timeoutMs > 0) {
  const t = setTimeout(() => die(2, `release-status: timed out after ${timeoutMs} ms — UNKNOWN, not in sync.`), timeoutMs + 250);
  t.unref();
}

if (!noFetch) sh('git', ['fetch', '--quiet', 'origin', 'main']);
const mainSha = sh('git', ['rev-parse', 'origin/main']);
if (!mainSha) die(2, 'release-status: could not resolve origin/main.');

let html;
try {
  const res = await fetch(site, { redirect: 'follow', ...fetchOpts() });
  if (!res.ok) die(2, `release-status: ${site} returned ${res.status}. Cannot read the served bundle.`);
  html = await res.text();
} catch (err) {
  die(2, `release-status: could not reach ${site} (${err.message}).`);
}

// Turbopack builds (#2193) serve chunks under /_next/static/immutable/chunks/.
const chunks = [...new Set([...html.matchAll(/\/_next\/static\/(?:immutable\/)?chunks\/[^"']+?\.js/g)].map((m) => m[0]))];
if (chunks.length === 0) die(2, 'release-status: no JS chunks found in the served page.');

const candidates = (sh('git', ['rev-list', ...(depth > 0 ? [`--max-count=${depth}`] : []), 'origin/main']) ?? '').split('\n').filter(Boolean);
if (candidates.length === 0) die(2, 'release-status: could not list main history.');

// Fetch a bounded sample of chunks once, then test every candidate against
// that text. Measured 2026-08-16: the stamp appears in only 2 of 32 chunks,
// so sampling one is not enough.
const bodies = [];
for (const c of chunks.slice(0, 12)) {
  try {
    const r = await fetch(site + c, fetchOpts());
    if (r.ok) bodies.push(await r.text());
  } catch { /* a missing chunk is not fatal; others may carry the stamp */ }
}
if (bodies.length === 0) die(2, 'release-status: could not fetch any chunk body.');
// Every full-length hex run in the chunks, gathered once. The lookarounds
// keep a 40-character slice of a longer hex string from passing for a SHA.
const stamped = new Set(bodies.join('\n').match(/(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])/g) ?? []);

const deployed = candidates.find((sha) => stamped.has(sha));

if (!deployed) {
  die(2, [
    `release-status: no commit ${depth > 0 ? `from the last ${depth} ` : ''}on main appears in the served bundle.`,
    `  Either production ${depth > 0 ? 'is older than that window' : 'serves a commit that is not on main'}, or it was deployed`,
    '  without the commit stamp (NEXT_PUBLIC_SENTRY_RELEASE=<sha> as a --build-env).',
    '  This is UNKNOWN, not "in sync" — do not read it as healthy.',
  ].join('\n'));
}

const behind = Number(sh('git', ['rev-list', '--count', `${deployed}..${mainSha}`]) ?? '0');
const short = (s) => s.slice(0, 9);

if (json) {
  console.log(JSON.stringify({ deployed, mainSha, behind, verified_at: new Date().toISOString(), site }));
  process.exit(strict && behind > allow ? 1 : 0);
}

console.log(`production : ${short(deployed)}  (verified in the served bundle)`);
console.log(`origin/main: ${short(mainSha)}`);

if (behind === 0) {
  console.log('\n✅ production is serving origin/main.');
  process.exit(0);
}

console.log(`\n⚠️  ${behind} commit(s) merged to main and NOT in production:\n`);
for (const line of (sh('git', ['log', '--oneline', `${deployed}..${mainSha}`]) ?? '').split('\n').filter(Boolean)) {
  console.log(`   ${line}`);
}
console.log('\nThese are fixes users do not have yet.');
console.log('Merging does not deploy (vercel.json disables Git deployments). Deploy from the linked checkout with the stamped command in docs/setup/DEPLOY.md (AGENTS.md "Invariants"); this script never deploys.');
process.exit(strict && behind > allow ? 1 : 0);
