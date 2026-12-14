import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Status } from '../result.mjs';
import {
  judgeMaintenancePaths,
  parseCountObjects,
  LOOSE_OBJECT_LIMIT,
  run as gitRun,
} from '../checks/git-maintenance.mjs';
import { canonicalRootOf } from '../../../.claude/hooks/lib/workspace-identity.mjs';

describe('parseCountObjects', () => {
  it('reads the numeric fields of `git count-objects -v`', () => {
    const text = 'count: 5400\nsize: 188570\nin-pack: 221257\npacks: 9\nsize-pack: 768235\nprune-packable: 2422\ngarbage: 0\nsize-garbage: 0';
    expect(parseCountObjects(text)).toMatchObject({ count: 5400, 'in-pack': 221257, packs: 9, 'prune-packable': 2422 });
  });
  it('returns an empty object for empty output', () => {
    expect(parseCountObjects('')).toEqual({});
  });
});

describe('judgeMaintenancePaths', () => {
  const root = '/Users/x/Helm/helmv3';
  const exists = (p: string) => p !== '/Users/x/Downloads/helmv3';

  it('is LOCAL_ONLY when nothing is registered (CI, or a machine without the schedule)', () => {
    expect(judgeMaintenancePaths([], root, exists).status).toBe(Status.LOCAL_ONLY);
  });
  it('WARNs on a registered path that no longer exists, and names the fix', () => {
    const r = judgeMaintenancePaths(['/Users/x/Downloads/helmv3', root], root, exists);
    expect(r.status).toBe(Status.WARN);
    expect(r.evidence).toEqual(['/Users/x/Downloads/helmv3']);
    expect(r.fix[0]).toContain("--unset --fixed-value maintenance.repo '/Users/x/Downloads/helmv3'");
  });
  it('WARNs when every path exists but this repository is not one of them', () => {
    const r = judgeMaintenancePaths(['/Users/x/other'], root, () => true);
    expect(r.status).toBe(Status.WARN);
    expect(r.fix[0]).toContain('maintenance register');
  });
  it('PASSes when this repository is registered and every path exists', () => {
    expect(judgeMaintenancePaths([root], root, () => true).status).toBe(Status.PASS);
  });
});

describe('git maintenance checks, end to end against disposable fixtures', () => {
  let repo: string;
  let home: string;
  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'git-maint-repo-'));
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
    home = mkdtempSync(join(tmpdir(), 'git-maint-home-'));
  });
  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });

  const byId = (results: { id: string; status: string }[], id: string) => results.find((r) => r.id === id);

  it('reads the global config from the given home: missing path WARNs', async () => {
    writeFileSync(join(home, '.gitconfig'), `[maintenance]\n\trepo = ${canonicalRootOf(repo)}\n\trepo = ${join(home, 'gone')}\n`);
    const results = await gitRun({ repoRoot: repo, homeDir: home });
    const r = byId(results, 'git.maintenance-paths');
    expect(r?.status).toBe(Status.WARN);
  });

  it('PASSes when the repository is registered', async () => {
    writeFileSync(join(home, '.gitconfig'), `[maintenance]\n\trepo = ${canonicalRootOf(repo)}\n`);
    const results = await gitRun({ repoRoot: repo, homeDir: home });
    expect(byId(results, 'git.maintenance-paths')?.status).toBe(Status.PASS);
  });

  it('is LOCAL_ONLY with no global config at all', async () => {
    const results = await gitRun({ repoRoot: repo, homeDir: home });
    expect(byId(results, 'git.maintenance-paths')?.status).toBe(Status.LOCAL_ONLY);
  });

  it(`git.loose-objects PASSes on a small repository (limit ${LOOSE_OBJECT_LIMIT})`, async () => {
    writeFileSync(join(repo, 'f.txt'), 'x');
    execFileSync('git', ['add', 'f.txt'], { cwd: repo });
    const results = await gitRun({ repoRoot: repo, homeDir: home });
    expect(byId(results, 'git.loose-objects')?.status).toBe(Status.PASS);
  });
});
