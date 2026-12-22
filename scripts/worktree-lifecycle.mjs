#!/usr/bin/env node
/**
 * The single lifecycle authority for worktrees and branches.
 *
 *   scripts/worktree-lifecycle.mjs                 report only (default)
 *   scripts/worktree-lifecycle.mjs --park          remove PARKABLE checkouts, keep branches
 *   scripts/worktree-lifecycle.mjs --retire        PARK + delete DELETE_MERGED_* branches
 *   scripts/worktree-lifecycle.mjs --gc-branches   delete DELETE_MERGED_* branches only
 *   ... --branch <name>                            limit report and actions to one branch
 *   scripts/worktree-lifecycle.mjs --json          machine-readable report (npm run worktrees:json)
 *   scripts/worktree-lifecycle.mjs --all           print every row (the table stops at 20)
 *
 * Progress goes to stderr, so stdout stays clean for --json and for pipes.
 *
 * This gathers facts. scripts/lib/worktree-lifecycle.mjs decides. The split is
 * so every verdict can be tested without building a git fixture per case, and
 * so a wrong verdict is a logic bug rather than a shell-quoting bug.
 *
 * REPORTING IS THE DEFAULT and stays that way. Each row is a claim about
 * somebody's unfinished work.
 *
 * STANDING OWNER AUTHORIZATION, 2026-08-29: an agent may run --park and
 * --retire without asking for rows the tool itself verdicts PARKABLE /
 * DELETE_MERGED_EXACT, and should do it in the same step that merges a PR. Anything
 * the tool declines — every KEEP_* and UNKNOWN_* — still needs a human.
 *
 * NARROWED 2026-08-30, after --retire parked a concurrent session's worktree
 * (agent/round-type-reclassify, PR #1681 OPEN). A checkout whose branch has an
 * OPEN PR is now PARKABLE only when config/open-pr-dispositions.json records
 * that PR with worktree_policy PARK_IF_REPRODUCIBLE. Clean + pushed + "lsof saw
 * nothing" is no longer enough, because lsof answers about one instant and an
 * agent session between two tool calls is invisible to it.
 *
 * NARROWED 2026-12-22, after --retire removed a helper's checkout while the
 * helper was still reading and had committed nothing. A checkout less than
 * RECENT_CHECKOUT_HOURS old is kept (KEEP_RECENT) unless its PR has merged, and
 * a process that names the checkout on its command line counts as using it.
 *
 * WHY BRANCH DELETION NEEDS `-D`
 *
 * This repo squash-merges, so a merged branch's commits never become ancestors
 * of main and `git branch -d` always refuses. Forced deletion is therefore
 * unavoidable — which is exactly why it is gated on PR MERGED plus an exact
 * head-OID match, and never exposed as a bare command a caller can aim itself.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  classifyWorktree,
  classifyBranch,
  classifyRetention,
  combineVerdicts,
  effectiveDirty,
  AUTONOMOUS_BRANCH_VERDICTS,
  DELETE_MERGED_EXACT,
  PARKABLE,
  REQUIRES_HUMAN_VERDICTS,
} from './lib/worktree-lifecycle.mjs';
import {
  archiveBeforeDelete as archiveTag,
  checkoutIdleMs,
  contentInMain as contentInTrunk,
  forgetProcessScans,
  gitIn,
  hasLiveProcessIn,
  knownCopyPredicate,
  prFor as lookupPr,
  restoreCopies,
  statusPorcelain,
  workspaceIntent,
} from './lib/worktree-facts.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * The repository this tool ACTS ON is the one containing the current working
 * directory — never the one containing this script.
 *
 * The first draft resolved REPO from `import.meta.url`. A test that built a
 * throwaway git fixture and invoked the CLI with `cwd` set to it therefore
 * operated on the REAL repository instead, and `--park` removed a live
 * worktree (`keyboard-covers-distance`, PR #1659). Nothing was lost — parking
 * is defined to keep the branch, and PARKABLE requires the tip already match
 * its pushed remote, which it did — but the tool was aimed at the wrong target
 * and did not notice.
 *
 * A tool that deletes things must take its target from where the caller is
 * standing. Falling back to the script's own location is the last resort, for
 * the case where cwd is not inside any repository at all.
 */
function resolveRepo() {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: process.cwd(),
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (top) return top;
  } catch {
    /* not inside a repo */
  }
  return resolve(HERE, '..');
}

const REPO = resolveRepo();

