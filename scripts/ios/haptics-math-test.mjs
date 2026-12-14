#!/usr/bin/env node
/**
 * Runs the haptics mapping tests: compiles the HelmHapticsMath block of ios/App/App/HelmHapticsPlugin.swift (between
 * `// BEGIN HelmHapticsMath` and `// END HelmHapticsMath`) with ios/App/HapticsMathTests/main.swift for this Mac and runs
 * it. The Simulator cannot play a haptic, so what each kind maps to, how a message from the page reads and the
 * signature patterns' shape are what is tested here. Needs Xcode's swiftc (macOS); exits 0 when every test passes, 1 on
 * a failure, 2 when swiftc is missing.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const source = readFileSync(join(root, 'ios/App/App/HelmHapticsPlugin.swift'), 'utf8');
const begin = source.indexOf('// BEGIN HelmHapticsMath');
const end = source.indexOf('// END HelmHapticsMath');
if (begin < 0 || end < begin) {
  console.error('haptics math: BEGIN/END HelmHapticsMath markers not found in HelmHapticsPlugin.swift');
  process.exit(1);
}
const which = spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf8' });
if (which.status !== 0) {
  console.error('haptics math: swiftc not found (needs Xcode on macOS)');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'helm-haptics-math-'));
try {
  writeFileSync(join(dir, 'HelmHapticsMath.swift'), `import Foundation\n\n${source.slice(begin, end)}`);
  const binary = join(dir, 'haptics-math');
  execFileSync('xcrun', ['swiftc', '-O', '-o', binary, join(dir, 'HelmHapticsMath.swift'), join(root, 'ios/App/HapticsMathTests/main.swift')], { stdio: 'inherit' });
  const run = spawnSync(binary, [], { stdio: 'inherit' });
  process.exitCode = run.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
