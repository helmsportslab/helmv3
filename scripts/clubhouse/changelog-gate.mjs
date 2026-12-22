/**
 * clubhouse:check, changelog gate: a page whose implementation files changed on
 * this branch must also log it, and a shared piece that changed must be in the
 * cross-page log.
 *
 * A log entry is a new fragment file: docs/clubhouse/pages/<P###-slug>/changes/<date>-<slug>.md
 * for a page, docs/clubhouse/changes/<date>-<slug>.md for the cross-page log. Each branch adds
 * its own file, so parallel branches never conflict on a log (2026-10-21: the page CHANGELOG.md
 * files, every entry prepended at the top, conflicted on nearly every merge). Those old files are
 * in docs/archive/clubhouse-2026-12 and no longer satisfy the gate.
 *
 * "This branch" is the working tree against the merge-base with origin/main
 * (--base <ref> or CLUBHOUSE_BASE overrides the ref), so uncommitted work counts, and a
 * red gate can be another session's work in progress. A page's implementation files are
 * the manifest's implementation.root (a directory or a file), loader, route and styles (and
 * the page's `<stem>-*.css` sheets), the paths in implementation.also (a second surface the
 * page owns: P015's sign up and onboarding), and an action's component file that only this page
 * names. A shared piece is a file under src/clubhouse/{ui,lib,styles} (or shell, where no
 * page's root covers it) that no page owns, or a component that several pages' actions name:
 * it is logged once, in the cross-page changelog, not on every page that renders it. A root,
 * loader, route or styles path that two manifests share (stats: P004 and P005) counts for both.
 * Tests (`__tests__`, `*.test.*`, `*.spec.*`) never trigger it. When no base can be resolved
 * (a shallow clone, no remote) the gate is skipped and says so. ci.yml runs clubhouse:check in
 * Static checks, a full-history checkout (fetch-depth 0), so CI enforces it too.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// A test is a file under a __tests__ directory or a *.test.* / *.spec.* file. Two plain checks rather than one alternation, whose
// anchors would bind to one branch only (CodeQL js/regex/missing-regexp-anchor).
const TEST_SUFFIX = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
export const isTestFile = (f) => f.split('/').includes('__tests__') || TEST_SUFFIX.test(f);

const covers = (path, file) => file === path || file.startsWith(path.endsWith('/') ? path : `${path}/`);
const componentFiles = (m) => [...new Set((m.actions ?? []).map((a) => a.component?.split('#')[0]).filter(Boolean))];

/** The shared-piece directories: a file here that no page owns is logged in the cross-page changelog. */
export const SHARED_ROOTS = ['src/clubhouse/ui/', 'src/clubhouse/shell/', 'src/clubhouse/lib/', 'src/clubhouse/styles/'];
export const CROSS_PAGE_CHANGES = 'docs/clubhouse/changes/';

/**
 * The paths a page owns (tests excluded): implementation.root, loader, route,
 * styles and also, plus an action's component file that lies outside them when no
 * other page's actions name it. A shared piece (src/clubhouse/ui/Notices.tsx serves
 * five pages) belongs to none. A root, loader, route or styles path that two
 * manifests share (stats: P004 and P005) counts for both.
 */
export function implementationPaths(m, manifests = [m]) {
  const impl = m.implementation ?? {};
  const own = [impl.root, impl.loader, impl.route, impl.styles, ...(impl.also ?? [])].filter(Boolean);
  const sole = componentFiles(m).filter((c) => !own.some((p) => covers(p, c)) && manifests.filter((o) => componentFiles(o).includes(c)).length === 1);
  return [...new Set([...own, ...sole])];
}

/** Whether `file` is one of this page's: under an owned path, or a `<stem>-*.css` sheet of its stylesheet (coachhelm-dive.css). */
function owns(m, paths, file) {
  if (paths.some((p) => covers(p, file))) return true;
  const sheet = m.implementation?.styles?.replace(/\.css$/, '');
  return !!sheet && file.startsWith(`${sheet}-`) && file.endsWith('.css');
}

