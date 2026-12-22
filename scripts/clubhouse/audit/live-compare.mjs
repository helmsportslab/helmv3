#!/usr/bin/env node
// The screen production shows, next to the same screen from this checkout: two real builds, one staging account.
// A picture that says "this is how it looks" comes from here, never from `next dev` (.claude/rules/browsers.md).
//
//   npm run clubhouse:live -- "/golf/dashboard/coachhelm?view=ask" --role player
//   npm run clubhouse:live -- /golf/dashboard /golf/dashboard/stats --size desk --dark
//
//   --role coach|player  (coach)     --email <demo login>  another demo player
//   --size phone|desk    (phone)     --dark
//   --out <dir>          (~/helm-audit-runs/<day>-live-compare)
//   --keep               leave both servers up and print their addresses (Ctrl-C stops them)
//
// Three things have made a picture differ from production, and this shows or removes each one:
//   the server   `next dev` loads stylesheets in another order: every toggle was a box there until 22 Dec 2026
//   the version  a branch redraws a screen and nobody put the live one beside it: a player's Ask, the same day; or the
//                branch is behind and lacks something that is already live, which is said first
//   a flag       on here and off there (10 Dec 2026): flags and packages that differ are listed by name
//
// "Live" is the commit found in the bytes production serves (release-status.mjs). If that cannot be read this stops; it
// never guesses from main. Production is asked nothing else. Both builds read staging and get no email, push or AI key.
// Not compared: settings that exist only in Vercel (`npm run vc -- env ls production` lists their names).
//
// Builds are kept in ~/.helm/live-compare (about 1 GB each): one for the live commit, one per checkout. A build takes
// about 2 minutes and is reused until production or the checkout changes.
/* global document, getComputedStyle, location, MutationObserver -- page.evaluate callbacks run in the page */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readFlagsFile } from '../../flags/lib.mjs';
import { signedInContext, stagingKeys } from './session.mjs';
import { stagingEnv } from './signed-in.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const STORE = join(homedir(), '.helm', 'live-compare');
const STAMP = '.helm-live-compare.json';
// The type check inside the build needs more than the 8 GB `npm run build` gives it: the same as vercel.json and ci.yml.
const BUILD_HEAP = '--max-old-space-size=12288';

export function options(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      role: { type: 'string', default: 'coach' },
      size: { type: 'string', default: 'phone' },
      email: { type: 'string' },
      out: { type: 'string' },
      dark: { type: 'boolean', default: false },
      keep: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return { help: true };
  if (!['coach', 'player'].includes(values.role)) throw new Error('--role is coach or player');
  if (!['phone', 'desk'].includes(values.size)) throw new Error('--size is phone or desk');
  if (!positionals.length || positionals.some((p) => !/^\/golf\/dashboard(?:$|[/?])/.test(p))) {
    throw new Error('give one or more screens as paths that start with /golf/dashboard');
  }
  return { ...values, paths: positionals };
}

const changedNames = (a, b, say) =>
  [...new Set([...a.keys(), ...b.keys()])]
    .sort()
    .filter((k) => say(a, k) !== say(b, k))
    .map((k) => `${k}: ${say(a, k)} live, ${say(b, k)} here`);

/** Flags a real build answers differently. A flag that one side no longer has is said, not read as off. */
export function flagDifferences(live, here) {
  const read = (flags) => new Map(flags.map((f) => [f.feature_id, f.status !== 'archived' && (f.environment?.production ?? f.default) === true]));
  return changedNames(read(live), read(here), (m, k) => (m.has(k) ? (m.get(k) ? 'on' : 'off') : 'not there'));
}

