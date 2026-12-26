// The process-busy probe behind `npm run worktrees`. It replaced a per-checkout
// `lsof +D` directory walk with one `lsof -d cwd -Fpn` scan and a prefix match.
// A PARKABLE verdict carries standing deletion authority, so the matcher must
// stay at least as sensitive as the walk it replaced: any process whose cwd is
// at or under the checkout counts, and an unreadable scan is unknown, not "no".
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  checkoutIdleMs,
  gitIn,
  hasCwdHolderIn,
  hasLiveProcessIn,
  isNamedOnCommandLine,
  listCwdHolders,
  parseCommandLines,
  parseCwdHolders,
  statusPorcelain,
} from '../../../scripts/lib/worktree-facts.mjs';
import { classifyWorktree, KEEP_RECENT, PARKABLE } from '../../../scripts/lib/worktree-lifecycle.mjs';

const SAMPLE = ['p101', 'fcwd', 'n/Users/me/worktrees/helmv3/alpha', 'p202', 'fcwd', 'n/Users/me/worktrees/helmv3/beta/src/lib', 'p303', 'fcwd', 'n/'].join('\n');
const identity = (p: string) => p;

describe('parseCwdHolders', () => {
  it('pairs each cwd with its pid', () => {
    expect(parseCwdHolders(SAMPLE)).toEqual([
      { pid: 101, path: '/Users/me/worktrees/helmv3/alpha' },
      { pid: 202, path: '/Users/me/worktrees/helmv3/beta/src/lib' },
      { pid: 303, path: '/' },
    ]);
  });

  it('ignores noise and empty output', () => {
    expect(parseCwdHolders('')).toEqual([]);
    expect(parseCwdHolders('garbage\nfcwd\n')).toEqual([]);
  });
});

describe('hasCwdHolderIn', () => {
  const holders = parseCwdHolders(SAMPLE);

  it('matches a process sitting exactly at the checkout root', () => {
    expect(hasCwdHolderIn(holders, '/Users/me/worktrees/helmv3/alpha', identity)).toBe(true);
  });

  it('matches a process in a subdirectory, as lsof +D did', () => {
    expect(hasCwdHolderIn(holders, '/Users/me/worktrees/helmv3/beta', identity)).toBe(true);
  });

  it('does not match a sibling that merely shares a name prefix', () => {
    expect(hasCwdHolderIn(parseCwdHolders('p1\nfcwd\nn/Users/me/worktrees/helmv3/alpha-two'), '/Users/me/worktrees/helmv3/alpha', identity)).toBe(false);
  });

  it('does not treat a process at / as inside every checkout', () => {
    expect(hasCwdHolderIn(parseCwdHolders('p1\nfcwd\nn/'), '/Users/me/worktrees/helmv3/alpha', identity)).toBe(false);
  });

  it('matches through a symlinked path via the realpath', () => {
    const real = (p: string) => (p === '/var/tmp/wt' ? '/private/var/tmp/wt' : p);
    expect(hasCwdHolderIn(parseCwdHolders('p1\nfcwd\nn/private/var/tmp/wt/src'), '/var/tmp/wt', real)).toBe(true);
  });

  it('still matches the literal path when the directory cannot be resolved', () => {
    const gone = () => {
      throw new Error('ENOENT');
    };
    expect(hasCwdHolderIn(holders, '/Users/me/worktrees/helmv3/alpha', gone)).toBe(true);
  });
});

describe('listCwdHolders / hasLiveProcessIn', () => {
  it('reads the output of a single lsof call', () => {
    const calls: string[][] = [];
    const exec = (_cmd: string, args: string[]) => {
      calls.push(args);
      return SAMPLE;
    };
    expect(hasLiveProcessIn('/Users/me/worktrees/helmv3/alpha', exec as never)).toBe(true);
    expect(hasLiveProcessIn('/Users/me/worktrees/helmv3/gamma', exec as never)).toBe(false);
    expect(calls[0]).toEqual(['-d', 'cwd', '-Fpn']);
  });

  it('keeps the output lsof printed when it exits 1 for a process it could not stat', () => {
    const exec = () => {
      throw Object.assign(new Error('exit 1'), { stdout: SAMPLE });
    };
    expect(listCwdHolders(exec as never)).toHaveLength(3);
  });

  it('answers null (unknown), never false, when lsof is missing or silent', () => {
    const missing = () => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    };
    expect(listCwdHolders(missing as never)).toBeNull();
    expect(hasLiveProcessIn('/anywhere', missing as never)).toBeNull();
  });
});

describe('processes that name a checkout on their command line', () => {
  const lines = parseCommandLines(
    ['  101 node /Users/me/worktrees/helmv3/alpha/scripts/x.mjs', '  202 git -C /Users/me/worktrees/helmv3/beta-two status', '  303 /bin/zsh -l'].join('\n'),
  );

  it('counts one started from another folder', () => {
    expect(isNamedOnCommandLine(lines, '/Users/me/worktrees/helmv3/alpha')).toBe(true);
  });

  it('does not match a sibling that shares a name prefix, or a checkout nobody names', () => {
    expect(isNamedOnCommandLine(lines, '/Users/me/worktrees/helmv3/beta')).toBe(false);
    expect(isNamedOnCommandLine(lines, '/Users/me/worktrees/helmv3/gamma')).toBe(false);
  });

  it('ignores the sweep itself', () => {
    expect(isNamedOnCommandLine(lines, '/Users/me/worktrees/helmv3/alpha', 101)).toBe(false);
  });

  it('is unknown, never "no", when lsof answers and ps does not', () => {
    const exec = (cmd: string) => {
      if (cmd === 'ps') throw new Error('EPERM');
      return SAMPLE;
    };
    expect(hasLiveProcessIn('/Users/me/worktrees/helmv3/gamma', exec as never)).toBeNull();
    expect(hasLiveProcessIn('/Users/me/worktrees/helmv3/alpha', exec as never)).toBe(true);
  });
});

