// Focused fixture tests for .githooks/pre-push. Each test invokes the real
// hook in a disposable repository and feeds Git's pre-push stdin contract.
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HOOK = resolve(process.cwd(), '.githooks/pre-push');
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf-8' }).trim();
}

function makeFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'pre-push-hook-'));
  tempDirs.push(dir);
  git(['init', '--quiet'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test'], dir);
  git(['config', 'commit.gpgsign', 'false'], dir);
  writeFileSync(join(dir, 'README.md'), '# Fixture\n');
  git(['add', '.'], dir);
  git(['commit', '--quiet', '-m', 'base'], dir);
  return { dir, base: git(['rev-parse', 'HEAD'], dir) };
}

function runHook({ cwd, localSha, remoteSha, env = {} }) {
  const stdin = `refs/heads/test ${localSha} refs/heads/test ${remoteSha}\n`;
  try {
    const output = execFileSync('bash', [HOOK], {
      cwd,
      input: stdin,
      encoding: 'utf-8',
      env: { ...process.env, ...env },
    });
    return { status: 0, output };
  } catch (error) {
    return {
      status: error.status ?? 1,
      output: `${error.stdout ?? ''}${error.stderr ?? ''}`,
    };
  }
}

describe('.githooks/pre-push', () => {
  it('skips local checks when HELM_SKIP_PREPUSH=1', () => {
    const { dir, base } = makeFixture();
    const result = runHook({
      cwd: dir,
      localSha: base,
      remoteSha: base,
      env: { HELM_SKIP_PREPUSH: '1' },
    });

    expect(result.status).toBe(0);
    expect(result.output).toContain('HELM_SKIP_PREPUSH=1');
    expect(result.output).toContain('CI still runs');
  });

  it('passes a clean pushed range without running project-wide checks', () => {
    const { dir, base } = makeFixture();
    writeFileSync(join(dir, 'README.md'), '# Fixture\n\nA clean change.\n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'clean change'], dir);
    const head = git(['rev-parse', 'HEAD'], dir);
    const result = runHook({ cwd: dir, localSha: head, remoteSha: base });

    expect(result.status).toBe(0);
    expect(result.output).toContain(`git diff --check OK (${base}..${head})`);
    expect(result.output).not.toContain('typecheck');
    expect(result.output).not.toContain('Review Gate');
  });

  it('blocks a pushed range containing trailing whitespace', () => {
    const { dir, base } = makeFixture();
    writeFileSync(join(dir, 'README.md'), '# Fixture  \n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'whitespace error'], dir);
    const head = git(['rev-parse', 'HEAD'], dir);
    const result = runHook({ cwd: dir, localSha: head, remoteSha: base });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain(`git diff --check FAILED (${base}..${head})`);
    expect(result.output).toContain('trailing whitespace');
  });

  it('runs gitleaks against each pushed commit range when available', () => {
    const { dir, base } = makeFixture();
    writeFileSync(join(dir, 'README.md'), '# Fixture\n\nA change.\n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'scan change'], dir);
    const head = git(['rev-parse', 'HEAD'], dir);

    const binDir = join(dir, 'bin');
    const logPath = join(dir, 'gitleaks-args.log');
    mkdirSync(binDir);
    const fakeGitleaks = join(binDir, 'gitleaks');
    writeFileSync(
      fakeGitleaks,
      '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$GITLEAKS_ARGS_LOG"\n'
    );
    chmodSync(fakeGitleaks, 0o755);
    const result = runHook({
      cwd: dir,
      localSha: head,
      remoteSha: base,
      env: {
        PATH: `${binDir}:${process.env.PATH}`,
        GITLEAKS_ARGS_LOG: logPath,
      },
    });

    expect(result.status).toBe(0);
    expect(result.output).toContain(`gitleaks OK (${base}..${head})`);
    const args = readFileSync(logPath, 'utf-8');
    expect(args).toContain('git\n');
    expect(args).toContain('--redact\n');
    expect(args).toContain(`--log-opts=${base}..${head}\n`);
  });

  it('fails when git cannot read the pushed commits, where gitleaks alone would report a clean scan', () => {
    const { dir, base } = makeFixture();
    const fakeBin = join(dir, 'fake-bin');
    mkdirSync(fakeBin);
    // gitleaks exits 0 after its own `git log` fails, so a stand-in that always exits 0 is the case to survive.
    writeFileSync(join(fakeBin, 'gitleaks'), '#!/bin/bash\nexit 0\n');
    writeFileSync(
      join(fakeBin, 'git'),
      `#!/bin/bash\n[ "$1" = rev-list ] && [ "$2" = --count ] && exit 128\nexec ${git(['--exec-path'], dir)}/git "$@"\n`,
    );
    chmodSync(join(fakeBin, 'gitleaks'), 0o755);
    chmodSync(join(fakeBin, 'git'), 0o755);
    writeFileSync(join(dir, 'next.md'), 'next\n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'next'], dir);

    const result = runHook({
      cwd: dir,
      localSha: git(['rev-parse', 'HEAD'], dir),
      remoteSha: base,
      env: { PATH: `${fakeBin}:${process.env.PATH}` },
    });
    expect(result.status).toBe(1);
    expect(result.output).toContain('gitleaks could not read');
  });

  it('checks only the branch’s own change after it merges main, not whitespace that is already on main', () => {
    const { dir, base } = makeFixture();
    // main moves on with a whitespace error of its own; the branch merges it in and adds a clean change.
    git(['checkout', '--quiet', '-b', 'feature'], dir);
    git(['checkout', '--quiet', '-'], dir);
    writeFileSync(join(dir, 'MAIN.md'), 'landed on main  \n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'main moves'], dir);
    const main = git(['rev-parse', 'HEAD'], dir);
    git(['update-ref', 'refs/remotes/origin/main', main], dir);
    git(['checkout', '--quiet', 'feature'], dir);
    git(['merge', '--quiet', '--no-edit', main], dir);
    writeFileSync(join(dir, 'README.md'), '# Fixture\n\nThe branch’s own clean change.\n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'feature change'], dir);
    const head = git(['rev-parse', 'HEAD'], dir);

    const clean = runHook({ cwd: dir, localSha: head, remoteSha: base });
    expect(clean.status).toBe(0);
    expect(clean.output).toContain(`git diff --check OK (${main}..${head})`);

    // The branch's own whitespace error is still caught.
    writeFileSync(join(dir, 'README.md'), '# Fixture  \n');
    git(['add', '.'], dir);
    git(['commit', '--quiet', '-m', 'own whitespace'], dir);
    const bad = runHook({ cwd: dir, localSha: git(['rev-parse', 'HEAD'], dir), remoteSha: base });
    expect(bad.status).not.toBe(0);
    expect(bad.output).toContain('trailing whitespace');
  });
});
