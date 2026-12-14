// Git maintenance: is this machine's background upkeep actually running on this
// repository? Both checks are machine state, never a hard invariant, so they
// WARN at worst and report LOCAL_ONLY where there is nothing to judge (CI).
//
//   git.maintenance-paths   every `maintenance.repo` entry in the global git
//                           config exists, and this repository is one of them.
//                           `git maintenance start` registers a path; moving or
//                           deleting that checkout leaves the entry behind, and
//                           the scheduled runs (`git for-each-repo`) then end in
//                           an error every hour without anyone seeing it. That
//                           happened here: ~/Downloads/helmv3 was moved to
//                           ~/Helm/helmv3, and the hourly job had been failing
//                           since (found 2026-12-13, 5,400 loose objects).
//   git.loose-objects       loose objects stay under git's own `gc.auto`
//                           threshold (6,700). Over it means the scheduled
//                           loose-objects task is not running.

import { existsSync } from 'node:fs';
import { canonicalRootOf } from '../../../.claude/hooks/lib/workspace-identity.mjs';
import { git } from '../lib/exec.mjs';
import { check, Status } from '../result.mjs';

export const meta = { id: 'git', title: 'Git background maintenance' };

/** git's default `gc.auto`: the loose-object count at which it would pack on its own. */
export const LOOSE_OBJECT_LIMIT = 6700;

/** Parse `git count-objects -v` output into numbers by key. */
export function parseCountObjects(text) {
  const out = {};
  for (const line of (text ?? '').split('\n')) {
    const m = line.match(/^([a-z-]+):\s*(\d+)$/);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

/**
 * Judge the registered maintenance paths. Pure, for tests.
 * @param {string[]} registered  values of `maintenance.repo`
 * @param {string} canonicalRoot  this repository's main checkout
 * @param {(p: string) => boolean} exists
 */
export function judgeMaintenancePaths(registered, canonicalRoot, exists = existsSync) {
  if (registered.length === 0) {
    return check('git.maintenance-paths', Status.LOCAL_ONLY,
      'scheduled git maintenance is not set up on this machine (run `git maintenance start` in the main checkout)');
  }
  const missing = registered.filter((p) => !exists(p));
  if (missing.length > 0) {
    return check('git.maintenance-paths', Status.WARN,
      `${missing.length} scheduled-maintenance path${missing.length === 1 ? ' no longer exists' : 's no longer exist'}, so every scheduled run ends in an error`, {
        evidence: missing,
        fix: missing.map((p) => `git config --global --unset --fixed-value maintenance.repo '${p}'`),
      });
  }
  if (!registered.includes(canonicalRoot)) {
    return check('git.maintenance-paths', Status.WARN,
      'this repository is not in scheduled git maintenance', {
        actual: registered,
        fix: [`git -C '${canonicalRoot}' maintenance register`],
      });
  }
  return check('git.maintenance-paths', Status.PASS,
    `scheduled git maintenance covers this repository (${registered.length} path${registered.length === 1 ? '' : 's'}, all present)`);
}

export async function run(ctx) {
  const out = [];
  const { repoRoot } = ctx;
  const env = ctx.homeDir ? { ...process.env, HOME: ctx.homeDir } : process.env;

  // --- registered paths ---
  const reg = git(repoRoot, ['config', '--global', '--get-all', 'maintenance.repo'], { env });
  if (!reg.ok && reg.code !== 1) {
    // Exit 1 means "no such key"; anything else is a failed probe, not an answer.
    out.push(check('git.maintenance-paths', Status.UNKNOWN, 'could not read the global git config', { detail: reg.error }));
  } else {
    const registered = reg.ok ? reg.value.split('\n').filter(Boolean) : [];
    out.push(judgeMaintenancePaths(registered, canonicalRootOf(repoRoot)));
  }

  // --- loose objects ---
  const co = git(repoRoot, ['count-objects', '-v'], { env });
  if (!co.ok) {
    out.push(check('git.loose-objects', Status.UNKNOWN, 'git count-objects failed', { detail: co.error }));
  } else {
    const n = parseCountObjects(co.value).count ?? 0;
    out.push(n > LOOSE_OBJECT_LIMIT
      ? check('git.loose-objects', Status.WARN,
          `${n} loose objects (git packs at ${LOOSE_OBJECT_LIMIT}): scheduled maintenance is not packing them`, {
            fix: ['git maintenance run --task=loose-objects --task=incremental-repack'],
          })
      : check('git.loose-objects', Status.PASS, `${n} loose objects (under ${LOOSE_OBJECT_LIMIT})`));
  }

  return out;
}