describe('checkoutIdleMs', () => {
  const HOUR = 3_600_000;
  const now = Date.parse('2026-12-22T12:00:00Z');
  const hoursAgo = (h: number) => new Date(now - h * HOUR);

  it('takes the younger of the marker and the .git file, and is null when neither answers', () => {
    const dir = mkdtempSync(join(tmpdir(), 'helm-age-'));
    try {
      expect(checkoutIdleMs(join(dir, 'gone'), now)).toBeNull();
      writeFileSync(join(dir, '.git'), 'gitdir: x\n');
      const old = new Date('2026-12-20T12:00:00Z');
      utimesSync(join(dir, '.git'), old, old);
      expect(checkoutIdleMs(dir, now)).toBe(48 * 3_600_000);
      mkdirSync(join(dir, '.helm'));
      writeFileSync(join(dir, '.helm/workspace.json'), JSON.stringify({ createdAt: '2026-12-22T11:00:00Z' }));
      expect(checkoutIdleMs(dir, now)).toBe(3_600_000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // A real linked checkout, made and last touched 48 hours before `now`.
  function linkedCheckout() {
    const root = mkdtempSync(join(tmpdir(), 'helm-idle-'));
    const main = join(root, 'main');
    const linked = join(root, 'linked');
    const run = (cwd: string, args: string[], at = hoursAgo(48)) => {
      const date = `${Math.floor(at.getTime() / 1000)} +0000`;
      return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], {
        cwd,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_CONFIG_GLOBAL: '/dev/null' },
      }).trim();
    };
    mkdirSync(main);
    run(main, ['init', '-q', '-b', 'main']);
    writeFileSync(join(main, 'a.txt'), 'one\n');
    run(main, ['add', '.']);
    run(main, ['commit', '-q', '-m', 'first']);
    run(main, ['worktree', 'add', '-q', '-b', 'agent/x', linked]);
    const gitDir = run(linked, ['rev-parse', '--absolute-git-dir']);
    const backdate = (file: string, h = 48) => utimesSync(file, hoursAgo(h), hoursAgo(h));
    const backdateAll = () => {
      for (const f of [join(linked, '.git'), ...['HEAD', 'index', 'logs/HEAD'].map((n) => join(gitDir, n))]) backdate(f);
    };
    backdateAll();
    return { root, linked, gitDir, run, backdate, backdateAll, idle: () => checkoutIdleMs(linked, now, gitIn(linked)) };
  }
  const verdict = (idleMs: number | null) =>
    classifyWorktree({
      branch: 'agent/x', dirtyCount: 0, hasLiveProcess: false, upstream: null, localSha: 'a'.repeat(40), remoteSha: null,
      uniqueCommits: 0, prLookup: 'OK', prState: 'NONE', parkPolicy: 'PARK_IF_REPRODUCIBLE', workspaceMarker: 'present', idleMs,
    }).verdict;

  it('still retires an old checkout nobody has touched', () => {
    const c = linkedCheckout();
    try {
      expect(c.idle()).toBe(48 * HOUR);
      expect(verdict(c.idle())).toBe(PARKABLE);
    } finally {
      rmSync(c.root, { recursive: true, force: true });
    }
  });

  it('keeps an old checkout somebody used in the last hours: a branch switch, a staged file, a fetch, or a commit', () => {
    const c = linkedCheckout();
    try {
      for (const name of ['HEAD', 'index']) {
        c.backdate(join(c.gitDir, name), 2);
        expect(c.idle()).toBe(2 * HOUR);
        expect(verdict(c.idle())).toBe(KEEP_RECENT);
        c.backdateAll();
      }
      writeFileSync(join(c.gitDir, 'FETCH_HEAD'), '');
      c.backdate(join(c.gitDir, 'FETCH_HEAD'), 3);
      expect(c.idle()).toBe(3 * HOUR);
      c.run(c.linked, ['commit', '-q', '--allow-empty', '-m', 'late'], hoursAgo(1));
      c.backdateAll();
      expect(c.idle()).toBe(HOUR);
      // With the log gone, the commit's own date still answers.
      rmSync(join(c.gitDir, 'logs/HEAD'));
      expect(c.idle()).toBe(HOUR);
      expect(verdict(c.idle())).toBe(KEEP_RECENT);
    } finally {
      rmSync(c.root, { recursive: true, force: true });
    }
  });

  it('is not fooled by its own upkeep: a log that git gc rewrote, or the sweep reading status', () => {
    const c = linkedCheckout();
    try {
      c.backdate(join(c.gitDir, 'logs/HEAD'), 0);
      expect(c.idle()).toBe(48 * HOUR);
      // Same content, new file date: the case in which a plain `git status` writes the index.
      utimesSync(join(c.linked, 'a.txt'), hoursAgo(20), hoursAgo(20));
      expect(statusPorcelain(gitIn(c.linked), c.linked)).toBe('');
      expect(c.idle()).toBe(48 * HOUR);
      c.run(c.linked, ['status', '--porcelain']);
      expect(statSync(join(c.gitDir, 'index')).mtimeMs).toBeGreaterThan(hoursAgo(47).getTime());
    } finally {
      rmSync(c.root, { recursive: true, force: true });
    }
  });
});