const args = process.argv.slice(2);
const PARK = args.includes('--park') || args.includes('--retire');
const GC = args.includes('--gc-branches') || args.includes('--retire');
const JSON_OUT = args.includes('--json');
const SHOW_ALL = args.includes('--all');
/** Default table height. The report is for reading; `--all` and `--json` are for the rest. */
const TABLE_ROWS = 20;
const progress = (msg) => process.stderr.write(`[worktrees] ${msg}\n`);
// --branch <name>: consider only that branch (its worktree, local ref and
// remote ref). scripts/pr-land.mjs uses it to retire exactly the PR it landed
// with one PR lookup instead of one per branch in the repository.
const ONLY = (() => {
  const i = args.indexOf('--branch');
  return i === -1 ? null : args[i + 1] ?? '';
})();
const inScope = (b) => ONLY === null || b === ONLY;

function git(a, opts = {}) {
  try {
    return execFileSync('git', a, {
      cwd: opts.cwd ?? REPO,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Recorded owner intent for OPEN PRs. Read from the repository being ACTED ON,
 * like every other fact here — a fixture repo gets its own file or none, never
 * the live one's.
 *
 * Unreadable or absent is `{}`, which makes every open PR look undisposed and
 * every such checkout a KEEP. That is the safe direction: a missing file makes
 * the tool refuse to act, not act without permission.
 */
function dispositions() {
  try {
    return JSON.parse(readFileSync(resolve(REPO, 'config/open-pr-dispositions.json'), 'utf-8'));
  } catch {
    return {};
  }
}

/**
 * Retention decisions for protected branches, keyed by branch name.
 *
 * Absent or unreadable is `{}` — which makes every protected branch report as
 * having NO decision. That is the safe direction here too: the failure mode is
 * a longer decision list, never a shorter one.
 */
function retentionRecords() {
  try {
    const cfg = JSON.parse(readFileSync(resolve(REPO, 'config/branch-retention.json'), 'utf-8'));
    return (cfg && typeof cfg.branches === 'object' && cfg.branches) || {};
  } catch {
    return {};
  }
}

function canonicalRoot() {
  // Resolved against REPO, so a fixture repo without the identity module gets
  // null rather than the real checkout's canonical path.
  const id = resolve(REPO, '.claude/hooks/lib/workspace-identity.mjs');
  if (!existsSync(id)) return null;
  try {
    return execFileSync('node', [id, '--canonical-root'], {
      cwd: REPO, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim() || null;
  } catch {
    return null;
  }
}

function worktrees() {
  const raw = git(['worktree', 'list', '--porcelain']) ?? '';
  const out = [];
  let cur = null;
  for (const line of raw.split('\n')) {
    if (line.startsWith('worktree ')) {
      if (cur) out.push(cur);
      cur = { path: line.slice(9), branch: null, detached: false };
    } else if (line.startsWith('branch refs/heads/')) {
      cur.branch = line.slice('branch refs/heads/'.length);
    } else if (line === 'detached') {
      cur.detached = true;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Commits on this branch that are not on the integration trunk. */
function uniqueCommits(branch) {
  const n = git(['rev-list', '--count', `origin/main..${branch}`]);
  if (n === null) {
    const n2 = git(['rev-list', '--count', `main..${branch}`]);
    return n2 === null ? null : Number(n2);
  }
  return Number(n);
}

const prFor = (branch) => lookupPr(branch, REPO);
const archiveBeforeDelete = (branch, sha, prNumber) => archiveTag(git, branch, sha, prNumber);
const isContentInMain = (sha) => contentInTrunk(git, sha);

/**
 * Uncommitted files, minus stale copies of GENERATED_COPY_PATHS whose content
 * the repository already knows (see effectiveDirty). `ignored` is restored to
 * the tracked version just before the checkout is removed.
 */
let knownCopy = null;
function dirtyFacts(path) {
  knownCopy ??= knownCopyPredicate(git, CANON);
  return effectiveDirty(statusPorcelain(gitIn(REPO), path), knownCopy(path));
}

// One `lsof -d cwd` and one `ps` scan for the whole run, matched per checkout
// (see scripts/lib/worktree-facts.mjs). Null means they could not answer: we do
// not know, and we never answer "no" for that.
const hasLiveProcess = (path) => hasLiveProcessIn(path);

function du(path) {
  try {
    const out = execFileSync('/usr/bin/du', ['-sh', path], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
    return out.split(/\s+/)[0] ?? '-';
  } catch {
    return '-';
  }
}

// ---------------------------------------------------------------------------

const CANON = canonicalRoot();
const DISPOSITIONS = dispositions();
const SELF = process.cwd();
const wts = worktrees();
const byBranch = new Map();
for (const w of wts) if (w.branch) byBranch.set(w.branch, w);

const rows = [];

progress(`${wts.length} worktree(s); scanning process working directories once…`);
let scanned = 0;
const scopeCount = wts.filter((w) => inScope(w.branch)).length;

for (const w of wts) {
  if (!inScope(w.branch)) continue;
  scanned += 1;
  progress(`(${scanned}/${scopeCount}) ${w.branch ?? '(detached)'}`);
  const isCanonical = CANON !== null && resolve(w.path) === resolve(CANON);
  const localSha = w.branch ? git(['rev-parse', w.branch]) : git(['rev-parse', 'HEAD'], { cwd: w.path });
  const upstream = w.branch
    ? git(['for-each-ref', '--format=%(upstream:short)', `refs/heads/${w.branch}`]) || null
    : null;
  const remoteSha = upstream ? git(['rev-parse', upstream]) : null;
  const { dirtyCount: dirty, ignored: staleCopies } = dirtyFacts(w.path);

  // PR facts are gathered BEFORE the worktree is classified, because since
  // 2026-08-30 the worktree verdict depends on them: an OPEN PR's checkout is
  // parkable only with its owner's recorded consent.
  //
  // The lookup runs for the canonical checkout too. It used to be skipped there
  // and substituted with `{ lookup: 'OK', state: 'NONE' }` — which does not mean
  // "not checked", it means "checked, and there is no PR". That is a fabricated
  // fact in the evidence layer, and classifyBranch read it exactly as written:
  // canonical's own branch always came back UNKNOWN_PR ("no PR found — cannot
  // prove the work landed") even with an OPEN PR against it, measured on
  // #1694. Nothing was lost, because UNKNOWN_PR fails safe to KEEP — but the
  // tool was reaching a right answer from an invented one.
  //
  // Skipping it saved nothing either: classifyWorktree returns ACTIVE for
  // canonical on its FIRST line, before any PR fact is read. Only the BRANCH
  // verdict ever consumed these, and that is the separate question AGENTS.md
  // insists on keeping separate — may this CHECKOUT go, vs may this BRANCH be
  // deleted. The short-circuit conflated them inside the tool that defines the
  // distinction.
  const pr = w.branch ? prFor(w.branch) : { lookup: 'OK', state: 'NONE' };
  const disp = pr.number != null ? (DISPOSITIONS[String(pr.number)] ?? null) : null;
  // Only worth a merge-tree when a merged PR's head no longer matches the tip.
  const contentInMain =
    pr.state === 'MERGED' && pr.headSha && pr.headSha !== localSha ? isContentInMain(localSha) : null;

  // Facts for "nothing of its own to lose": commits beyond origin/main, and a pushed branch holding the tip.
  const unique = localSha ? uniqueCommits(localSha) : null;
  const onRemoteBranch =
    localSha && unique !== 0 && !isCanonical
      ? (git(['branch', '-r', '--contains', localSha, '--format=%(refname:short)']) ?? '')
          .split('\n')
          .map((l) => l.trim())
          .find((l) => l && !l.endsWith('/HEAD') && l !== upstream && l !== `origin/${w.branch}`) ?? null
      : null;
  const wFacts = {
    path: w.path,
    uniqueCommits: unique,
    onRemoteBranch,
    isCanonical,
    isCurrentExecution: resolve(SELF).startsWith(resolve(w.path)) && !isCanonical,
    branch: w.branch,
    dirtyCount: dirty,
    hasLiveProcess: isCanonical ? false : hasLiveProcess(w.path),
    upstream,
    localSha,
    remoteSha,
    prLookup: pr.lookup,
    prNumber: pr.number ?? null,
    prState: pr.state ?? null,
    prHeadSha: pr.headSha ?? null,
    contentInMain,
    disposition: disp?.disposition ?? null,
    worktreePolicy: disp?.worktree_policy ?? null,
    idleMs: checkoutIdleMs(w.path, Date.now(), gitIn(REPO)),
    ...(isCanonical ? { parkPolicy: null, workspaceMarker: null } : (() => {
      const ws = workspaceIntent(w.path);
      return { parkPolicy: ws.parkPolicy, workspaceMarker: ws.marker };
    })()),
  };
  const wv = classifyWorktree(wFacts);
  const bv = w.branch
    ? classifyBranch({
        branch: w.branch,
        localSha,
        // NOTE: the worktree is deliberately NOT passed here. This asks "would
        // the branch be deletable once the checkout is gone" — passing the tree
        // would always answer KEEP_WORKTREE_ACTIVE and RETIRE would be
        // unreachable for every worktree, forever.
        upstream,
        uniqueCommits: uniqueCommits(w.branch),
        prLookup: pr.lookup,
        prNumber: pr.number ?? null,
        prState: pr.state ?? null,
        prHeadSha: pr.headSha ?? null,
        contentInMain,
      })
    : { verdict: 'UNKNOWN_IDENTITY', reason: 'detached' };

  const combined = combineVerdicts(wv.verdict, bv.verdict);

  rows.push({
    kind: 'worktree',
    branch: w.branch ?? '(detached)',
    worktree: w.path,
    size: du(w.path),
    dirty: dirty === null ? 'UNKNOWN' : dirty > 0 ? 'yes' : 'no',
    staleCopies,
    processCwd: wFacts.hasLiveProcess === null ? 'UNKNOWN' : wFacts.hasLiveProcess ? 'yes' : 'no',
    upstream: upstream ?? 'none',
    localSha: localSha ? localSha.slice(0, 9) : '-',
    remoteSha: remoteSha ? remoteSha.slice(0, 9) : '-',
    prLookup: pr.lookup,
    prNumber: pr.number ?? '-',
    prState: pr.state ?? 'UNKNOWN',
    prHeadSha: pr.headSha ? pr.headSha.slice(0, 9) : '-',
    tipMatchesPr: pr.headSha ? (pr.headSha === localSha ? 'yes' : 'no') : '-',
    parkPolicy: wFacts.parkPolicy ?? '-',
    workspaceMarker: wFacts.workspaceMarker ?? '-',
    disposition: wFacts.disposition ?? '-',
    worktreePolicy: wFacts.worktreePolicy ?? '-',
    worktreeVerdict: wv.verdict,
    branchVerdict: bv.verdict,
    action: combined.action,
    reason: wv.verdict === PARKABLE ? bv.reason : wv.reason,
  });
}

// Branches with no worktree — the residue that accumulated invisibly.
progress('classifying branches without a checkout (one PR lookup each)…');
const allBranches = (git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']) ?? '')
  .split('\n')
  .filter(Boolean);

for (const b of allBranches) {
  if (byBranch.has(b) || !inScope(b)) continue;
  const localSha = git(['rev-parse', b]);
  const upstream = git(['for-each-ref', '--format=%(upstream:short)', `refs/heads/${b}`]) || null;
  const pr = prFor(b);
  const bv = classifyBranch({
    branch: b,
    localSha,
    upstream,
    uniqueCommits: uniqueCommits(b),
    prLookup: pr.lookup,
    prNumber: pr.number ?? null,
    prState: pr.state ?? null,
    prHeadSha: pr.headSha ?? null,
    contentInMain:
      pr.state === 'MERGED' && pr.headSha && pr.headSha !== localSha
        ? isContentInMain(localSha)
        : pr.lookup === 'OK' && (!pr.state || pr.state === 'NONE') && localSha
          ? isContentInMain(localSha)
          : null,
  });
  rows.push({
    kind: 'branch',
    branch: b,
    worktree: 'none',
    size: '-',
    dirty: 'no',
    processCwd: 'no',
    upstream: upstream ?? 'none',
    localSha: localSha ? localSha.slice(0, 9) : '-',
    remoteSha: upstream ? (git(['rev-parse', upstream]) ?? '-').slice(0, 9) : '-',
    prLookup: pr.lookup,
    prNumber: pr.number ?? '-',
    prState: pr.state ?? 'UNKNOWN',
    prHeadSha: pr.headSha ? pr.headSha.slice(0, 9) : '-',
    tipMatchesPr: pr.headSha ? (pr.headSha === localSha ? 'yes' : 'no') : '-',
    disposition: '-',
    worktreePolicy: '-',
    worktreeVerdict: '-',
    branchVerdict: bv.verdict,
    action: AUTONOMOUS_BRANCH_VERDICTS.has(bv.verdict) ? 'DELETE_BRANCH' : 'KEEP',
    reason: bv.reason,
  });
}

// Remote branches with no local ref — invisible to every prior version of this
// tool, and the ONLY ones an operator actually sees.
//
// `refs/heads` is what the loop above enumerates, so a branch that was merged
// and whose local copy was pruned (or that was pushed from another machine, or
// created by a workflow) never appeared in this report at all. Measured
// 2026-08-31: three such branches existed, one of them `feat/golfhelm-
// engineering-os-p2` whose PR #1588 had been MERGED for days. The tool
// reported "0 branches to delete" while GitHub's branch list — the thing the
// owner was looking at — still showed it. A cleanup tool that cannot see the
// residue it exists to remove is not a cleanup tool.
//
// Same proof standard as a local branch, no weaker: PR MERGED, and the remote
// tip identical to the PR head OID. Deletion is `git push origin --delete`,
// which is why it carries its own action name rather than being folded into
// DELETE_BRANCH — the two are not equally reversible and should never read as
// the same operation.
const localSet = new Set(allBranches);
const remoteBranches = (git(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin']) ?? '')
  .split('\n')
  .filter(Boolean)
  .map((r) => r.replace(/^origin\//, ''))
  .filter((b) => b && b !== 'HEAD' && b !== 'origin' && b !== 'main' && !localSet.has(b) && inScope(b));

for (const b of remoteBranches) {
  const remoteTip = git(['rev-parse', `origin/${b}`]);
  const pr = prFor(b);
  const bv = classifyBranch({
    branch: b,
    localSha: remoteTip,
    upstream: `origin/${b}`,
    uniqueCommits: uniqueCommits(`origin/${b}`),
    prLookup: pr.lookup,
    prNumber: pr.number ?? null,
    prState: pr.state ?? null,
    prHeadSha: pr.headSha ?? null,
  });
  rows.push({
    kind: 'remote-branch',
    branch: b,
    worktree: 'none (remote only)',
    size: '-',
    dirty: 'no',
    processCwd: 'no',
    upstream: `origin/${b}`,
    localSha: remoteTip ? remoteTip.slice(0, 9) : '-',
    remoteSha: remoteTip ? remoteTip.slice(0, 9) : '-',
    prLookup: pr.lookup,
    prNumber: pr.number ?? '-',
    prState: pr.state ?? 'UNKNOWN',
    prHeadSha: pr.headSha ? pr.headSha.slice(0, 9) : '-',
    tipMatchesPr: pr.headSha ? (pr.headSha === remoteTip ? 'yes' : 'no') : '-',
    disposition: '-',
    worktreePolicy: '-',
    worktreeVerdict: '-',
    branchVerdict: bv.verdict,
    action: bv.verdict === DELETE_MERGED_EXACT ? 'DELETE_REMOTE' : 'KEEP',
    reason: bv.reason,
  });
}

if (JSON_OUT) {
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

const H = ['BRANCH', 'WORKTREE', 'SIZE', 'DIRTY', 'CWD', 'PR', 'PR_STATE', 'TIP=PR', 'WT_VERDICT', 'BR_VERDICT', 'ACTION'];
// WT_VERDICT is 32 wide because KEEP_WORKSPACE_INTENT_REQUIRED is 30 characters
// and a report that wraps its own verdict column is a report nobody reads.
const W = [34, 44, 6, 7, 7, 6, 9, 7, 32, 24, 14];
const line = (c) => c.map((v, i) => String(v).padEnd(W[i])).join(' ');
console.log(line(H));
console.log('-'.repeat(W.reduce((a, b) => a + b + 1, 0)));
const shown = SHOW_ALL ? rows : rows.slice(0, TABLE_ROWS);
for (const r of shown) {
  console.log(
    line([
      r.branch, r.worktree.replace(process.env.HOME ?? '~', '~'), r.size, r.dirty, r.processCwd,
      r.prNumber, r.prState, r.tipMatchesPr, r.worktreeVerdict, r.branchVerdict, r.action,
    ]),
  );
  console.log(`${' '.repeat(2)}↳ ${r.reason}`);
}

const parkable = rows.filter((r) => r.kind === 'worktree' && (r.action === 'PARK' || r.action === 'RETIRE'));
const deletable = rows.filter((r) => AUTONOMOUS_BRANCH_VERDICTS.has(r.branchVerdict) && r.action !== 'KEEP');
// Proven merged, but a checkout still holds the branch so it cannot be deleted
// yet. This used to be silently excluded from a count that carried the SAME
// NAME as the verdict printed on its row — so the report said
// `DELETE_MERGED_EXACT` on the line and `0 branch(es) DELETE_MERGED_EXACT` in
// the summary, and the summary is the part people read. One label, two
// meanings, is how a tool tells you nothing while appearing to tell you
// something.
const blockedByWorktree = rows.filter(
  (r) => AUTONOMOUS_BRANCH_VERDICTS.has(r.branchVerdict) && r.action === 'KEEP' && r.worktree !== 'none',
);
const unknowns = rows.filter((r) => String(r.branchVerdict).startsWith('UNKNOWN') || String(r.worktreeVerdict).startsWith('UNKNOWN'));

if (shown.length < rows.length) {
  console.log(`  +${rows.length - shown.length} more row(s) not shown (--all prints every row, --json is machine-readable). The summary below counts all ${rows.length}.`);
}

console.log('');
console.log(`  ${parkable.length} worktree(s) parkable/retirable · ${deletable.length} branch(es) deletable now · ${unknowns.length} row(s) UNKNOWN`);

// Protected branches with no recorded owner/expiry. This reports; it never
// deletes — every one of these is still KEEP_PROTECTED on its own row above.
{
  const today = new Date().toISOString().slice(0, 10);
  const records = retentionRecords();
  const seen = new Set();
  const undecided = [];
  for (const r of rows) {
    if (!r.branch || seen.has(r.branch)) continue;
    seen.add(r.branch);
    const c = classifyRetention(r.branch, records[r.branch], today);
    if (c && (c.status === 'MISSING' || c.status === 'EXPIRED')) {
      undecided.push({ branch: r.branch, ...c });
    }
  }
  if (undecided.length) {
    console.log('');
    console.log(`  ${undecided.length} protected branch(es) carry no retention decision.`);
    console.log('  "Protected" only means never deleted automatically. It does not mean');
    console.log('  anyone still needs them, and nothing here expires on its own. Record an');
    console.log('  owner + expiry in config/branch-retention.json, or move the commits to an');
    console.log('  annotated tag — a tag preserves them without appearing in the branch');
    console.log('  listings agents scan for work:');
    for (const u of undecided) {
      console.log(`    ${u.branch.padEnd(42)} ${u.reason}`);
    }
  }
}
if (blockedByWorktree.length) {
  console.log('');
  console.log(`  ${blockedByWorktree.length} branch(es) are PROVEN MERGED but still checked out, so they are`);
  console.log('  counted nowhere above. Park the checkout first and they become deletable:');
  for (const r of blockedByWorktree) {
    console.log(`    ${r.branch}  ->  ${r.worktree}`);
  }
}
if (unknowns.length) {
  console.log('  UNKNOWN means evidence was unavailable. It is never a licence to remove anything.');
}

// Every PR lookup failing is an INFRASTRUCTURE failure, not 26 independent
// "this branch has no PR" answers — and the two are indistinguishable in the
// output above. Observed 2026-08-31: `gh` cannot reach GitHub from inside the
// Bash sandbox (Go's TLS cannot read the macOS keychain there), so every row
// read UNKNOWN and the summary read `0 branches to delete`. That is the exact
// shape of "the tool says there is nothing to clean" — indistinguishable from
// a genuinely clean repo, which is how branches accumulated while a working
// cleanup tool sat right here.
//
// Mirrors the repo's own guard convention: PASS / POLICY_FAILURE /
// INFRASTRUCTURE_FAILURE, where the third exits non-zero and never presents as
// the first.
const lookupRows = rows.filter((r) => r.prLookup);
const failedLookups = lookupRows.filter((r) => r.prLookup !== 'OK');
if (lookupRows.length > 0 && failedLookups.length === lookupRows.length) {
  console.log('');
  console.log('  INFRASTRUCTURE_FAILURE: every PR lookup failed.');
  console.log(`  ${failedLookups.length}/${lookupRows.length} branches could not be classified, so this report proves NOTHING`);
  console.log('  about what is disposable. It is not evidence that the repo is clean.');
  console.log('');
  console.log('  Most likely: `gh` cannot reach GitHub from this shell. Verify with');
  console.log('    gh api repos/{owner}/{repo}/pulls?per_page=1');
  console.log('  If that works in your terminal but not here, the caller is sandboxed —');
  console.log('  re-run outside the sandbox rather than trusting this output.');
  process.exit(2);
}

const humanRows = rows.filter(
  (r) => REQUIRES_HUMAN_VERDICTS.has(r.branchVerdict) || REQUIRES_HUMAN_VERDICTS.has(r.worktreeVerdict),
);
if (humanRows.length) {
  console.log('');
  console.log('  STANDING AUTHORIZATION covers ONLY DELETE_MERGED_EXACT, DELETE_MERGED_CONTENT, DELETE_IN_MAIN and PARKABLE.');
  console.log(`  ${humanRows.length} row(s) carry a verdict that requires a human and will never be`);
  console.log('  acted on automatically — including NO_UPSTREAM_UNIQUE_WORK, which is the');
  console.log('  only copy of real commits, and KEEP_PR_OWNER_INTENT_REQUIRED, which is an');
  console.log('  open PR whose owner has not recorded that the checkout may go.');
}

if (!PARK && !GC) {
  console.log('');
  console.log('  Reporting is the default. To act:');
  console.log('    scripts/worktree-lifecycle.mjs --park          remove disposable checkouts, keep branches');
  console.log('    scripts/worktree-lifecycle.mjs --gc-branches   delete branches proven merged');
  console.log('    scripts/worktree-lifecycle.mjs --retire        both');
  process.exit(0);
}

let acted = 0;
if (PARK) {
  for (const r of parkable) {
    // The report took a while (a PR lookup per branch), and someone may have
    // started working here since. Look again right before removing.
    forgetProcessScans();
    if (hasLiveProcess(r.worktree) !== false) {
      console.log(`park: SKIP ${r.worktree} — a process started using it since the report`);
      continue;
    }
    console.log(`park: removing checkout ${r.worktree} (branch ${r.branch} kept)`);
    if (r.staleCopies?.length) {
      console.log(`  restoring stale copies first: ${r.staleCopies.join(', ')}`);
      restoreCopies(git, r.worktree, r.staleCopies);
    }
    if (git(['worktree', 'remove', r.worktree]) === null) {
      console.log('  refused — left in place');
    } else {
      acted++;
    }
  }
}
if (GC) {
  // Re-derive after parking: a branch whose worktree just went away becomes
  // eligible, and one whose removal was refused must not be.
  const stillHeld = new Set(worktrees().map((w) => w.branch).filter(Boolean));
  const targets = rows.filter(
    (r) => r.kind !== 'remote-branch' && AUTONOMOUS_BRANCH_VERDICTS.has(r.branchVerdict) && !stillHeld.has(r.branch),
  );
  for (const r of targets) {
    // Re-verify the exact head match immediately before deleting. The report
    // may be seconds old; the deletion is not reversible from here.
    const now = git(['rev-parse', r.branch]);
    if (!now) {
      // Already gone — usually deleted moments ago by --retire in this same
      // run. Saying "tip moved" here was wrong and alarming: it names a
      // divergence that did not happen.
      console.log(`gc: SKIP ${r.branch} — already deleted`);
      continue;
    }
    if (!now.startsWith(r.localSha)) {
      console.log(`gc: SKIP ${r.branch} — tip moved since classification`);
      continue;
    }
    if (!archiveBeforeDelete(r.branch, now, r.prNumber)) continue;
    console.log(`gc: deleting ${r.branch} (${r.reason})`);
    if (git(['branch', '-D', r.branch]) === null) {
      console.log('  refused — left in place');
    } else {
      acted++;
    }
  }

  // Remote-only branches, same proof, different verb. Kept in its own loop so
  // the output never lets a local delete and a remote delete read alike: one
  // is recoverable from the reflog for 90 days, the other is a push.
  const remoteTargets = rows.filter((r) => r.kind === 'remote-branch' && r.action === 'DELETE_REMOTE');
  for (const r of remoteTargets) {
    const now = git(['rev-parse', `origin/${r.branch}`]);
    if (!now || !now.startsWith(r.localSha)) {
      console.log(`gc: SKIP origin/${r.branch} — tip moved since classification`);
      continue;
    }
    if (!archiveBeforeDelete(r.branch, now, r.prNumber)) continue;
    console.log(`gc: deleting REMOTE origin/${r.branch} (${r.reason})`);
    if (git(['push', 'origin', '--delete', r.branch]) === null) {
      console.log('  refused — left in place');
    } else {
      acted++;
    }
  }
  git(['worktree', 'prune']);
}
console.log(`\n  ${acted} action(s) taken.`);
