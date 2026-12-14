import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({
  isNativeApp: vi.fn(() => true),
  triggerHaptic: vi.fn(async () => {}),
  triggerSelectionHaptic: vi.fn(async () => {}),
  selectionStart: vi.fn(async () => {}),
  selectionChanged: vi.fn(async () => {}),
  selectionEnd: vi.fn(async () => {}),
}));
vi.mock('@/lib/utils/capacitor', () => bridge);
vi.mock('@/lib/utils/haptics-pref', () => ({ areHapticsEnabled: () => true }));

import { __resetHapticsForTests, CH_HAPTIC_COALESCE_MS, CH_HAPTIC_REPEAT_MS, CH_HAPTICS, haptic, hapticScrub } from '../lib/haptics';

/**
 * The haptic map (motion audit 2026-12-03, doctrine edit 5; `.claude/rules/clubhouse.md`): selection for a picker,
 * segment or scrub; light (`press`) for a threshold crossing or a drag pick-up; medium (`commit`) for a drag-drop
 * commit; success, warning and error for a write that landed, a confirmed destructive action and a rejected one. A bare
 * impact is banned: only lib/haptics.ts reaches the native bridge.
 */
const ROOT = process.cwd();
const HAPTICS = 'src/clubhouse/lib/haptics.ts';

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name))) : /\.(?:ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  __resetHapticsForTests();
  for (const fn of Object.values(bridge)) fn.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Let one frame window close (and the outcome repeat guard lapse), then let the bridge's promise run. */
async function settle(ms = CH_HAPTIC_REPEAT_MS + CH_HAPTIC_COALESCE_MS) {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('the haptic map', () => {
  it('six kinds, each on one native feedback', () => {
    expect(Object.fromEntries(Object.entries(CH_HAPTICS).map(([k, v]) => [k, v.native]))).toEqual({
      select: 'selection',
      press: 'light',
      commit: 'medium',
      success: 'success',
      warning: 'warning',
      error: 'error',
    });
  });

  it('haptic() plays the mapped feedback and nothing else', async () => {
    for (const kind of ['press', 'commit', 'success', 'warning', 'error'] as const) {
      haptic(kind);
      await settle();
      expect(bridge.triggerHaptic).toHaveBeenLastCalledWith(CH_HAPTICS[kind].native);
    }
    haptic('select');
    await settle();
    expect(bridge.triggerSelectionHaptic).toHaveBeenCalledTimes(1);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(5);
    expect(bridge.triggerHaptic).not.toHaveBeenCalledWith('heavy');
  });

  it('a kind outside the map plays nothing (a bare impact cannot slip through at runtime either)', async () => {
    haptic('impact' as never);
    haptic('heavy' as never);
    await settle();
    expect(bridge.triggerHaptic).not.toHaveBeenCalled();
  });

  it('nothing in Clubhouse but lib/haptics.ts reaches the native haptics bridge', () => {
    const offenders = files(join(ROOT, 'src/clubhouse'))
      .map((path) => ({ file: relative(ROOT, path), src: readFileSync(path, 'utf8') }))
      .filter(({ file }) => file !== HAPTICS)
      .filter(({ src }) => /@capacitor\/haptics|\b(?:triggerHaptic|triggerSelectionHaptic|selectionStart|selectionChanged|selectionEnd|impactAsync|Haptics\.impact)\b/.test(src))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });
});

describe('one haptic per moment (haptics pass 2026-12-13)', () => {
  it('kinds asked for within one frame window play once, as the strongest', async () => {
    haptic('press');
    haptic('select');
    haptic('success');
    haptic('press');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(1);
    expect(bridge.triggerHaptic).toHaveBeenCalledWith('success');
    expect(bridge.triggerSelectionHaptic).not.toHaveBeenCalled();
  });

  it('an error outranks a warning, a warning a success, a commit a press, a press a tick', async () => {
    const pairs: [Parameters<typeof haptic>[0], Parameters<typeof haptic>[0], string][] = [
      ['warning', 'error', 'error'],
      ['success', 'warning', 'warning'],
      ['press', 'commit', 'medium'],
      ['select', 'press', 'light'],
    ];
    for (const [a, b, played] of pairs) {
      bridge.triggerHaptic.mockClear();
      haptic(b);
      haptic(a);
      await settle();
      expect(bridge.triggerHaptic).toHaveBeenCalledTimes(1);
      expect(bridge.triggerHaptic).toHaveBeenCalledWith(played);
    }
  });

  it('nothing plays before the window closes', async () => {
    haptic('press');
    await vi.advanceTimersByTimeAsync(CH_HAPTIC_COALESCE_MS - 1);
    expect(bridge.triggerHaptic).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(bridge.triggerHaptic).toHaveBeenCalledWith('light');
  });

  it('kinds in separate windows each play', async () => {
    haptic('press');
    await settle(CH_HAPTIC_COALESCE_MS);
    haptic('press');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(2);
  });

  it('an identical outcome within 150 ms is dropped; a different one or a later one plays', async () => {
    haptic('success');
    await settle(CH_HAPTIC_COALESCE_MS);
    haptic('success');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(1);
    haptic('error');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(2);
    await settle(CH_HAPTIC_REPEAT_MS);
    haptic('error');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(3);
  });

  it('a one-shot selection tick is silent while a scrub plays its own detents', async () => {
    hapticScrub('start');
    haptic('select');
    await settle();
    expect(bridge.triggerSelectionHaptic).not.toHaveBeenCalled();
    hapticScrub('end');
    haptic('select');
    await settle();
    expect(bridge.triggerSelectionHaptic).toHaveBeenCalledTimes(1);
  });

  it('a scrub ticks at most 12 times a second (83 ms apart)', async () => {
    hapticScrub('start');
    for (let i = 0; i < 10; i++) {
      hapticScrub('step');
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(bridge.selectionChanged).toHaveBeenCalledTimes(2);
    hapticScrub('end');
  });
});
