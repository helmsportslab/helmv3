/**
 * Fact gathering shared by scripts/worktree-lifecycle.mjs (the sweep) and
 * scripts/lib/remove-workspace.mjs (the WorktreeRemove hook). These talk to
 * git and gh; scripts/lib/worktree-lifecycle.mjs decides from what they return.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';

/**
 * A git runner bound to `repo`. Returns trimmed stdout, or null on failure.
 * `raw: true` skips the trim — porcelain status lines start with a space.
 */
export function gitIn(repo) {
  return function git(a, opts = {}) {
    try {
      const out = execFileSync('git', a, {
        cwd: opts.cwd ?? repo,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return opts.raw ? out : out.trim();
    } catch {
      return null;
    }
  };
}

/**
 * PR lookup. HELM_PR_LOOKUP is the testability seam — `gh` cannot answer for
 * fixture branches that were never pushed. It receives a branch name and
 * prints "<number> <STATE> <headSha>", or "NONE".
 *
 * Returns { lookup: 'OK'|'FAILED', number, state, headSha }. A failed lookup is
 * FAILED, never NONE: #1668 exists because those were conflated.
 */
export function prFor(branch, repo) {
  const parse = (out) => {
    if (!out || out === 'NONE') return { lookup: 'OK', state: 'NONE' };
    const [num, state, sha] = out.split(/\s+/);
    return { lookup: 'OK', number: Number(num), state, headSha: sha ?? null };
  };
  const stub = process.env.HELM_PR_LOOKUP;
  try {
    if (stub) {
      return parse(execFileSync(stub, [branch], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
    }
    return parse(execFileSync(
      'gh',
      ['api', `repos/{owner}/{repo}/pulls?state=all&head={owner}:${branch}&per_page=1`,
       '--jq', '.[0] | if . == null then "NONE" else "\\(.number) \\(if .merged_at then "MERGED" else (.state|ascii_upcase) end) \\(.head.sha)" end'],
      { cwd: repo, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim());
  } catch {
    return { lookup: 'FAILED' };
  }
}

/** The integration trunk ref: origin/main when present, else main. */
export function trunkRef(git) {
  return git(['rev-parse', '--verify', '--quiet', 'origin/main']) ? 'origin/main' : 'main';
}

/** Commits on `ref` that are not on the trunk; null when unreadable. */
export function uniqueCommits(git, ref) {
  const n = git(['rev-list', '--count', `${trunkRef(git)}..${ref}`]);
  return n === null ? null : Number(n);
}

/**
 * Is every change `sha` makes already in the trunk? True when merging it into
 * the trunk is a no-op: `git merge-tree --write-tree` (git >= 2.38) produces the
 * trunk's own tree. Conflicts, a different tree, or an old git all answer
 * false/null — never a false "yes".
 */
export function contentInMain(git, sha) {
  if (!sha) return null;
  const trunk = trunkRef(git);
  const mainTree = git(['rev-parse', `${trunk}^{tree}`]);
  const merged = git(['merge-tree', '--write-tree', trunk, sha]);
  if (!mainTree || merged === null) return null;
  return merged.split('\n')[0] === mainTree;
}

/**
 * Predicate for effectiveDirty(): is this file's content one the repository
 * already knows — canonical's current copy, or any version the trunk has held?
 * Such a file is a stale copy, not work, so discarding it loses nothing.
 */
export function knownCopyPredicate(git, canonicalRoot) {
  const cache = new Map();
  const knownBlobs = (path) => {
    if (cache.has(path)) return cache.get(path);
    const blobs = new Set();
    const raw = git(['log', '--format=', '--raw', '--no-abbrev', trunkRef(git), '--', path]) ?? '';
    for (const line of raw.split('\n')) {
      const m = /^:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) /.exec(line);
      if (m) { blobs.add(m[1]); blobs.add(m[2]); }
    }
    if (canonicalRoot && existsSync(resolve(canonicalRoot, path))) {
      const h = git(['hash-object', resolve(canonicalRoot, path)]);
      if (h) blobs.add(h);
    }
    cache.set(path, blobs);
    return blobs;
  };
  return (worktreePath) => (path) => {
    const h = git(['hash-object', resolve(worktreePath, path)]);
    return Boolean(h) && knownBlobs(path).has(h);
  };
}

/** `.helm/workspace.json` parkPolicy, read from the checkout itself. */
export function workspaceIntent(path) {
  const f = resolve(path, '.helm/workspace.json');
  if (!existsSync(f)) return { marker: 'absent', parkPolicy: null };
  try {
    const j = JSON.parse(readFileSync(f, 'utf-8'));
    return { marker: 'present', parkPolicy: typeof j.parkPolicy === 'string' ? j.parkPolicy : null };
  } catch {
    return { marker: 'unreadable', parkPolicy: null };
  }
}

/** The git files a checkout keeps for itself: `.git` is a folder in the main checkout and a pointer file in a linked one. */
function ownGitDir(path) {
  const dotGit = resolve(path, '.git');
  if (statSync(dotGit).isDirectory()) return dotGit;
  const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf-8'));
  return pointer ? resolve(path, pointer[1].trim()) : null;
}

/** When the last line of a reflog was written; null when there is none. */
function lastReflogMs(file) {
  const last = readFileSync(file, 'utf-8').trimEnd().split('\n').at(-1) ?? '';
  const at = /> (\d+) [+-]\d{4}(?:\t|$)/.exec(last);
  return at ? Number(at[1]) * 1000 : null;
}

/**
 * How long ago anybody last did something in a checkout, in milliseconds; null
 * when unknown (which the classifier reads as KEEP). The newest of these wins:
 *
 * - it was made: the marker's createdAt (the door, or SessionStart's stamp), and
 *   the `.git` file, which git writes once at creation;
 * - a change to its own git files: HEAD (a branch switch), index (a file staged,
 *   a merge, a restore) and FETCH_HEAD;
 * - its last commit, switch, merge or reset: the last line of its HEAD log. The
 *   line is read, not the file's date, because `git gc` rewrites every checkout's
 *   log. With no log, the date of the commit it stands on (needs `git`).
 *
 * Whoever sweeps must read status through statusPorcelain(): a plain
 * `git status` can rewrite the index, and then no checkout would ever look idle.
 *
 * @param {string} path
 * @param {number} [now]
 * @param {((args: string[], opts?: { cwd?: string }) => string | null) | null} [git]
 */
export function checkoutIdleMs(path, now = Date.now(), git = null) {
  const seen = [];
  const add = (read) => {
    try {
      const at = read();
      if (Number.isFinite(at)) seen.push(at);
    } catch {
      /* this one cannot answer; the others still do */
    }
  };
  add(() => Date.parse(JSON.parse(readFileSync(resolve(path, '.helm/workspace.json'), 'utf-8')).createdAt));
  add(() => statSync(resolve(path, '.git')).mtimeMs);
  let gitDir = null;
  try {
    gitDir = ownGitDir(path);
  } catch {
    /* not a checkout any more */
  }
  if (gitDir) {
    for (const name of ['HEAD', 'index', 'FETCH_HEAD']) add(() => statSync(resolve(gitDir, name)).mtimeMs);
    let logged = null;
    try {
      logged = lastReflogMs(resolve(gitDir, 'logs/HEAD'));
    } catch {
      /* no log: ask for the commit's own date below */
    }
    add(() => logged ?? Number(git?.(['log', '-1', '--format=%ct', 'HEAD'], { cwd: path }) || NaN) * 1000);
  }
  return seen.length ? Math.max(0, now - Math.max(...seen)) : null;
}

/**
 * Preserve the exact proven-merged tip before deleting its branch/ref.
 *
 * A local branch is recoverable from the reflog for a while, but that is not
 * the lifecycle guarantee: a proven-merged deletion must leave a durable,
 * named record. An existing archive tag is acceptable only when it resolves to
 * the same tip. A conflict or an inability to create/verify the tag is a hard
 * veto on the destructive operation.
 */
export function archiveBeforeDelete(git, branch, sha, prNumber, log = console.log) {
  const tag = `archive/${branch}`;
  const ref = `refs/tags/${tag}^{}`;
  const existing = git(['rev-parse', '--verify', ref]);
  if (existing !== null) {
    if (existing === sha) return true;
    log(`gc: SKIP ${branch} — ${tag} already points to ${existing.slice(0, 9)}, expected ${sha.slice(0, 9)}`);
    return false;
  }
  const message = prNumber
    ? `Archive ${branch} after PR #${prNumber} merged`
    : `Archive ${branch} after verified merge`;
  if (git(['tag', '--annotate', tag, sha, '--message', message]) === null) {
    log(`gc: SKIP ${branch} — could not create archive tag ${tag}`);
    return false;
  }
  if (git(['rev-parse', '--verify', ref]) !== sha) {
    log(`gc: SKIP ${branch} — archive tag ${tag} did not verify at ${sha.slice(0, 9)}`);
    return false;
  }
  return true;
}

/**
 * `git status --porcelain` for `path`, untrimmed; null when unreadable. Without
 * the optional locks it never writes the index, so looking at a checkout does
 * not make it look used (checkoutIdleMs).
 */
export function statusPorcelain(git, path) {
  return git(['--no-optional-locks', 'status', '--porcelain'], { cwd: path, raw: true });
}

/** Restore stale copies (effectiveDirty's `ignored`) so `git worktree remove` needs no --force. */
export function restoreCopies(git, worktreePath, paths) {
  if (!paths?.length) return true;
  return git(['checkout', '--', ...paths], { cwd: worktreePath }) !== null;
}

// ---------------------------------------------------------------------------
// Processes whose working directory is inside a checkout
// ---------------------------------------------------------------------------
//
// This used to run `lsof +D <worktree>` once per checkout. `+D` walks the whole
// directory tree looking for open files, which on a worktree with a symlinked
// or populated node_modules took minutes per row. Only a process's CWD matters
// here, and `lsof -d cwd` lists exactly those for every process in one call.
// One scan, then a prefix match per checkout.
//
// The matcher is deliberately NOT less sensitive than `+D` was: it reports a
// holder for a shell or Claude session sitting anywhere under the checkout, and
// an unreadable scan answers `null` (unknown), never "no".

/**
 * Parse `lsof -d cwd -Fpn` output into { pid, path } pairs.
 * Field output is one tagged field per line: `p<pid>`, `fcwd`, `n<path>`.
 *
 * @param {string} output
 * @returns {Array<{ pid: number, path: string }>}
 */
export function parseCwdHolders(output) {
  const holders = [];
  let pid = NaN;
  for (const line of String(output).split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && Number.isInteger(pid)) holders.push({ pid, path: line.slice(1) });
  }
  return holders;
}

/**
 * Whether any holder's cwd is `dir` or below it. Compares both the path as
 * given and its realpath, because lsof reports resolved paths (/private/var)
 * while git may record the symlinked one (/var).
 *
 * @param {Array<{ pid: number, path: string }>} holders
 * @param {string} dir
 * @param {(p: string) => string} [real]
 */
export function hasCwdHolderIn(holders, dir, real = (p) => realpathSync(p)) {
  const roots = new Set([resolve(dir)]);
  try {
    roots.add(real(dir));
  } catch {
    /* directory gone or unreadable: the literal path still counts */
  }
  return holders.some((h) => [...roots].some((r) => h.path === r || h.path.startsWith(r + sep)));
}

let cwdHoldersCache;

/**
 * One scan of every process's cwd, cached for the life of this process.
 * Returns null when lsof is absent or produced nothing it could report.
 *
 * @param {(cmd: string, args: string[], opts: object) => string} [exec]
 */
export function listCwdHolders(exec = execFileSync) {
  if (cwdHoldersCache !== undefined && exec === execFileSync) return cwdHoldersCache;
  let out;
  try {
    out = exec('lsof', ['-d', 'cwd', '-Fpn'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    // lsof exits 1 when it could not stat SOME process (permission); the
    // output it did produce is still valid. No output at all means unknown.
    out = e && typeof e.stdout === 'string' && e.stdout.length > 0 ? e.stdout : null;
  }
  const result = out === null ? null : parseCwdHolders(out);
  if (exec === execFileSync) cwdHoldersCache = result;
  return result;
}

/**
 * Parse `ps -axww -o pid=,command=` into { pid, command } pairs.
 * @param {string} output
 * @returns {Array<{ pid: number, command: string }>}
 */
export function parseCommandLines(output) {
  return String(output)
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(.*)$/.exec(line))
    .filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), command: m[2] }));
}

/**
 * Whether any process other than this one names `dir`, or a path below it, on
 * its command line: `node <dir>/scripts/x.mjs` or `git -C <dir> status` started
 * from somewhere else has its cwd elsewhere and is still using the checkout.
 *
 * @param {Array<{ pid: number, command: string }>} commands
 * @param {string} dir
 * @param {number} [self]
 */
export function isNamedOnCommandLine(commands, dir, self = process.pid) {
  const root = resolve(dir);
  return commands.some(({ pid, command }) => {
    if (pid === self) return false;
    for (let i = command.indexOf(root); i !== -1; i = command.indexOf(root, i + 1)) {
      // `<dir>-two` is a sibling, not this checkout.
      const next = command[i + root.length];
      if (next === undefined || !/[\w.-]/.test(next)) return true;
    }
    return false;
  });
}

let commandLinesCache;

/** Every process's command line, one scan per run; null when `ps` could not answer. */
export function listCommandLines(exec = execFileSync) {
  if (commandLinesCache !== undefined && exec === execFileSync) return commandLinesCache;
  let result = null;
  try {
    result = parseCommandLines(
      exec('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }),
    );
  } catch {
    /* unknown, never "no" */
  }
  if (exec === execFileSync) commandLinesCache = result;
  return result;
}

/** Forget both scans, so the next question is answered from processes running now. */
export function forgetProcessScans() {
  cwdHoldersCache = undefined;
  commandLinesCache = undefined;
}

/**
 * True/false when known, null when `lsof` or `ps` could not answer. A positive
 * sighting from either is proof; "no" needs both.
 * @param {string} dir
 */
export function hasLiveProcessIn(dir, exec) {
  const holders = listCwdHolders(exec);
  if (holders !== null && hasCwdHolderIn(holders, dir)) return true;
  const commands = listCommandLines(exec);
  if (commands !== null && isNamedOnCommandLine(commands, dir)) return true;
  return holders === null || commands === null ? null : false;
}
