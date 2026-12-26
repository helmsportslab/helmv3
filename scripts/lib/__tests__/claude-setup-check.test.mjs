// The Claude setup check (scripts/lib/claude-setup-check.mjs): each check against a fake home, cache and checkout in
// a temporary directory, so no test reads the real machine.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, realpathSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import {
  checkAncestorInstructions,
  checkBrowsers,
  checkConfigDrift,
  checkLocalSettings,
  checkMainAgent,
  disposableWorktrees,
  formatFindings,
  parseMcpList,
  sessionChecks,
} from '../claude-setup-check.mjs';

let dir;
const write = (path, content) => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
};
beforeEach(() => {
  // realpath: on macOS /tmp is a symlink to /private/tmp, and `git worktree
  // list` reports the resolved path, so an unresolved temp dir never matched.
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'claude-setup-')));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function fakeMachine() {
  const home = join(dir, 'home');
  const root = join(dir, 'work', 'checkout');
  const canonical = join(dir, 'canonical');
  const playwrightCache = join(dir, 'cache');
  for (const d of [home, root, canonical, playwrightCache]) mkdirSync(d, { recursive: true });
  return { home, root, canonical, playwrightCache };
}

describe('checkMainAgent', () => {
  it('reports an enabled plugin whose settings.json sets the main agent, with its model and turn cap', () => {
    const ctx = fakeMachine();
    const plugin = join(ctx.home, 'plugins-cache', 'palette');
    write(join(ctx.home, '.claude', 'settings.json'), { enabledPlugins: { 'palette@synced': true, 'quiet@synced': true } });
    write(join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'), {
      plugins: { 'palette@synced': [{ installPath: plugin }], 'quiet@synced': [{ installPath: join(ctx.home, 'q') }] },
    });
    write(join(plugin, 'settings.json'), { agent: 'orchestrator' });
    write(join(plugin, 'agents', 'orchestrator.md'), '---\nname: orchestrator\nmodel: sonnet\nmaxTurns: 30\n---\nbody');
    const [finding, ...rest] = checkMainAgent(ctx);
    expect(rest).toHaveLength(0);
    expect(finding.title).toContain('palette@synced replaces the main agent with "orchestrator" (model sonnet, maxTurns 30)');
    expect(finding.fix).toContain('"palette@synced": false');
  });

  it('ignores the same plugin once it is disabled', () => {
    const ctx = fakeMachine();
    const plugin = join(ctx.home, 'p');
    write(join(ctx.home, '.claude', 'settings.json'), { enabledPlugins: { 'palette@synced': false } });
    write(join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'), { plugins: { 'palette@synced': [{ installPath: plugin }] } });
    write(join(plugin, 'settings.json'), { agent: 'orchestrator' });
    expect(checkMainAgent(ctx)).toEqual([]);
  });

  it('reports an agent key in the checkout settings', () => {
    const ctx = fakeMachine();
    write(join(ctx.root, '.claude', 'settings.local.json'), { agent: 'reviewer' });
    expect(checkMainAgent(ctx)[0].title).toContain('sets the main agent to "reviewer"');
  });
});

describe('checkBrowsers', () => {
  const core = (base, version, webkit, chromium) => {
    write(join(base, 'node_modules', 'playwright-core', 'package.json'), { version });
    write(join(base, 'node_modules', 'playwright-core', 'browsers.json'), {
      browsers: [
        { name: 'chromium', revision: chromium },
        { name: 'webkit', revision: webkit },
        { name: 'ffmpeg', revision: '1' },
      ],
    });
  };

  it('names the missing build and the install command for this checkout', () => {
    const ctx = fakeMachine();
    core(ctx.root, '1.64.1', '2370', '1248');
    mkdirSync(join(ctx.playwrightCache, 'chromium-1248'));
    const [finding] = checkBrowsers(ctx);
    expect(finding.title).toContain('Playwright 1.64.1');
    expect(finding.title).toContain('webkit 2370');
    expect(finding.title).not.toContain('chromium');
    expect(finding.fix).toBe(`cd ${ctx.root} && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx --no-install playwright install webkit`);
  });

  it('is clean when every build is in the cache', () => {
    const ctx = fakeMachine();
    core(ctx.root, '1.65.1', '2388', '1255');
    mkdirSync(join(ctx.playwrightCache, 'webkit-2388'));
    mkdirSync(join(ctx.playwrightCache, 'chromium-1255'));
    expect(checkBrowsers(ctx)).toEqual([]);
  });

  const pinnedServer = (ctx, args) => {
    write(join(ctx.root, '.mcp.json'), { mcpServers: { playwright: { command: 'npx', args } } });
    const npx = join(ctx.home, '.npm', '_npx', 'abc', 'node_modules');
    write(join(npx, '@playwright', 'mcp', 'package.json'), { version: '0.0.82' });
    core(join(npx, '..'), '1.64.0-alpha', '2365', '1246');
  };

  it('checks the build an npx-pinned @playwright/mcp server launches with --browser', () => {
    const ctx = fakeMachine();
    pinnedServer(ctx, ['-y', '@playwright/mcp@0.0.82', '--browser', 'chromium']);
    mkdirSync(join(ctx.playwrightCache, 'webkit-2365'));
    const [finding, ...rest] = checkBrowsers(ctx);
    expect(rest).toHaveLength(0);
    expect(finding.title).toContain('MCP server playwright (@playwright/mcp@0.0.82) has no chromium 1246');
    expect(finding.fix).toContain('npx -y @playwright/mcp@0.0.82 install-browser chromium');
  });

  it('needs no build for a pinned server that drives the installed Chrome (the default)', () => {
    const ctx = fakeMachine();
    pinnedServer(ctx, ['-y', '@playwright/mcp@0.0.82']);
    expect(checkBrowsers(ctx)).toEqual([]);
  });
});