/** Installed packages whose version differs, from the two lockfiles. */
export function packageDifferences(live, here) {
  const read = (lock) => new Map(Object.entries(lock.packages ?? {}).filter(([k, v]) => k && v.version).map(([k, v]) => [k.replace(/^node_modules\//, ''), v.version]));
  return changedNames(read(live), read(here), (m, k) => m.get(k) ?? 'none');
}

/**
 * What differs between two reads of one screen, as `text -> how many elements`. A read is `rows` of
 * [place in the page, class, index into `styles`] and `styles`, each a list of [property, value].
 */
export function screenDifferences(live, here) {
  const out = new Map();
  const add = (k) => out.set(k, (out.get(k) ?? 0) + 1);
  const name = (cls) => cls.split(/\s+/).slice(0, 3).join('.') || '(no class)';
  const other = new Map(here.rows.map(([at, cls, s]) => [`${at}|${cls}`, s]));
  const pairs = new Map();
  for (const [at, cls, s] of live.rows) {
    const t = other.get(`${at}|${cls}`);
    if (t === undefined) {
      add(`${name(cls)}: only live`);
      continue;
    }
    other.delete(`${at}|${cls}`);
    const pair = `${s}/${t}`;
    if (!pairs.has(pair)) {
      const mine = new Map(here.styles[t]);
      pairs.set(pair, live.styles[s].filter(([k, v]) => mine.get(k) !== v).map(([k, v]) => `${k} ${v} live, ${mine.get(k)} here`));
    }
    for (const d of pairs.get(pair)) add(`${name(cls)}: ${d}`);
  }
  for (const key of other.keys()) add(`${name(key.slice(key.indexOf('|') + 1))}: only here`);
  return out;
}

const git = (args, opts = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, ...opts }).trim();

/** The git tree of a checkout as it stands: committed, edited and new files, without touching its index. */
export function treeOfCheckout(root = ROOT) {
  const dir = mkdtempSync(join(tmpdir(), 'live-compare-'));
  const opts = { cwd: root, env: { ...process.env, GIT_INDEX_FILE: join(dir, 'index') } };
  try {
    git(['read-tree', 'HEAD'], opts);
    git(['add', '-A'], opts);
    return git(['write-tree'], opts);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The commit production serves, read from its own bundle. Throws when it cannot be read. */
export function liveCommit() {
  let said;
  try {
    said = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/release-status.mjs'), '--json'], { cwd: ROOT, encoding: 'utf8' }));
  } catch (e) {
    said = { error: String(e.stdout || e.message).trim().slice(0, 200) };
  }
  if (!said.deployed) throw new Error(`cannot tell which commit is live (${said.error ?? 'no answer'}), so there is nothing to compare with`);
  return said.deployed;
}

/** Give a folder the packages its lockfile names (a clone from the shared store when it has them). */
const packagesFor = (dir, ...flags) =>
  execFileSync(process.execPath, [join(ROOT, 'scripts/ensure-worktree-deps.mjs'), dir, '--quiet', ...flags], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });

/** The git tree a finished build was made from; null when there is none, or its stamp does not read. */
function builtTree(stamp) {
  try {
    return JSON.parse(readFileSync(stamp, 'utf8')).tree;
  } catch {
    return null;
  }
}

/** A real build of one git tree in its own folder, made once. Everything but node_modules is replaced. */
export async function buildOf({ tree, slot, env, label }) {
  const dir = join(STORE, slot);
  const stamp = join(dir, STAMP);
  if (builtTree(stamp) === tree) return dir;
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f !== 'node_modules') rmSync(join(dir, f), { recursive: true, force: true });
  execFileSync('/bin/sh', ['-c', 'git archive "$1" | tar -x -C "$2"', 'sh', tree, dir], { cwd: ROOT });
  packagesFor(ROOT); // puts this checkout's own packages in the store, so the next line can clone them
  packagesFor(dir, '--refresh');
  console.log(`Building ${label}, about 2 minutes ...`);
  const log = join(dir, 'build.log');
  const fd = openSync(log, 'w');
  const code = await new Promise((done) => spawn('npm', ['run', 'build'], { cwd: dir, env, stdio: ['ignore', fd, fd] }).on('exit', done));
  if (code !== 0) throw new Error(`the build of ${label} failed (exit ${code}): ${log}`);
  writeFileSync(stamp, JSON.stringify({ tree, at: new Date().toISOString() }));
  return dir;
}

const freePort = () =>
  new Promise((done, fail) => {
    const s = createServer().on('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });

/** What both builds and their servers run with. With no VERCEL_ENV a real build answers flags as production does (src/lib/flags/environment.ts). */
export const buildEnv = async () => ({ ...stagingEnv(await stagingKeys()), VERCEL_ENV: '', NODE_OPTIONS: BUILD_HEAP });

/** A real build of what production serves. Builds of commits that were live before it are deleted. */
export async function buildLive(commit, env) {
  const dir = await buildOf({ tree: git(['rev-parse', `${commit}^{tree}`]), slot: `live-${commit.slice(0, 9)}`, env, label: `the live commit ${commit.slice(0, 9)}` });
  for (const old of readdirSync(STORE)) if (/^live-[0-9a-f]{9}$/.test(old) && old !== basename(dir)) rmSync(join(STORE, old), { recursive: true, force: true });
  return dir;
}

/** `next start` for one build, on a port nothing else holds, so a picture can never come from another server. */
export async function serve(dir, env, running) {
  const port = await freePort();
  const fd = openSync(join(dir, 'server.log'), 'w');
  const child = spawn(join(dir, 'node_modules/.bin/next'), ['start', '-p', String(port)], { cwd: dir, env, stdio: ['ignore', fd, fd] });
  running.push(child);
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    if (await fetch(`${base}/manifest.json`).then((r) => r.ok, () => false)) return base;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`the server did not start: ${join(dir, 'server.log')}`);
}

/** Resolves when the page has stopped changing for 1.2 s, or after 10 s: the menu and the bell read after the page. */
const settled = () =>
  new Promise((done) => {
    let timer;
    const stop = () => {
      watch.disconnect();
      done();
    };
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(stop, 1200);
    };
    const watch = new MutationObserver(wait);
    watch.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    setTimeout(stop, 10_000);
    wait();
  });

/** Every element's painted style. Sizes and places are left out: they follow from the words, and the picture shows them. */
const readScreen = () => {
  const still = document.createElement('style');
  still.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.head.append(still);
  const follows = /^(width|height|inline-size|block-size|top|right|bottom|left|inset|perspective-origin|transform-origin|grid-template-(columns|rows)|-webkit-|animation|transition|d$|c?[xy]$|r$)/;
  const leave = (e) => /^(script|style|link|template)$/i.test(e.tagName);
  const rows = [];
  const styles = [];
  const known = new Map();
  const visit = (e, at) => {
    const c = getComputedStyle(e);
    const own = [];
    for (let i = 0; i < c.length; i++) {
      const k = c[i];
      // The light on the green bar follows the clock.
      if (!k.startsWith('--') && !follows.test(k)) own.push([k, c.getPropertyValue(k).replace(/radial-gradient\(60% 150% at.*$/, 'the light').slice(0, 90)]);
    }
    const text = JSON.stringify(own);
    if (!known.has(text)) known.set(text, styles.push(own) - 1);
    rows.push([at, (e.getAttribute('class') ?? '').trim(), known.get(text)]);
    let n = 0;
    for (const k of e.children) if (!leave(k)) visit(k, `${at}/${n++}`);
  };
  visit(document.querySelector('.ch-root') ?? document.body, '');
  still.remove();
  return { rows, styles, landed: location.pathname + location.search };
};

async function open(side, path, o, file) {
  const page = await side.context.newPage();
  try {
    await page.goto(side.base + path, { waitUntil: 'load', timeout: 60_000 });
    if (o.dark) {
      await page.evaluate(() => {
        const h = document.documentElement;
        h.classList.add('dark');
        h.dataset.fwTheme = 'dark';
        h.style.colorScheme = 'dark';
      });
    }
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.evaluate(settled);
    await page.screenshot({ path: file, animations: 'disabled' });
    const read = await page.evaluate(readScreen);
    if (read.landed.split('?')[0] !== path.split('?')[0]) throw new Error(`${side.name} went to ${read.landed} instead`);
    return read;
  } finally {
    await page.close();
  }
}

async function pairPicture(browser, { files, labels, title, phone, out }) {
  const width = phone ? 402 : 1200;
  const page = await browser.newPage({ viewport: { width: phone ? 2 * width + 60 : width + 40, height: 400 }, deviceScaleFactor: 2 });
  const side = (i) =>
    `<figure><figcaption>${labels[i]}</figcaption><img width="${width}" src="data:image/png;base64,${readFileSync(files[i]).toString('base64')}"></figure>`;
  await page.setContent(
    `<style>body{margin:0;padding:16px 20px;background:#fff;color:#222;font:600 14px -apple-system,sans-serif}main{display:grid;grid-template-columns:repeat(${phone ? 2 : 1},${width}px);gap:20px}figure{margin:0}figcaption{margin:0 0 6px}img{display:block;outline:1px solid #bbb}p{margin:0 0 12px;font-weight:400}</style><p>${title}</p><main>${side(0)}${side(1)}</main>`,
    { waitUntil: 'load' },
  );
  await page.screenshot({ path: out, fullPage: true });
  await page.close();
}

async function main() {
  const o = options(process.argv.slice(2));
  if (o.help) {
    const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l, i) => i > 0 && i < 27 && l.startsWith('//'));
    console.log(lines.map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return 0;
  }
  const commit = liveCommit();
  const head = git(['rev-parse', 'HEAD']);
  const tree = { live: git(['rev-parse', `${commit}^{tree}`]), here: treeOfCheckout() };
  if (tree.live === tree.here) {
    console.log(`This checkout is exactly what production serves (${commit.slice(0, 9)}). Nothing to compare.`);
    return 0;
  }
  const edited = tree.here !== git(['rev-parse', 'HEAD^{tree}']);
  const labels = [`Live now (${commit.slice(0, 9)})`, `This branch (${head.slice(0, 9)}${edited ? ' with uncommitted edits' : ''})`];
  const env = await buildEnv();
  const dirs = [
    await buildLive(commit, env),
    await buildOf({ tree: tree.here, slot: `here-${basename(ROOT)}`, env, label: 'this checkout' }),
  ];

  const [flags, packages] = [
    flagDifferences(...dirs.map((d) => join(d, 'config/feature-flags.yml')).map((f) => (existsSync(f) ? readFlagsFile(f) : []))),
    packageDifferences(...dirs.map((d) => JSON.parse(readFileSync(join(d, 'package-lock.json'), 'utf8')))),
  ];
  const [missing, ahead] = git(['rev-list', '--left-right', '--count', `${commit}...${head}`]).split(/\s+/).map(Number);
  const say = (what, list) => (list.length ? `${what}: ${list.length} differ\n${list.slice(0, 20).map((l) => `  ${l}`).join('\n')}` : `${what}: the same`);
  const report = [
    `${labels[0]} against ${labels[1]}`,
    `${ahead} commits here are not live${missing ? `. ${missing} live commits are MISSING here: merge main first, or those will look like changes` : ''}`,
    say('Flags', flags),
    say('Packages', packages),
    '',
  ];
  console.log(`\n${report.join('\n')}`);

  const running = [];
  const stop = () => running.splice(0).forEach((c) => c.kill('SIGTERM'));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      stop();
      process.exit(130);
    });
  }
  const out = o.out ?? join(homedir(), 'helm-audit-runs', `${new Date().toLocaleDateString('en-CA')}-live-compare`);
  mkdirSync(out, { recursive: true });
  let missed = 0;
  let browser;
  try {
    const { webkit, devices } = await import('playwright');
    const phone = o.size === 'phone';
    const contextOptions = { ...(phone ? devices['iPhone 17 Pro'] : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), colorScheme: o.dark ? 'dark' : 'light' };
    const bases = [await serve(dirs[0], env, running), await serve(dirs[1], env, running)];
    let sides;
    const signIn = async () => {
      await browser?.close().catch(() => {});
      browser = await webkit.launch();
      sides = [];
      // One sign-in at a time: two links minted together for one person cancel each other.
      for (const [i, name] of ['live', 'here'].entries()) {
        sides.push({ name, base: bases[i], ...(await signedInContext(browser, { role: o.role, email: o.email, base: bases[i], contextOptions })) });
      }
    };
    await signIn();
    for (const path of o.paths) {
      const id = [path.replace('/golf/dashboard', '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home', o.role, o.size, ...(o.dark ? ['dark'] : [])].join('-');
      const files = sides.map((s) => join(out, `${id}-${s.name}.png`));
      const load = () => Promise.all(sides.map((s, i) => open(s, path, o, files[i])));
      // macOS sometimes ends WebKit's network process on a long walk, and both sign-ins go with it: start again, once.
      const read = () => load().catch(() => signIn().then(load));
      let line;
      try {
        let [a, b] = await read();
        let diff = screenDifferences(a, b);
        if (diff.size) {
          // Real only if it is there on a second load too: a read that came late on one side is not a difference.
          [a, b] = await read();
          const again = screenDifferences(a, b);
          diff = new Map([...diff].filter(([k]) => again.has(k)));
        }
        const pair = join(out, `${id}.png`);
        await pairPicture(browser, { files, labels, phone, out: pair, title: `${path} as a ${o.role}, ${o.size}${o.dark ? ', dark' : ''}, demo team on staging` });
        const top = [...diff].slice(0, 6).map(([k, n]) => `    ${n}x ${k}`);
        line = diff.size ? `DIFFERS   ${path}: ${diff.size} kinds of difference\n${top.join('\n')}\n    ${pair}` : `the same  ${path}: ${a.rows.length} elements\n    ${pair}`;
      } catch (e) {
        missed++;
        line = `NOT COMPARED  ${path}: ${e.message.split('\n')[0]}`;
      }
      console.log(line);
      report.push(line);
    }
    writeFileSync(join(out, 'report.txt'), `${report.join('\n')}\n`);
    console.log(`\nPictures and report: ${out}`);
    if (o.keep) {
      console.log(`Live: ${bases[0]}   This branch: ${bases[1]}   Ctrl-C stops both.`);
      await new Promise((done) => running[0].on('exit', done));
    }
  } finally {
    await browser?.close();
    stop();
  }
  return missed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(`live-compare: ${e.message}`);
      process.exit(2);
    });
}
