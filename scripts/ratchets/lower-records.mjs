#!/usr/bin/env node
/**
 * scripts/ratchets/lower-records.mjs — lower every ratchet record a change has beaten, in one go.
 *
 *   npm run ratchets:lower            # run the ratchet tests, lower what they ask, re-run them
 *   npm run ratchets:lower -- --dry   # say what it would change, change nothing
 *
 * The Clubhouse ratchet tests (src/clubhouse/__tests__/_scan.ts `ratchet` and `slack`) fail when a file's count falls
 * below its record, so a gain is locked in: "styles/shell.css: now 17, lower it from 19", or "x.tsx: now 0, delete it
 * from the allowlist". A cleanup could trip a dozen of them (2026-12-13: eight in one pass), each fixed by hand. This
 * reads those messages and edits only the record they name, and only downward. It never raises a record: a count that
 * grew is a real failure and is left for you. The CSS and markdown ratchets lower themselves with their own flags,
 * which it also runs (each refuses to raise a record).
 *
 * A record it cannot place exactly (the same file with the same number in two lists of one test file) is listed, not
 * guessed.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOWER = /"?([^"\s:][^":]*?): now (\d+), lower it from (\d+)"?/g;
const DELETE = /"?([^"\s:][^":]*?): now 0, delete it from the allowlist"?/g;

/** Every lower and delete a failure message asks for, deduplicated. */
export function parseAsks(message) {
  const lower = new Map();
  const del = new Set();
  for (const m of message.matchAll(LOWER)) {
    const [, file, now, from] = m;
    if (Number(now) < Number(from)) lower.set(`${file}\u0000${from}`, { file, now: Number(now), from: Number(from) });
  }
  for (const m of message.matchAll(DELETE)) del.add(m[1]);
  return { lower: [...lower.values()], del: [...del] };
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const keyLine = (file, value) => new RegExp(`^(\\s*)(['"])${esc(file)}\\2:\\s*${value ?? '\\d+'}(\\s*,?)`, 'gm');

/**
 * Apply asks to one test file's source. Returns `{ source, done, unplaced }`. A lower is applied only where exactly one
 * line holds that file with that record; a delete only where exactly one line holds that file.
 */
export function applyAsks(source, { lower, del }) {
  let out = source;
  const done = [];
  const unplaced = [];
  for (const a of lower) {
    const hits = [...out.matchAll(keyLine(a.file, a.from))];
    if (hits.length !== 1) {
      unplaced.push(`${a.file}: lower ${a.from} → ${a.now} (${hits.length} matching lines)`);
      continue;
    }
    out = out.replace(keyLine(a.file, a.from), (_, ind, q, tail) => `${ind}${q}${a.file}${q}: ${a.now}${tail}`);
    done.push(`${a.file}: ${a.from} → ${a.now}`);
  }
  for (const file of del) {
    const re = new RegExp(`^\\s*(['"])${esc(file)}\\1:\\s*\\d+\\s*,?[ \\t]*\\r?\\n`, 'gm');
    const hits = [...out.matchAll(re)];
    if (hits.length !== 1) {
      unplaced.push(`${file}: delete (${hits.length} matching lines)`);
      continue;
    }
    out = out.replace(re, '');
    done.push(`${file}: deleted`);
  }
  return { source: out, done, unplaced };
}

/** The test files that hold ratchet records: those that use `_scan`'s ratchet or slack, or spell the message themselves. */
function ratchetTests() {
  const r = spawnSync('git', ['grep', '-lE', "lower it from|delete it from the allowlist|from '\\./_scan'|from '\\.\\./_scan'|__tests__/_scan'"], {
    encoding: 'utf-8',
  });
  return (r.stdout ?? '')
    .split('\n')
    .filter((p) => /\.test\.(ts|tsx|mjs|js)$/.test(p));
}

/**
 * Run the files and group each failure's text by its test file. The JSON reporter drops the assertion diff, where the
 * "lower it" lines are, so this reads the default reporter: each failure starts with a ` FAIL  ... <file> > <test>` line.
 */
export function failuresByFile(text) {
  const out = new Map();
  let file = null;
  for (const line of text.split('\n')) {
    const m = /^\s*FAIL\s+(?:\|[^|]*\|\s+)?(\S+\.(?:test|spec)\.[cm]?[jt]sx?)\s+>\s+(.*)$/.exec(line);
    if (m) {
      file = m[1];
      const list = out.get(file) ?? [];
      list.push({ title: m[2].trim(), text: '' });
      out.set(file, list);
      continue;
    }
    if (file) {
      const list = out.get(file);
      list[list.length - 1].text += line + '\n';
    }
  }
  return out;
}

function runVitest(files) {
  const r = spawnSync('npx', ['vitest', 'run', '--maxWorkers=2', ...files], { encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } });
  return { status: r.status, text: `${r.stdout ?? ''}\n${r.stderr ?? ''}` };
}

