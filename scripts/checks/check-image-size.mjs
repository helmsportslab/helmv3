#!/usr/bin/env node
/**
 * Fails when a picture over 100 KB is added to the repo outside the folders the apps ship from.
 *
 * By 2026-12-22 the repo carried 875 pictures (132 MB) under design/ and docs/: screenshots of screens that had since
 * been redesigned, which every checkout copied and nobody could tell from today's app. 744 of them moved to a folder on
 * Nick's Mac (docs/INDEX.md "Pictures and past evidence"). This keeps new ones out.
 *
 * public/, ios/ and android/ are the apps' own pictures and are not checked. The large ones that code, a design page or
 * a prototype still reads are listed in config/baselines/.large-images-baseline.json, which may only shrink.
 *
 * Usage:  node scripts/checks/check-image-size.mjs [--update]
 * Exit 1 with the offending files, 0 when clean. --update only removes names from the list, never adds one.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { helpOnly } from '../lib/cli-guard.mjs';

export const LIMIT_BYTES = 100 * 1024;
const BASELINE = 'config/baselines/.large-images-baseline.json';
const PICTURE = /\.(png|jpe?g|webp|gif|heic|avif)$/i;
const APP_FOLDERS = /^(public|ios|android)\//;

/** `files` is [{ path, bytes }]. New large pictures fail; a listed one that is gone or small now is only reported. */
export function judge(files, allowed) {
  const large = files.filter((f) => PICTURE.test(f.path) && !APP_FOLDERS.test(f.path) && f.bytes > LIMIT_BYTES);
  const names = new Set(large.map((f) => f.path));
  return {
    added: large.filter((f) => !allowed.includes(f.path)).sort((a, b) => a.path.localeCompare(b.path)),
    gone: allowed.filter((path) => !names.has(path)),
  };
}

function trackedFiles(root) {
  return execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0')
    .filter((path) => PICTURE.test(path) && existsSync(join(root, path)))
    .map((path) => ({ path, bytes: statSync(join(root, path)).size }));
}

function main() {
  helpOnly({
    name: 'scripts/checks/check-image-size.mjs',
    summary: 'Fails when a picture over 100 KB is added outside public/, ios/ and android/. Read-only; --update drops names from the list of known ones.',
  });
  const root = process.cwd();
  const allowed = JSON.parse(readFileSync(join(root, BASELINE), 'utf8')).files;
  const { added, gone } = judge(trackedFiles(root), allowed);
  if (process.argv.includes('--update') && gone.length) {
    writeFileSync(join(root, BASELINE), `${JSON.stringify({ files: allowed.filter((p) => !gone.includes(p)) }, null, 2)}\n`);
    console.log(`check-image-size: ${gone.length} name(s) dropped from ${BASELINE}.`);
  }
  if (added.length) {
    console.error(`check-image-size: ${added.length} picture(s) over 100 KB added:\n`);
    for (const f of added) console.error(`  ${Math.round(f.bytes / 1024)} KB  ${f.path}`);
    console.error('\nKeep a screenshot in ~/helm-audit-runs/<date>-<task>/ and put it in the PR description. A picture the app shows goes in public/.');
    return 1;
  }
  console.log(`check-image-size: OK. No new picture over 100 KB (${allowed.length - gone.length} known ones).`);
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main());
