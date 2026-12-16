/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
vi.mock('@/lib/utils/haptics-pref', () => ({ areHapticsEnabled: () => true, areSignatureHapticsEnabled: () => true }));

import { __resetHapticsForTests, CH_HAPTIC_COALESCE_MS, CH_SCRUB_HOLD_MS, haptic } from '../../lib/haptics';
import { Slider } from '../Slider';

/**
 * A scrub that never ends (haptics review, Dec 2026): a slider that unmounts with a finger still on its thumb (a sheet
 * closing under it) never sees its pointerup, so `hapticScrub('end')` never comes. The scrub's hold is bounded in time,
 * so the rest of the app's selection ticks come back instead of staying silent until the next scrub.
 */
beforeEach(() => {
  vi.useFakeTimers();
  __resetHapticsForTests();
  for (const fn of Object.values(bridge)) fn.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Slider scrub, unmounted mid-drag', () => {
  it('a select elsewhere plays again once the hold lapses', async () => {
    const view = render(<Slider label="Distance" value={5} min={0} max={10} step={1} onChange={() => {}} />);
    fireEvent.pointerDown(screen.getByRole('slider'));
    expect(bridge.selectionStart).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(bridge.selectionEnd).not.toHaveBeenCalled();

    haptic('select');
    await vi.advanceTimersByTimeAsync(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerSelectionHaptic).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CH_SCRUB_HOLD_MS);
    haptic('select');
    await vi.advanceTimersByTimeAsync(CH_HAPTIC_COALESCE_MS);
    expect(bridge.triggerSelectionHaptic).toHaveBeenCalledTimes(1);
  });
});
