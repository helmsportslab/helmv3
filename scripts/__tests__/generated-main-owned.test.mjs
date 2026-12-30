// @vitest-environment node
// Branches that committed generated files made every other open branch conflict after each merge (2026-12-23:
// 38 of 44 conflicting PRs). Only main writes them now: these pin the guard and the way back.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSteps, changedByBranch, isMainOwned, restore } from '../generated/main-owned.mjs';

const OWNED = 'docs/clubhouse/generated/bridge-graph.json';
let dir;
const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
const write = (path, text) => {
  mkdirSync(join(dir, dirname(path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const commit = (files) => {
  for (const [path, text] of Object.entries(files)) write(path, text);
  git('add', '-A');
  git('commit', '-qm', 'x');
};
const read = (path) => readFileSync(join(dir, path), 'utf8');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'main-owned-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.invalid');
  git('config', 'user.name', 't');
  git('config', 'core.hooksPath', '/dev/null');
  commit({ [OWNED]: 'v1\n', 'src/a.ts': 'a\n' });
  git('checkout', '-qb', 'agent/x');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('main-owned generated files', () => {
  it('names the generated files and leaves hand-written neighbours alone', () => {
    expect(isMainOwned(OWNED)).toBe(true);
    expect(isMainOwned('docs/clubhouse/pages/P001-shell/PAGE.md')).toBe(false);
    expect(isMainOwned('config/clubhouse/bridge-contracts.json')).toBe(false);
  });

  it('skips only the World Model for ordinary jobs, and builds the document inventory last', () => {
    expect(buildSteps().length - buildSteps({ worldModel: false }).length).toBe(1);
    expect(buildSteps().at(-1)[0]).toContain('document-inventory');
  });

  it('fails a branch that commits one, and passes once it takes main’s copy back', () => {
    commit({ [OWNED]: 'mine\n', 'src/a.ts': 'b\n' });
    expect(changedByBranch('main', 'agent/x', dir)).toEqual([OWNED]);
    expect(restore({ cwd: dir })).toEqual([OWNED]);
    git('commit', '-qm', 'restore');
    expect(changedByBranch('main', 'agent/x', dir)).toEqual([]);
    expect(read(OWNED)).toBe('v1\n');
  });

  it('takes main’s copy during a conflicted merge', () => {
    commit({ [OWNED]: 'mine\n' });
    git('checkout', '-q', 'main');
    commit({ [OWNED]: 'theirs\n' });
    git('checkout', '-q', 'agent/x');
    expect(() => git('merge', '-q', 'main')).toThrow();
    expect(restore({ cwd: dir })).toEqual([OWNED]);
    git('commit', '-qm', 'merged');
    expect(read(OWNED)).toBe('theirs\n');
    expect(changedByBranch('main', 'agent/x', dir)).toEqual([]);
  });

  it('pre-commit drops it from the commit and keeps the local copy', () => {
    write(OWNED, 'fresh local build\n');
    write('src/a.ts', 'b\n');
    git('add', '-A');
    restore({ cwd: dir, worktree: false });
    expect(git('diff', '--cached', '--name-only')).toBe('src/a.ts');
    expect(read(OWNED)).toBe('fresh local build\n');
  });
});
