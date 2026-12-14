#!/usr/bin/env node
/**
 * Runs the launch overlay's maths tests: compiles the HelmLaunchMath block of ios/App/App/CapacitorView.swift (between
 * `// BEGIN HelmLaunchMath` and `// END HelmLaunchMath`) with ios/App/LaunchMathTests/main.swift for this Mac and runs
 * it. Needs Xcode's swiftc (macOS); exits 0 when every test passes, 1 on a failure, 2 when swiftc is missing.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const source = readFileSync(join(root, 'ios/App/App/CapacitorView.swift'), 'utf8');
const begin = source.indexOf('// BEGIN HelmLaunchMath');
const end = source.indexOf('// END HelmLaunchMath');
if (begin < 0 || end < begin) {
  console.error('launch math: BEGIN/END HelmLaunchMath markers not found in CapacitorView.swift');
  process.exit(1);
}
const which = spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf8' });
if (which.status !== 0) {
  console.error('launch math: swiftc not found (needs Xcode on macOS)');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'helm-launch-math-'));
try {
  writeFileSync(join(dir, 'HelmLaunchMath.swift'), `import CoreGraphics\nimport Foundation\n\n${source.slice(begin, end)}`);
  const binary = join(dir, 'launch-math');
  execFileSync('xcrun', ['swiftc', '-O', '-o', binary, join(dir, 'HelmLaunchMath.swift'), join(root, 'ios/App/LaunchMathTests/main.swift')], { stdio: 'inherit' });
  const run = spawnSync(binary, [], { stdio: 'inherit' });
  process.exitCode = run.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
