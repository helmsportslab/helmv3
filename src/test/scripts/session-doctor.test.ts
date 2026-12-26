// The iPhone tool check at session start speaks up only for iPhone work. Until
// 2026-12-22 it ran in every session: 4 seconds, and a "last verify: FAIL" from
// another branch that read like a fault.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const HOOK = resolve(__dirname, '../../../tools/ios/claude/hooks/session-doctor.sh');

let root: string;
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=T', ...args], { cwd: root, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (path: string, text: string) => {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), text);
};
const run = () =>
  execFileSync('bash', [HOOK], { cwd: root, encoding: 'utf-8', env: { ...process.env, CLAUDE_PROJECT_DIR: root, HELM_DOCTOR_UNAME: 'Darwin' } });

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'helm-ios-doctor-')));
  git('init', '-q', '-b', 'main');
  write('tools/ios/bin/helm-ios', '#!/bin/sh\necho "ios doctor: ok"\n');
  chmodSync(join(root, 'tools/ios/bin/helm-ios'), 0o755);
  write('.gitignore', '.helm/\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('session-doctor.sh', () => {
  it('says nothing on a branch that has nothing to do with the iPhone app', () => {
    git('checkout', '-q', '-b', 'agent/calendar-scenarios');
    write('src/a.ts', 'export {};\n');
    expect(run()).toBe('');
  });

  it('runs on a branch named for iPhone work', () => {
    git('checkout', '-q', '-b', 'agent/ios-native-premium');
    expect(run()).toContain('ios doctor: ok');
  });

  it('runs when a changed or a committed file belongs to the iPhone app', () => {
    git('checkout', '-q', '-b', 'agent/x');
    write('ios/App/A.swift', '// a\n');
    expect(run()).toContain('ios doctor: ok');
    git('add', '-A');
    git('commit', '-qm', 'swift');
    expect(run()).toContain('ios doctor: ok');
  });

  it('repeats a verify result only for the commit it ran on', () => {
    git('checkout', '-q', '-b', 'agent/ios-x');
    write('.helm/ios/verify.json', JSON.stringify({ passed: false, sha: '0123456', finished: '2026-12-12' }));
    expect(run()).not.toContain('last verify');
    write('.helm/ios/verify.json', JSON.stringify({ passed: true, sha: git('rev-parse', '--short', 'HEAD'), finished: '2026-12-22' }));
    expect(run()).toContain('last verify: pass');
  });
});
