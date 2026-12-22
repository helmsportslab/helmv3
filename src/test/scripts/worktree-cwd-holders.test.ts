// The process-busy probe behind `npm run worktrees`. It replaced a per-checkout
// `lsof +D` directory walk with one `lsof -d cwd -Fpn` scan and a prefix match.
// A PARKABLE verdict carries standing deletion authority, so the matcher must
// stay at least as sensitive as the walk it replaced: any process whose cwd is
// at or under the checkout counts, and an unreadable scan is unknown, not "no".
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  checkoutAgeMs,
  hasCwdHolderIn,
  hasLiveProcessIn,
  isNamedOnCommandLine,
  listCwdHolders,
  parseCommandLines,
  parseCwdHolders,
} from '../../../scripts/lib/worktree-facts.mjs';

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

describe('checkoutAgeMs', () => {
  it('takes the younger of the marker and the .git file, and is null when neither answers', () => {
    const dir = mkdtempSync(join(tmpdir(), 'helm-age-'));
    try {
      const now = Date.parse('2026-12-22T12:00:00Z');
      expect(checkoutAgeMs(join(dir, 'gone'), now)).toBeNull();
      writeFileSync(join(dir, '.git'), 'gitdir: x\n');
      const old = new Date('2026-12-20T12:00:00Z');
      utimesSync(join(dir, '.git'), old, old);
      expect(checkoutAgeMs(dir, now)).toBe(48 * 3_600_000);
      mkdirSync(join(dir, '.helm'));
      writeFileSync(join(dir, '.helm/workspace.json'), JSON.stringify({ createdAt: '2026-12-22T11:00:00Z' }));
      expect(checkoutAgeMs(dir, now)).toBe(3_600_000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