describe('checkAncestorInstructions', () => {
  it('reports CLAUDE.md files in parent folders, but not the user-level one', () => {
    const ctx = fakeMachine();
    write(join(dir, 'work', 'CLAUDE.md'), '# stray');
    const titles = checkAncestorInstructions(ctx).map((f) => f.title);
    expect(titles).toEqual([`${join(dir, 'work', 'CLAUDE.md')} loads into sessions under ${join(dir, 'work')} only`]);
  });
});

describe('checkLocalSettings', () => {
  it('reports a worktree missing canonical settings.local.json, and is clean once copied', () => {
    const ctx = fakeMachine();
    write(join(ctx.canonical, '.claude', 'settings.local.json'), { enableAllProjectMcpServers: true });
    expect(checkLocalSettings(ctx)[0].fix).toBe(`cp ${join(ctx.canonical, '.claude', 'settings.local.json')} ${join(ctx.root, '.claude', 'settings.local.json')}`);
    write(join(ctx.root, '.claude', 'settings.local.json'), { enableAllProjectMcpServers: true });
    expect(checkLocalSettings(ctx)).toEqual([]);
  });
});

describe('parseMcpList', () => {
  const sample = [
    'Checking MCP server health…',
    '',
    'playwright: npx -y @playwright/mcp@0.0.82 - ✔ Connected',
    'claude.ai BrowserStack: https://mcp.browserstack.com/mcp - ! Needs authentication',
    'plugin:figma:figma: https://mcp.figma.com/mcp (HTTP) - ! Needs authentication',
    'plugin:ui-color-palette:penpot:  - ✘ Failed to connect — URL is unset or invalid',
    'claude.ai MotherDuck: https://api.motherduck.com/mcp - ! Connected · tools fetch failed — Request timed out',
    'claude.ai Gmail: https://gmail.mcp - ⊘ Disabled for this project',
  ].join('\n');

  it('reports failures one by one and sign-ins as one finding', () => {
    const findings = parseMcpList(sample);
    expect(findings.map((f) => f.id)).toEqual(['mcp', 'mcp', 'mcp-auth']);
    expect(findings[0].title).toContain('plugin:ui-color-palette:penpot');
    expect(findings[0].fix).toContain('configure the plugin');
    expect(findings[1].title).toContain('MotherDuck');
    expect(findings[2].title).toBe('2 MCP server(s) show only "authenticate" until you sign in: claude.ai BrowserStack, plugin:figma:figma');
  });
});

describe('checkConfigDrift', () => {
  const sh = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });
  function repoWithClone() {
    const origin = join(dir, 'origin');
    mkdirSync(origin);
    sh(origin, 'init', '-q', '-b', 'main');
    sh(origin, 'config', 'user.email', 't@t');
    sh(origin, 'config', 'user.name', 't');
    write(join(origin, '.mcp.json'), { mcpServers: {} });
    write(join(origin, 'AGENTS.md'), 'v1');
    sh(origin, 'add', '-A');
    sh(origin, 'commit', '-qm', 'one');
    const root = join(dir, 'clone');
    execFileSync('git', ['clone', '-q', origin, root], { stdio: 'ignore' });
    return { origin, root };
  }

  it('ignores the branch’s own edits, committed or not', () => {
    const { root } = repoWithClone();
    write(join(root, '.mcp.json'), { mcpServers: { x: {} } });
    expect(checkConfigDrift({ root })).toEqual([]);
  });

  it('reports config that main changed and this checkout has not picked up', () => {
    const { origin, root } = repoWithClone();
    write(join(origin, 'AGENTS.md'), 'v2');
    sh(origin, 'commit', '-qam', 'two');
    sh(root, 'fetch', '-q');
    const [finding] = checkConfigDrift({ root });
    expect(finding.title).toContain('1 Claude config file(s) here differ from origin/main');
    expect(finding.title).toContain('AGENTS.md');
  });
});

