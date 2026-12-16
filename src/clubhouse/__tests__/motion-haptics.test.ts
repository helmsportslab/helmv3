/**
 * @vitest-environment jsdom
 */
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
const prefs = vi.hoisted(() => ({ on: true, signatures: true }));
vi.mock('@/lib/utils/capacitor', () => bridge);
vi.mock('@/lib/utils/haptics-pref', () => ({ areHapticsEnabled: () => prefs.on, areSignatureHapticsEnabled: () => prefs.signatures }));

import { hapticPrepare } from '../lib/haptic-prepare';
import { __resetHapticsForTests, CH_HAPTIC_COALESCE_MS, CH_HAPTIC_REPEAT_MS, CH_HAPTICS, haptic, hapticScrub } from '../lib/haptics';
import { holedHaptic } from '../lib/haptic-moments';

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
  prefs.on = true;
  prefs.signatures = true;
});

afterEach(() => {
  vi.useRealTimers();
  delete (window as { webkit?: unknown }).webkit;
  delete (window as { __helmHaptics?: unknown }).__helmHaptics;
});

/** Let one frame window close (and the outcome repeat guard lapse), then let the bridge's promise run. */
async function settle(ms = CH_HAPTIC_REPEAT_MS + CH_HAPTIC_COALESCE_MS) {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('the haptic map', () => {
  it('thirteen kinds, each on one native feedback (haptics v2), with the stand-in an older binary plays', () => {
    expect(Object.fromEntries(Object.entries(CH_HAPTICS).map(([k, v]) => [k, [v.native, v.legacy]]))).toEqual({
      select: ['selection', 'selection'],
      press: ['light', 'light'],
      commit: ['medium', 'medium'],
      threshold: ['rigid 0.75', 'light'],
      lift: ['heavy 0.6', 'light'],
      snap: ['rigid 0.5', 'light'],
      settle: ['soft 0.8', 'medium'],
      success: ['success', 'success'],
      warning: ['warning', 'warning'],
      error: ['error', 'error'],
      holed: ['signature holed', 'success'],
      posted: ['signature posted', 'success'],
      holedUnder: ['signature holedUnder', 'success'],
    });
  });

  it('haptic() plays the mapped feedback and nothing else (an older binary: @capacitor/haptics)', async () => {
    const impacts = ['press', 'commit', 'threshold', 'lift', 'snap', 'settle', 'success', 'warning', 'error'] as const;
    for (const kind of impacts) {
      haptic(kind);
      await settle();
      expect(bridge.triggerHaptic).toHaveBeenLastCalledWith(CH_HAPTICS[kind].legacy);
    }
    haptic('select');
    await settle();
    expect(bridge.triggerSelectionHaptic).toHaveBeenCalledTimes(1);
    expect(bridge.triggerHaptic).toHaveBeenCalledTimes(impacts.length);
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
      .filter(({ src }) => /@capacitor\/haptics|native\/helm-haptics|helmHaptic|\b(?:triggerHaptic|triggerSelectionHaptic|selectionStart|selectionChanged|selectionEnd|impactAsync|Haptics\.impact|postHapticV2)\b/.test(src))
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

  // Haptics v2 (plan §4.2.1) changed this on purpose: the window used to hold every kind 30 ms; now only an outcome
  // waits it out, and a touch-coupled kind plays at once (AX-C: a haptic late on the touch loses its cause).
  it('an outcome plays when the window closes, never before', async () => {
    haptic('success');
    await vi.advanceTimersByTimeAsync(CH_HAPTIC_COALESCE_MS - 1);
    expect(bridge.triggerHaptic).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(bridge.triggerHaptic).toHaveBeenCalledWith('success');
  });

  it('a touch-coupled kind plays at once, with no timer (the end of the task that asked for it)', async () => {
    for (const kind of ['press', 'commit', 'threshold', 'lift', 'snap', 'settle'] as const) {
      __resetHapticsForTests();
      bridge.triggerHaptic.mockClear();
      haptic(kind);
      expect(bridge.triggerHaptic).not.toHaveBeenCalled();
      await Promise.resolve();
      expect(bridge.triggerHaptic).toHaveBeenCalledWith(CH_HAPTICS[kind].legacy);
    }
  });

  it('after a touch kind plays, an equal or weaker one within the window is dropped; a stronger one plays', async () => {
    haptic('commit');
    await vi.advanceTimersByTimeAsync(5);
    haptic('press');
    haptic('settle');
    await vi.advanceTimersByTimeAsync(5);
    expect(bridge.triggerHaptic.mock.calls).toEqual([['medium']]);
    haptic('success');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic.mock.calls).toEqual([['medium'], ['success']]);
    await settle(CH_HAPTIC_COALESCE_MS);
    haptic('press');
    await vi.advanceTimersByTimeAsync(1);
    expect(bridge.triggerHaptic).toHaveBeenLastCalledWith('light');
  });

  it('while an outcome waits its window, a touch kind joins it: the moment plays once', async () => {
    haptic('error');
    await vi.advanceTimersByTimeAsync(5);
    haptic('lift');
    await settle(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerHaptic.mock.calls).toEqual([['error']]);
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

describe('haptics v2: the native handler (plan §4.2), and the fallback to an older binary', () => {
  function installV2() {
    const postMessage = vi.fn();
    (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { helmHaptic: { postMessage } } };
    return postMessage;
  }

  it('with the handler, each haptic is one message to native and nothing goes through @capacitor/haptics', async () => {
    const post = installV2();
    haptic('threshold');
    await settle();
    haptic('select');
    await settle();
    haptic('success');
    await settle();
    expect(post.mock.calls).toEqual([[{ k: 'threshold' }], [{ k: 'select' }], [{ k: 'success' }]]);
    for (const fn of [bridge.triggerHaptic, bridge.triggerSelectionHaptic]) expect(fn).not.toHaveBeenCalled();
  });

  it('without the handler (an older App Store build), the same calls take the plugin path', async () => {
    haptic('threshold');
    await settle();
    expect(bridge.triggerHaptic).toHaveBeenCalledWith('light');
  });

  it('a handler that throws falls back to the plugin, so the moment still plays', async () => {
    const post = installV2();
    post.mockImplementation(() => {
      throw new Error('gone');
    });
    haptic('commit');
    await settle();
    expect(bridge.triggerHaptic).toHaveBeenCalledWith('medium');
  });

  it('a prepare (lib/haptic-prepare.ts) reaches native as { p }, plays nothing, and honours the switch', async () => {
    const post = installV2();
    hapticPrepare('lift');
    expect(post).toHaveBeenLastCalledWith({ p: 'lift' });
    prefs.on = false;
    hapticPrepare('press');
    expect(post).toHaveBeenCalledTimes(1);
    hapticPrepare('bogus' as never);
    expect(post).toHaveBeenCalledTimes(1);
    await settle();
    expect(bridge.triggerHaptic).not.toHaveBeenCalled();
  });

  it('a prepare on an older binary does nothing at all', () => {
    hapticPrepare('lift');
    for (const fn of Object.values(bridge)) if (fn !== bridge.isNativeApp) expect(fn).not.toHaveBeenCalled();
  });

  it('a scrub posts its phases to the kept selection generator, still at most 12 detents a second', async () => {
    const post = installV2();
    hapticScrub('start');
    for (let i = 0; i < 10; i++) {
      hapticScrub('step');
      await vi.advanceTimersByTimeAsync(10);
    }
    hapticScrub('end');
    expect(post.mock.calls).toEqual([[{ s: 'start' }], [{ s: 'step' }], [{ s: 'step' }], [{ s: 'end' }]]);
    expect(bridge.selectionChanged).not.toHaveBeenCalled();
  });

  it('the in-app switch changing is mirrored to native ({ on }) for the haptics native plays itself', () => {
    const post = installV2();
    window.dispatchEvent(new CustomEvent('helm:haptics-switch', { detail: false }));
    window.dispatchEvent(new CustomEvent('helm:haptics-switch', { detail: true }));
    expect(post.mock.calls).toEqual([[{ on: false }], [{ on: true }]]);
  });

  it('the switch off silences v2 as well', async () => {
    const post = installV2();
    prefs.on = false;
    haptic('success');
    hapticScrub('step');
    await settle();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('signatures (holed, posted): on by default, a device can switch them off', () => {
  it('switched off, a signature moment plays the stock success, on either binary', async () => {
    prefs.signatures = false;
    haptic('holed');
    await settle();
    expect(bridge.triggerHaptic).toHaveBeenLastCalledWith('success');
    const post = vi.fn();
    (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { helmHaptic: { postMessage: post } } };
    haptic('posted');
    await settle();
    expect(post).toHaveBeenLastCalledWith({ k: 'success' });
    hapticPrepare('posted');
    expect(post).toHaveBeenLastCalledWith({ p: 'success' });
  });

  it('on, haptics v2 plays the signature itself; an older binary still plays success', async () => {
    prefs.signatures = true;
    haptic('holed');
    await settle();
    expect(bridge.triggerHaptic).toHaveBeenLastCalledWith('success');
    const post = vi.fn();
    (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { helmHaptic: { postMessage: post } } };
    haptic('posted');
    await settle();
    expect(post).toHaveBeenLastCalledWith({ k: 'posted' });
  });

  it('a signature is an outcome: it waits the window and outranks a success in it', async () => {
    prefs.signatures = true;
    const post = vi.fn();
    (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { helmHaptic: { postMessage: post } } };
    haptic('success');
    haptic('holed');
    await vi.advanceTimersByTimeAsync(CH_HAPTIC_COALESCE_MS - 1);
    expect(post).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(post.mock.calls).toEqual([[{ k: 'holed' }]]);
  });
});

describe('holedUnder: a hole finished under par (native premium pass, 2026-12-16)', () => {
  const v2 = () => {
    const post = vi.fn();
    (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { helmHaptic: { postMessage: post } } };
    return post;
  };

  it('chosen by the score against par: a birdie or better, never a judgement of a bad hole', () => {
    expect(holedHaptic(3, 4)).toBe('holedUnder');
    expect(holedHaptic(1, 3)).toBe('holedUnder');
    expect(holedHaptic(4, 4)).toBe('holed');
    expect(holedHaptic(7, 4)).toBe('holed');
    expect(holedHaptic(3, null)).toBe('holed');
    expect(holedHaptic(3, undefined)).toBe('holed');
  });

  it('a binary that announces it plays it', async () => {
    const post = v2();
    (window as unknown as { __helmHaptics: unknown }).__helmHaptics = { kinds: ['holed', 'holedUnder', 'posted', 'success'] };
    haptic('holedUnder');
    await settle();
    expect(post).toHaveBeenLastCalledWith({ k: 'holedUnder' });
    hapticPrepare('holedUnder');
    expect(post).toHaveBeenLastCalledWith({ p: 'holedUnder' });
  });

  it('a haptics v2 binary from before it (no list) gets holed, never silence', async () => {
    const post = v2();
    haptic('holedUnder');
    await settle();
    expect(post).toHaveBeenLastCalledWith({ k: 'holed' });
  });

  it('signatures off: success, like every signature; an older binary: success', async () => {
    haptic('holedUnder');
    await settle();
    expect(bridge.triggerHaptic).toHaveBeenLastCalledWith('success');
    prefs.signatures = false;
    const post = v2();
    (window as unknown as { __helmHaptics: unknown }).__helmHaptics = { kinds: ['holedUnder'] };
    haptic('holedUnder');
    await settle();
    expect(post).toHaveBeenLastCalledWith({ k: 'success' });
  });
});