/** Map of page id to { m, files } for every page with a changed, non-test implementation file. */
export function pagesTouched(manifests, changed) {
  const touched = new Map();
  const owned = new Map(manifests.map((m) => [m.id, implementationPaths(m, manifests)]));
  for (const file of changed.filter((f) => !isTestFile(f))) {
    for (const m of manifests) {
      if (!owns(m, owned.get(m.id), file)) continue;
      if (!touched.has(m.id)) touched.set(m.id, { m, files: [] });
      touched.get(m.id).files.push(file);
    }
  }
  return touched;
}

/** Changed non-test files that are shared pieces: in a shared directory or named by several pages' actions, and owned by no page. */
export function sharedTouched(manifests, changed) {
  const owned = new Map(manifests.map((m) => [m.id, implementationPaths(m, manifests)]));
  const named = new Map();
  for (const m of manifests) for (const c of componentFiles(m)) named.set(c, (named.get(c) ?? 0) + 1);
  return changed.filter((f) => !isTestFile(f) && !manifests.some((m) => owns(m, owned.get(m.id), f)) && (SHARED_ROOTS.some((r) => f.startsWith(r)) || (named.get(f) ?? 0) > 1));
}

/** The page's fragment folder: one new `<date>-<slug>.md` per change. */
export const changesDir = (m) => `docs/clubhouse/pages/${m.id}-${m.slug}/changes/`;
/** A fragment is a Markdown file directly in a changes folder (its README does not count). */
const isFragment = (dir, f) => f.startsWith(dir) && f.endsWith('.md') && !f.slice(dir.length).includes('/') && f !== `${dir}README.md`;

export function checkChangelogs(manifests, changed, baseLabel) {
  const v = [];
  const list = (files) => files.slice(0, 5).join(', ') + (files.length > 5 ? `, +${files.length - 5} more` : '');
  for (const { m, files } of pagesTouched(manifests, changed).values()) {
    if (changed.some((f) => isFragment(changesDir(m), f))) continue;
    v.push(`${m.id} ${m.name}: implementation changed since ${baseLabel} (${list(files)}) but nothing was logged; add a fragment ${changesDir(m)}<date>-<slug>.md`);
  }
  const shared = sharedTouched(manifests, changed);
  if (shared.length && !changed.some((f) => isFragment(CROSS_PAGE_CHANGES, f))) {
    v.push(`Shared pieces changed since ${baseLabel} (${list(shared)}) but nothing was logged; add a fragment ${CROSS_PAGE_CHANGES}<date>-<slug>.md (a shared piece is logged there once, not on each page that renders it)`);
  }
  return v;
}

export function loadManifests(root) {
  const dir = join(root, 'config/clubhouse/pages');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /^P\d{3}-.+\.json$/.test(n))
    .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
}

const git = (root, args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** `{ ref, sha }` for the merge-base of HEAD and the first candidate ref that resolves, or null. */
export function resolveBase(root, explicit) {
  for (const ref of [explicit, process.env.CLUBHOUSE_BASE, 'origin/main', 'main'].filter(Boolean)) {
    try {
      return { ref, sha: git(root, ['merge-base', 'HEAD', ref]) };
    } catch {
      // not a ref here, or a shallow clone without the common ancestor
    }
  }
  return null;
}

/** Repo-relative paths changed since `sha`: tracked (renames as delete plus add) and untracked, uncommitted work included. */
export function changedFiles(root, sha) {
  const lines = (out) => out.split('\n').filter(Boolean);
  return [...new Set([...lines(git(root, ['diff', '--name-only', '--no-renames', sha])), ...lines(git(root, ['ls-files', '--others', '--exclude-standard']))])];
}

/** `{ violations, note }`; a note instead of violations when the gate had to be skipped. */
export function runChangelogGate(root, explicitBase) {
  const base = resolveBase(root, explicitBase);
  if (!base) return { violations: [], note: 'changelog gate skipped: no merge-base with origin/main (shallow clone or no remote); pass --base <ref> to enforce' };
  const manifests = loadManifests(root);
  const changed = changedFiles(root, base.sha);
  const violations = checkChangelogs(manifests, changed, `the merge-base with ${base.ref} (${base.sha.slice(0, 7)})`);
  return { violations, note: `changelog gate: ${pagesTouched(manifests, changed).size} page(s) with implementation changes since the merge-base with ${base.ref} (${base.sha.slice(0, 7)})` };
}