describe('sessionChecks and formatFindings', () => {
  it('is silent-clean on a healthy fake machine', () => {
    const ctx = fakeMachine();
    execFileSync('git', ['init', '-q', ctx.root]);
    const findings = sessionChecks(ctx);
    expect(findings).toEqual([]);
    expect(formatFindings(findings, 'Check')).toBe('Check: all clear.');
  });

  it('formats one line and one fix per problem', () => {
    expect(formatFindings([{ id: 'x', title: 'A broke', fix: 'do B' }], 'Check')).toBe('Check: 1 problem(s)\n- A broke\n  fix: do B');
  });
});

describe('disposableWorktrees', () => {
  // A canonical repo with origin/main at its one commit, and linked checkouts sitting on it: clean, nothing missing from
  // main, no process. Only the lifecycle's ownership gates (worktreeOwnershipGate) tell them apart.
  const g = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  let canonical;
  beforeEach(() => {
    canonical = join(dir, 'canonical');
    mkdirSync(canonical);
    g(canonical, 'init', '-q', '-b', 'main');
    write(join(canonical, '.gitignore'), '.helm/\n');
    g(canonical, 'add', '.gitignore');
    g(canonical, 'commit', '-qm', 'init');
    g(canonical, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  });
  const checkout = (name, marker, hoursOld = 48) => {
    const w = join(dir, name);
    g(canonical, 'worktree', 'add', '-q', '-b', `agent/${name}`, w);
    // Made, and last used, that long ago: its git files' dates and the time in its HEAD log.
    const at = new Date(Date.now() - hoursOld * 3_600_000);
    const gitDir = g(w, 'rev-parse', '--absolute-git-dir');
    const log = join(gitDir, 'logs/HEAD');
    writeFileSync(log, readFileSync(log, 'utf8').replace(/> \d+ /g, `> ${Math.floor(at.getTime() / 1000)} `));
    for (const f of [join(w, '.git'), join(gitDir, 'HEAD'), join(gitDir, 'index')]) utimesSync(f, at, at);
    if (marker !== undefined) write(join(w, '.helm', 'workspace.json'), marker);
    return w;
  };
  const none = () => ({ lookup: 'OK', state: 'NONE' });

  it('never offers a checkout whose .helm/workspace.json says parkPolicy KEEP, and reads no PR for it (Codex on #2700)', () => {
    const keep = checkout('keep', { parkPolicy: 'KEEP' });
    const lookups = [];
    const out = disposableWorktrees(canonical, [], { prLookup: (b) => (lookups.push(b), none()) });
    expect(out).not.toContain(keep);
    expect(lookups).toEqual([]);
  });

  it('offers a released checkout (PARK_IF_REPRODUCIBLE, no PR), but not while a process works in it', () => {
    const park = checkout('park', { parkPolicy: 'PARK_IF_REPRODUCIBLE' });
    expect(disposableWorktrees(canonical, [], { prLookup: none })).toEqual([park]);
    expect(disposableWorktrees(canonical, [join(park, 'src')], { prLookup: none })).toEqual([]);
  });

  it('never offers a released checkout made an hour ago: its agent may still be reading', () => {
    checkout('young', { parkPolicy: 'PARK_IF_REPRODUCIBLE' }, 1);
    expect(disposableWorktrees(canonical, [], { prLookup: none })).toEqual([]);
  });

  it('an unmarked checkout goes only once its PR has merged at this tip; unreadable markers stay', () => {
    const bare = checkout('bare');
    const broken = checkout('broken', '{not json');
    expect(disposableWorktrees(canonical, [], { prLookup: none })).toEqual([]);
    const tip = g(bare, 'rev-parse', 'HEAD');
    const merged = () => ({ lookup: 'OK', number: 7, state: 'MERGED', headSha: tip });
    expect(disposableWorktrees(canonical, [], { prLookup: merged })).toEqual([bare]);
    expect(disposableWorktrees(canonical, [], { prLookup: merged })).not.toContain(broken);
  });

  it('an OPEN PR with no recorded disposition, or a PR read that failed, holds a released checkout', () => {
    checkout('open', { parkPolicy: 'PARK_IF_REPRODUCIBLE' });
    expect(disposableWorktrees(canonical, [], { prLookup: () => ({ lookup: 'OK', number: 9, state: 'OPEN', headSha: null }) })).toEqual([]);
    expect(disposableWorktrees(canonical, [], { prLookup: () => ({ lookup: 'FAILED' }) })).toEqual([]);
  });
});
