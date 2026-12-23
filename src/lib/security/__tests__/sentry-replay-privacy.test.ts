// =============================================================================
// Session Replay privacy — pinned by reading source text rather than booting
// the SDK (the same approach analytics-csp-hosts.test.ts and
// sentry-application-key.test.ts already use for next.config.mjs). This repo
// handles recruiting + roster data, so a silent narrowing of any of these
// options is a real PII leak, not a cosmetic regression.
// =============================================================================

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const instrumentationClient = readFileSync(join(ROOT, 'src/instrumentation-client.ts'), 'utf8');

// The recorder moved out of the first files on 2026-12-22 (ALL-C11): its options live beside it.
const recorder = readFileSync(join(ROOT, 'src/lib/observability/replay-recorder.ts'), 'utf8');

/** The replayIntegration({...}) call's option block, as raw text. */
function replayOptionsBlock(): string {
  const start = recorder.indexOf('replayIntegration({');
  expect(start, 'replayIntegration({...}) call present').toBeGreaterThan(-1);
  const end = recorder.indexOf('})', start);
  return recorder.slice(start, end);
}

describe('Session Replay privacy options', () => {
  it('masks all text', () => {
    expect(replayOptionsBlock()).toMatch(/maskAllText:\s*true/);
  });

  it('masks all input values', () => {
    expect(replayOptionsBlock()).toMatch(/maskAllInputs:\s*true/);
  });

  it('keeps blockAllMedia: false as a deliberate, documented choice', () => {
    expect(replayOptionsBlock()).toMatch(/blockAllMedia:\s*false/);
  });

  it('masks roster/recruiting containers by the shared data-sentry-mask selector', () => {
    expect(replayOptionsBlock()).toMatch(/mask:\s*\[\s*'\[data-sentry-mask\]'\s*\]/);
  });

  it('never sets networkDetailAllowUrls — Replay must never capture request/response bodies or headers', () => {
    expect(replayOptionsBlock()).not.toContain('networkDetailAllowUrls');
    expect(replayOptionsBlock()).not.toContain('networkRequestHeaders');
    expect(replayOptionsBlock()).not.toContain('networkResponseHeaders');
  });

  it('replay is gated to production only (skipped in dev — DOM-mutation recording overhead), and never in the iOS app', () => {
    // 2026-12-13 (App Store 5.1.2): the iOS app's web view loads no recorder either (native-app-replay.test.ts).
    expect(instrumentationClient).toContain("if (typeof window !== 'undefined' && !isDev && !nativeAppShell) recordOncePageIsUp(recordings.arrived);");
  });

  it('the recorder is created in one place only, with these options', () => {
    const makers = execFileSync('git', ['grep', '-l', '--untracked', 'replayIntegration(', '--', 'src/*.ts', 'src/*.tsx', ':!*__tests__*', ':!src/test'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
    expect(makers).toEqual(['src/lib/observability/replay-recorder.ts']);
  });
});

// Fairway's roster and recruit cards carried `data-sentry-mask` on top of maskAllText; they were retired with Fairway
// (2026-11-14). Clubhouse's cards rely on maskAllText and maskAllInputs above.
