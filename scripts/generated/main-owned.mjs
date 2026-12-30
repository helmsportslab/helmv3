#!/usr/bin/env node
/**
 * The generated files that only main writes.
 *
 * Every branch that touched app code also rewrote these, so any two open branches changed the same lines and
 * GitHub (which runs no custom merge driver) marked the other one as conflicting after each merge. A branch now
 * never commits them: CI builds fresh copies before it checks or tests anything, and Docs Regen refreshes main's.
 *
 *   node scripts/generated/main-owned.mjs build [--skip-world-model]  write fresh copies into the working tree
 *   node scripts/generated/main-owned.mjs restore                     a branch that committed them: take main's back
 *   node scripts/generated/main-owned.mjs check --base X --head Y     fail when the branch's commits change them
 *   node scripts/generated/main-owned.mjs unstage                     pre-commit: leave them out of the commit
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A trailing slash means everything under that folder. */
export const MAIN_OWNED = [
  'docs/clubhouse/generated/',
  'docs/generated/WORLD_MODEL.json',
  'docs/generated/WORLD_MODEL.md',
  'docs/generated/DOCUMENT_AUTHORITY_INVENTORY.md',
  'src/clubhouse/preview/component-catalog.json',
];

/** The document inventory lists the other documents, so it runs last. */
export const BUILD = [
  ['scripts/clubhouse/registry.mjs', 'docs'],
  ['scripts/clubhouse/clickable-map.mjs'],
  ['scripts/clubhouse/component-catalog.mjs'],
  ['scripts/knowledge/world-model.mjs'],
  ['scripts/knowledge/document-inventory.mjs'],
];

/** The one branch that is meant to commit them (.github/workflows/docs-regen.yml). */
const REGEN_BRANCH = 'docs/auto-regen';

export const isMainOwned = (p) => MAIN_OWNED.some((m) => (m.endsWith('/') ? p.startsWith(m) : p === m));

const git = (args, cwd) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
};
const paths = (out) => out.split('\n').filter(Boolean);

/** The commit whose copies a branch should carry: where it last met main (the incoming main, during a merge). */
function mainPoint(cwd) {
  const main = ['origin/main', 'main'].find((ref) => git(['rev-parse', '--verify', '--quiet', ref], cwd).ok);
  if (!main) return null;
  const merging = git(['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'], cwd);
  const base = git(['merge-base', main, merging.ok ? 'MERGE_HEAD' : 'HEAD'], cwd);
  return base.ok ? base.out : null;
}

/** Main-owned files whose index entry is conflicted or differs from main's copy. */
function carried(cwd, point) {
  const differs = paths(git(['diff', '--cached', '--name-only', '--no-renames', point], cwd).out);
  const conflicted = paths(git(['diff', '--name-only', '--diff-filter=U'], cwd).out);
  return [...new Set([...differs, ...conflicted])].filter(isMainOwned);
}

/** Put main's version of each path into the index, and into the working tree too when `worktree` is set. */
export function takeMain(files, { cwd = process.cwd(), worktree = true } = {}) {
  const point = mainPoint(cwd);
  if (!point) throw new Error('no main branch to take the generated files from; run `git fetch origin main`');
  for (const p of files) {
    const onMain = git(['cat-file', '-e', `${point}:${p}`], cwd).ok;
    let r;
    if (!onMain) r = git(['rm', '--quiet', '--force', ...(worktree ? [] : ['--cached']), '--', p], cwd);
    else r = git(worktree ? ['checkout', point, '--', p] : ['reset', '--quiet', point, '--', p], cwd);
    if (!r.ok) throw new Error(`could not restore ${p}: ${r.err}`);
  }
}

export function restore({ cwd = process.cwd(), worktree = true } = {}) {
  const point = mainPoint(cwd);
  if (!point) return [];
  const files = carried(cwd, point);
  takeMain(files, { cwd, worktree });
  return files;
}

/** Files the branch's own commits add or change. Deleting one (a generator that was retired) is allowed. */
export function changedByBranch(base, head, cwd = process.cwd()) {
  const r = git(['diff', '--name-only', '--no-renames', '--diff-filter=AM', `${base}...${head}`], cwd);
  if (!r.ok) throw new Error(`git diff ${base}...${head} failed: ${r.err}`);
  return paths(r.out).filter(isMainOwned);
}

/** The World Model takes minutes and no test or build reads the fresh copy, so ordinary CI jobs skip it. */
export const buildSteps = ({ worldModel = true } = {}) => BUILD.filter(([script]) => worldModel || !script.endsWith('world-model.mjs'));

function build(cwd, options) {
  for (const [script, ...args] of buildSteps(options)) {
    const r = spawnSync(process.execPath, [script, ...args], { cwd, stdio: 'inherit' });
    if (r.status !== 0) {
      console.error(`generated files: \`node ${[script, ...args].join(' ')}\` failed`);
      return 1;
    }
  }
  return 0;
}

function main(argv) {
  const top = git(['rev-parse', '--show-toplevel']);
  if (!top.ok) {
    console.error('generated files: not in a git checkout');
    return 1;
  }
  const cwd = top.out;
  const command = argv[0];
  const flag = (name) => argv[argv.indexOf(name) + 1];

  if (command === 'build') return build(cwd, { worldModel: !argv.includes('--skip-world-model') });
  if (command === 'restore') {
    const files = restore({ cwd });
    console.log(files.length ? `Took main's copy and staged it:\n  ${files.join('\n  ')}` : 'No generated file differs from main.');
    return 0;
  }
  if (command === 'unstage') {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd).out;
    if (branch === 'main' || branch === REGEN_BRANCH) return 0;
    const files = restore({ cwd, worktree: false });
    if (files.length) console.log(`pre-commit: left out generated files that only main writes (your local copies are untouched):\n  ${files.join('\n  ')}`);
    return 0;
  }
  if (command === 'check' && argv.includes('--base') && argv.includes('--head')) {
    const files = changedByBranch(flag('--base'), flag('--head'), cwd);
    if (!files.length) {
      console.log('This branch leaves the generated files to main.');
      return 0;
    }
    console.error(
      `This branch commits generated files that only main writes, which makes other branches conflict:\n  ${files.join('\n  ')}\n\n` +
        'Fix: git fetch origin main && git merge origin/main && npm run generated:restore, then commit and push.\n' +
        'CI builds its own fresh copies, so nothing needs regenerating by hand.',
    );
    return 1;
  }
  console.error('usage: main-owned.mjs build | restore | unstage | check --base <ref> --head <ref>');
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
