// Checks for the Claude Code setup on this Mac: the things that made tools appear in one session and vanish in the
// next (docs/setup/CLAUDE_TOOLS_MAP.md). Read-only. Every check returns findings shaped
// { id, title, fix }, and an empty list when that part of the setup is healthy.
//
// Two depths:
//   sessionChecks(ctx)  fast (well under a second, no network, no `claude` CLI): run at every session start
//   fullChecks(ctx)     sessionChecks for every checkout, plus `claude mcp list` and worktree hygiene (weekly, doctor)
//
// ctx = { root, home, playwrightCache, canonical }. Everything that touches the machine goes through these paths so
// the tests can point them at a temporary directory.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { checkoutIdleMs, contentInMain, gitIn, prFor, workspaceIntent } from './worktree-facts.mjs';
import { WORKTREE_POLICY_PARK_IF_REPRODUCIBLE, worktreeOwnershipGate } from './worktree-lifecycle.mjs';

// The canonical checkout moved to ~/Helm/helmv3 on 2026-12-09 (owner decision); ~/Downloads/helmv3 is a backup.
// HELM_HOME (set in ~/.zshrc) overrides it.
export const DEFAULT_CANONICAL = process.env.HELM_HOME || join(homedir(), 'Helm', 'helmv3');
export const DEFAULT_PLAYWRIGHT_CACHE = join(homedir(), 'Library', 'Caches', 'ms-playwright');
const BROWSERS = ['webkit', 'chromium'];

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const git = (cwd, args) => {
  try {
    return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
  } catch {
    return null;
  }
};

export function defaultContext(root, overrides = {}) {
  return {
    root,
    home: homedir(),
    playwrightCache: process.env.PLAYWRIGHT_BROWSERS_PATH || DEFAULT_PLAYWRIGHT_CACHE,
    canonical: DEFAULT_CANONICAL,
    ...overrides,
  };
}

/** The helmv3 checkout that contains `dir`, or null when `dir` is in some other project. */
export function helmCheckoutRoot(dir, canonical = DEFAULT_CANONICAL) {
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  const common = git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!top || !common) return null;
  return resolve(common) === resolve(canonical, '.git') ? top : null;
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Who the main agent is. A plugin (or settings file) with an `agent` key replaces Claude Code's main agent in
//    every session, with that agent's model and turn cap.
export function checkMainAgent({ root, home }) {
  const findings = [];
  const settingsFiles = [
    join(home, '.claude', 'settings.json'),
    join(home, '.claude', 'settings.local.json'),
    join(root, '.claude', 'settings.json'),
    join(root, '.claude', 'settings.local.json'),
  ];
  for (const file of settingsFiles) {
    const agent = readJson(file)?.agent;
    if (agent) findings.push({ id: 'main-agent', title: `${file} sets the main agent to "${agent}"`, fix: `remove the "agent" key from ${file} unless you chose that agent on purpose` });
  }
  const enabled = Object.entries(readJson(join(home, '.claude', 'settings.json'))?.enabledPlugins ?? {})
    .filter(([, on]) => on === true)
    .map(([key]) => key);
  const installed = readJson(join(home, '.claude', 'plugins', 'installed_plugins.json'));
  const registry = installed?.plugins ?? installed ?? {};
  for (const key of enabled) {
    for (const install of [registry[key]].flat().filter(Boolean)) {
      const dir = install.installPath;
      const agent = dir && readJson(join(dir, 'settings.json'))?.agent;
      if (!agent) continue;
      const def = agentFrontmatter(join(dir, 'agents', `${agent}.md`));
      const extra = [def.model && `model ${def.model}`, def.maxTurns && `maxTurns ${def.maxTurns}`].filter(Boolean).join(', ');
      findings.push({
        id: 'main-agent',
        title: `plugin ${key} replaces the main agent with "${agent}"${extra ? ` (${extra})` : ''} in every session`,
        fix: `set "${key}": false under enabledPlugins in ~/.claude/settings.json, or /plugin → disable`,
      });
    }
  }
  return findings;
}