function main(argv) {
  const dry = argv.includes('--dry');
  const files = ratchetTests();
  process.stdout.write(`ratchets:lower: running ${files.length} ratchet test files\n`);
  const run = runVitest(files);
  const byFile = new Map();
  let otherFailures = 0;
  for (const [file, fails] of failuresByFile(run.text)) {
    for (const f of fails) {
      const asks = parseAsks(f.text);
      if (!asks.lower.length && !asks.del.length) {
        otherFailures += 1;
        process.stdout.write(`  not a lowering, left for you: ${file} › ${f.title}\n`);
        continue;
      }
      const prev = byFile.get(file) ?? { lower: [], del: [] };
      byFile.set(file, { lower: [...prev.lower, ...asks.lower], del: [...prev.del, ...asks.del] });
    }
  }
  if (run.status !== 0 && !byFile.size && !otherFailures) {
    process.stderr.write('ratchets:lower: vitest failed and no failure could be read; run the ratchet tests yourself\n');
    return 1;
  }
  let unplacedAll = 0;
  for (const [file, asks] of byFile) {
    const { source, done, unplaced } = applyAsks(readFileSync(file, 'utf-8'), asks);
    const rel = file;
    for (const d of done) process.stdout.write(`  ${rel}: ${d}\n`);
    for (const u of unplaced) process.stdout.write(`  ${rel}: COULD NOT PLACE ${u}\n`);
    unplacedAll += unplaced.length;
    if (!dry && done.length) writeFileSync(file, source);
  }
  const updaterFailures = dry ? 0 : runRecordUpdaters();
  if (!dry && byFile.size) {
    const again = runVitest([...byFile.keys()]);
    const failed = [...failuresByFile(again.text).values()].flat();
    process.stdout.write(`ratchets:lower: re-ran ${byFile.size} file(s): ${failed.length} still failing\n`);
    if (failed.length) return 1;
  }
  return otherFailures || unplacedAll || updaterFailures ? 1 : 0;
}

/**
 * The two record files kept outside the ratchet tests: the CSS counts and the Markdown baseline. Both run lowering only (Codex on #3000):
 * `clubhouse:css -- --ratchet` refuses to raise a record, and `markdown:ratchet -- --lower` writes nothing when a rule rose, so this
 * command can never accept a new violation. A failing updater is counted and its own output shown, so the command fails with it.
 */
export const RECORD_UPDATERS = [
  ['npm', ['run', '--silent', 'clubhouse:css', '--', '--ratchet']],
  ['npm', ['run', '--silent', 'markdown:ratchet', '--', '--lower']],
];
export function runRecordUpdaters(spawn = spawnSync, out = process.stdout, err = process.stderr) {
  let failures = 0;
  for (const [cmd, args] of RECORD_UPDATERS) {
    const r = spawn(cmd, args, { encoding: 'utf-8' });
    const name = args.slice(2).join(' ');
    if (r.status !== 0 || r.error) {
      failures += 1;
      err.write(`  ${name}: FAILED (exit ${r.status ?? 'none'})\n${[r.stdout, r.stderr, r.error?.message].filter(Boolean).join('\n').trim()}\n`);
    } else {
      out.write(`  ${name}: ${(r.stdout || r.stderr || '').trim().split('\n').pop()}\n`);
    }
  }
  return failures;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
