#!/usr/bin/env node
// A production build of the web app against STAGING, served on 127.0.0.1, for `helm-ios signed-in`.
//
//   node tools/ios/lib/staging-server.mjs <repo> [port] [--rebuild]
//
// Why not `next dev`: webpack's dev server reached 5 GB compiling one Clubhouse screen and 8.8 GB over six, which on
// a 16 GB Mac next to the simulator is memory pressure, a paused server (helm-memguard) and offline pages in the
// screenshots. A production server holds one compiled copy of the app (about 1 GB) and loads pages the way users get
// them. The build is the heavy part, so it runs alone: through scripts/serialize.mjs (which waits for the machine's
// gate slots and memory pressure) with the same Turbopack build and type-check heap as `npm run build`, and
// helm-ios signed-in shuts the simulator down first. A build in .next made by this script is reused until --rebuild.
//
// Environment: the Clubhouse audit's (scripts/clubhouse/audit/signed-in.mjs stagingEnv): every key from the .env
// files blanked, staging's URL and publishable key only. NEXT_PUBLIC_* values are baked into the build, so a build
// made here only ever talks to staging; the marker file says so, and a build without it is never served.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, portArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!root) {
  console.error('usage: staging-server.mjs <repo> [port] [--rebuild]');
  process.exit(64);
}
const port = portArg || '3200';
const load = (rel) => import(pathToFileURL(join(root, rel)).href);
const { stagingKeys, STAGING_URL } = await load('scripts/clubhouse/audit/session.mjs');
const { stagingEnv } = await load('scripts/clubhouse/audit/signed-in.mjs');
const env = {
  ...stagingEnv(await stagingKeys()),
  NEXT_TELEMETRY_DISABLED: '1',
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=8192`.trim(),
};
const next = join(root, 'node_modules/.bin/next');
const marker = join(root, '.next/helm-staging-build.json');
const head = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
const buildId = () => (existsSync(join(root, '.next/BUILD_ID')) ? readFileSync(join(root, '.next/BUILD_ID'), 'utf8').trim() : '');
const ours = existsSync(marker) ? JSON.parse(readFileSync(marker, 'utf8')) : null;
const reusable = ours && ours.ref === STAGING_URL && ours.buildId && ours.buildId === buildId();

if (process.argv.includes('--rebuild') || !reusable) {
  console.log(`next build against staging (${head.slice(0, 12)}): several minutes, waiting for a free gate slot first`);
  const built = spawnSync(
    process.execPath,
    [join(root, 'scripts/serialize.mjs'), '--weight', '2', '--', next, 'build', '--turbopack'],
    { cwd: root, env, stdio: 'inherit' },
  );
  // `next build` may write its own entries into tsconfig.json; `npm run postbuild` takes them out again.
  spawnSync(process.execPath, [join(root, 'scripts/strip-next-tsconfig-injection.mjs')], { cwd: root, stdio: 'inherit' });
  if (built.status !== 0) process.exit(built.status ?? 1);
  writeFileSync(marker, `${JSON.stringify({ ref: STAGING_URL, buildId: buildId(), commit: head, at: new Date().toISOString() })}\n`);
} else {
  console.log(`reusing the staging build in .next (commit ${String(ours.commit).slice(0, 12)}); --rebuild for a new one`);
}

// Under memory pressure helm-memguard stops the largest restartable process, and next start, at a few hundred MB, is
// often it (12 Dec 2026: a coach pass lost its server half way). It is restartable, so restart it, but only once the
// pressure flag is gone, so the restart never fights memguard. The line says "restarting next dev", which
// common.sh server_generation counts, so a screenshot the restart crossed is taken again.
const gate = join(process.env.HELM_GATES_DIR || join(homedir(), '.helm-gates'), 'PAUSE');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server;
let stopping = false;
let restarts = 0;
const start = () => {
  console.log(`next start on http://127.0.0.1:${port} (staging)`);
  server = spawn(next, ['start', '--hostname', '127.0.0.1', '--port', port], { cwd: root, env, stdio: 'inherit' });
  server.on('exit', async (code, signal) => {
    if (stopping) return process.exit(code ?? 0);
    if (restarts >= 5) {
      console.error(`next start stopped (${signal ?? code}) a sixth time; giving up`);
      return process.exit(code ?? 1);
    }
    restarts += 1;
    console.log(`[staging] restarting next dev: next start stopped from outside (${signal ?? `exit ${code}`}); waiting for normal memory pressure first`);
    for (let waited = 0; existsSync(gate) && waited < 600_000; waited += 5000) await sleep(5000);
    if (!stopping) start();
  });
};
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    stopping = true;
    server?.kill('SIGTERM');
    process.exit(0);
  });
}
start();