function agentFrontmatter(file) {
  try {
    const head = readFileSync(file, 'utf8').split(/^---\s*$/m)[1] ?? '';
    const get = (k) => head.match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1]?.trim();
    return { model: get('model'), maxTurns: get('maxTurns') };
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Browser builds. The repo's MCP servers start Playwright from this checkout's node_modules (`npx --no-install`)
//    or from an npx-pinned @playwright/mcp. Each Playwright version needs its own browser build, and an install for
//    one version deletes the others unless PLAYWRIGHT_SKIP_BROWSER_GC=1.
export function browserRevisions(playwrightCoreDir) {
  const browsers = readJson(join(playwrightCoreDir, 'browsers.json'))?.browsers ?? [];
  const version = readJson(join(playwrightCoreDir, 'package.json'))?.version ?? '?';
  return { version, revisions: browsers.filter((b) => BROWSERS.includes(b.name)).map((b) => ({ name: b.name, revision: b.revision })) };
}

export function pinnedMcpPlaywrightCores(root, home) {
  const servers = readJson(join(root, '.mcp.json'))?.mcpServers ?? {};
  const cores = [];
  for (const [name, server] of Object.entries(servers)) {
    const args = (server.args ?? []).map(String);
    const pin = args.find((a) => /^@playwright\/mcp@/.test(a));
    if (!pin) continue;
    // @playwright/mcp drives the installed Google Chrome unless --browser names a bundled engine; only those need
    // a Playwright browser build.
    const i = args.indexOf('--browser');
    const browser = i >= 0 ? args[i + 1] : 'chrome';
    if (!BROWSERS.includes(browser)) continue;
    const want = pin.split('@').pop();
    const npx = join(home, '.npm', '_npx');
    let found = null;
    for (const dir of existsSync(npx) ? readdirSync(npx) : []) {
      const pkg = readJson(join(npx, dir, 'node_modules', '@playwright', 'mcp', 'package.json'));
      if (pkg?.version === want) found = join(npx, dir, 'node_modules', 'playwright-core');
    }
    cores.push({ server: name, pin, browser, core: found });
  }
  return cores;
}

export function checkBrowsers({ root, home, playwrightCache }) {
  const findings = [];
  const missingFor = (core) =>
    browserRevisions(core).revisions.filter(({ name, revision }) => !existsSync(join(playwrightCache, `${name}-${revision}`)));
  const local = join(root, 'node_modules', 'playwright-core');
  if (existsSync(local)) {
    const { version } = browserRevisions(local);
    const missing = missingFor(local);
    if (missing.length)
      findings.push({
        id: 'browsers',
        title: `Playwright ${version} in ${root} has no ${missing.map((m) => `${m.name} ${m.revision}`).join(' / ')} (playwright-webkit MCP and the test suites fail)`,
        fix: `cd ${root} && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx --no-install playwright install ${missing.map((m) => m.name).join(' ')}`,
      });
  }
  for (const { server, pin, browser, core } of pinnedMcpPlaywrightCores(root, home)) {
    if (!core) continue; // npx has not fetched it yet; it installs its own browser on first use
    const missing = missingFor(core).filter((m) => m.name === browser);
    if (missing.length)
      findings.push({
        id: 'browsers',
        title: `MCP server ${server} (${pin}) has no ${missing.map((m) => `${m.name} ${m.revision}`).join(' / ')}`,
        fix: `PLAYWRIGHT_SKIP_BROWSER_GC=1 npx -y ${pin} install-browser ${missing.map((m) => m.name).join(' ')}`,
      });
  }
  return findings;
}

// ---------------------------------------------------------------------------------------------------------------
// 3. This checkout's Claude config against main. .claude/ and .mcp.json are versioned with the branch, so an old
//    worktree runs old skills, rules, agents and servers.
export const CONFIG_PATHS = ['.claude', '.mcp.json', 'CLAUDE.md', 'AGENTS.md'];
export function checkConfigDrift({ root }) {
  const branch = git(root, ['branch', '--show-current']);
  const changed = git(root, ['diff', '--name-only', 'origin/main', '--', ...CONFIG_PATHS]);
  if (changed === null || changed === '') return [];
  const files = changed.split('\n');
  // Files this branch changed on purpose are its own work, not drift.
  const base = git(root, ['merge-base', 'HEAD', 'origin/main']);
  // `git diff <base>` covers both the branch's commits and its uncommitted edits.
  const own = base ? new Set((git(root, ['diff', '--name-only', base, '--', ...CONFIG_PATHS]) ?? '').split('\n')) : new Set();
  const stale = files.filter((f) => !own.has(f));
  if (!stale.length) return [];
  const behind = git(root, ['rev-list', '--count', 'HEAD..origin/main']);
  return [
    {
      id: 'config-drift',
      title: `${stale.length} Claude config file(s) here differ from origin/main (${branch || 'detached'}, ${behind ?? '?'} behind): ${stale.slice(0, 3).join(', ')}${stale.length > 3 ? ', …' : ''}`,
      fix: `git -C ${root} merge origin/main   (or start new work from a fresh worktree: scripts/new-worktree.sh <task>)`,
    },
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Instruction files in folders above the checkout. Claude Code loads CLAUDE.md / CLAUDE.local.md from every
//    parent folder, so one there applies to some checkouts and not others.
export function checkAncestorInstructions({ root, home }) {
  const findings = [];
  for (let dir = dirname(resolve(root)); dir !== dirname(dir); dir = dirname(dir)) {
    for (const name of ['CLAUDE.md', 'CLAUDE.local.md']) {
      const file = join(dir, name);
      if (existsSync(file) && file !== join(home, '.claude', name))
        findings.push({ id: 'ancestor-instructions', title: `${file} loads into sessions under ${dir} only`, fix: `move what you need into ~/.claude/CLAUDE.md (all projects) or the repo's CLAUDE.md, then delete ${file}` });
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------------------------------------------
// 5. The untracked local settings file (MCP approval) matches canonical's.
export function checkLocalSettings({ root, canonical }) {
  if (resolve(root) === resolve(canonical)) return [];
  const want = join(canonical, '.claude', 'settings.local.json');
  const have = join(root, '.claude', 'settings.local.json');
  if (!existsSync(want)) return [];
  const same = existsSync(have) && readFileSync(have, 'utf8') === readFileSync(want, 'utf8');
  return same ? [] : [{ id: 'local-settings', title: `${have} ${existsSync(have) ? 'differs from' : 'is missing; canonical has'} ${want}`, fix: `cp ${want} ${have}` }];
}

export function sessionChecks(ctx) {
  return [checkMainAgent, checkBrowsers, checkConfigDrift, checkAncestorInstructions, checkLocalSettings].flatMap((check) => {
    try {
      return check(ctx);
    } catch {
      return []; // a check that cannot run must never break a session
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Full depth (weekly and `npm run doctor -- --claude`).
export function listWorktrees(canonical) {
  const out = git(canonical, ['worktree', 'list', '--porcelain']) ?? '';
  return out
    .split('\n')
    .filter((l) => l.startsWith('worktree '))
    .map((l) => l.slice('worktree '.length));
}

/**
 * Worktrees whose removal loses nothing (clean, no commit missing from origin/main, no process working in them) and whose
 * owner has let them go: the lifecycle's ownership gates (worktreeOwnershipGate, as `npm run worktrees:park` reads them)
 * must release each one. An idle agent has no process to see, so a checkout marked parkPolicy KEEP, an unmarked one whose
 * PR has not merged, and one an OPEN PR holds are never offered for removal. `prLookup` is the PR read (`gh`); a failed
 * read offers nothing.
 */
export function disposableWorktrees(canonical, busyDirs = processCwds(), { prLookup = (branch) => prFor(branch, canonical) } = {}) {
  const dispositions = readJson(join(canonical, 'config', 'open-pr-dispositions.json')) ?? {};
  return listWorktrees(canonical)
    .filter((w) => resolve(w) !== resolve(canonical))
    .filter((w) => {
      if (git(w, ['--no-optional-locks', 'status', '--porcelain']) !== '') return false;
      if (git(w, ['rev-list', '--count', 'origin/main..HEAD']) !== '0') return false;
      if (busyDirs.some((d) => d === w || d.startsWith(`${w}/`))) return false;
      return worktreeOwnershipGate(ownershipFacts(w, dispositions, prLookup)) === null;
    });
}

/** The facts worktreeOwnershipGate reads, gathered as scripts/worktree-lifecycle.mjs gathers them. */
function ownershipFacts(w, dispositions, prLookup) {
  const ws = workspaceIntent(w);
  const branch = git(w, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const localSha = git(w, ['rev-parse', 'HEAD']);
  // Only a release (PARK_IF_REPRODUCIBLE) or a missing marker can pass the workspace gate, so only then is the PR read.
  const needPr = branch && (ws.parkPolicy === WORKTREE_POLICY_PARK_IF_REPRODUCIBLE || ws.marker === 'absent');
  const pr = needPr ? prLookup(branch) : { lookup: 'OK', state: 'NONE' };
  const disp = pr.number != null ? (dispositions[String(pr.number)] ?? null) : null;
  return {
    parkPolicy: ws.parkPolicy,
    workspaceMarker: ws.marker,
    localSha,
    prLookup: pr.lookup,
    prNumber: pr.number ?? null,
    prState: pr.state ?? null,
    prHeadSha: pr.headSha ?? null,
    contentInMain: pr.state === 'MERGED' && pr.headSha && pr.headSha !== localSha ? contentInMain(gitIn(w), localSha) : null,
    disposition: disp?.disposition ?? null,
    worktreePolicy: disp?.worktree_policy ?? null,
    idleMs: checkoutIdleMs(w, Date.now(), gitIn(w)),
  };
}

export function processCwds() {
  try {
    return execFileSync('lsof', ['-a', '-d', 'cwd', '-Fn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 })
      .split('\n')
      .filter((l) => l.startsWith('n'))
      .map((l) => l.slice(1));
  } catch {
    return [];
  }
}

/** Parse `claude mcp list` into findings for servers that failed or need a sign-in. */
export function parseMcpList(text) {
  const findings = [];
  const needAuth = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^(.+?):\s.*\s-\s+(✘|!)\s+(.*)$/u);
    if (!m) continue;
    const [, rawName, mark, rawStatus] = m;
    const name = rawName.trim();
    const status = rawStatus.trim();
    if (/disabled/i.test(status)) continue;
    // Sign-ins are one finding: a list of servers you may never use is not a list of problems.
    if (mark === '!' && /needs authentication/i.test(status)) needAuth.push(name);
    else
      findings.push({
        id: 'mcp',
        title: `MCP ${name}: ${status}`,
        fix: /URL is unset|INVALID_CONFIG/i.test(status) ? 'configure the plugin (/plugin) or disable it' : 'in Claude: /mcp → pick it → Reconnect',
      });
  }
  if (needAuth.length)
    findings.push({ id: 'mcp-auth', title: `${needAuth.length} MCP server(s) show only "authenticate" until you sign in: ${needAuth.join(', ')}`, fix: 'in Claude: /mcp → Authenticate the ones you use; disable the plugins you never use' });
  return findings;
}

export function fullChecks(ctx, { mcpList = () => execFileSync('claude', ['mcp', 'list'], { cwd: ctx.canonical, encoding: 'utf8', timeout: 120000 }) } = {}) {
  const findings = [];
  const roots = listWorktrees(ctx.canonical);
  for (const root of roots.length ? roots : [ctx.root]) findings.push(...sessionChecks({ ...ctx, root }));
  for (const w of disposableWorktrees(ctx.canonical))
    findings.push({ id: 'worktree', title: `${w} is clean, has nothing missing from main and nothing is running in it`, fix: `git -C ${ctx.canonical} worktree remove ${w}` });
  try {
    findings.push(...parseMcpList(mcpList()));
  } catch {
    findings.push({ id: 'mcp', title: '`claude mcp list` did not run', fix: 'run it by hand in the repo to see server status' });
  }
  // The same problem reported once per checkout is one problem.
  const seen = new Set();
  return findings.filter((f) => !seen.has(f.title) && seen.add(f.title));
}

export function formatFindings(findings, heading) {
  if (!findings.length) return `${heading}: all clear.`;
  return [`${heading}: ${findings.length} problem(s)`, ...findings.map((f) => `- ${f.title}\n  fix: ${f.fix}`)].join('\n');
}

export function isSymlink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}
