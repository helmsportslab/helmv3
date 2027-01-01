import { coachData } from '../../../preview/fixtures-settings';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CH_SETTLE_KEY, chSettleMode } from '../../../lib/motion';
import { CH_MOTION_LAB_KEY, SETTLE_OPTIONS, useMotionLab } from '../motion-lab';

vi.mock('@/lib/golf/theme', () => ({ useGolfTheme: () => ({ theme: 'system', setTheme: vi.fn() }) }));
vi.mock('../hooks', () => ({
  useDevicePrefs: () => ({ animations: true, setAnimations: vi.fn(), distance: 'yards', setDistance: vi.fn(), clock: '12', setClock: vi.fn(), oneKey: true, setOneKey: vi.fn(), haptics: true, setHaptics: vi.fn() }),
}));

import { PreferencesPhone } from '../phone/PreferencesPhone';

const at = (search: string) => window.history.replaceState(null, '', `/golf/settings${search}`);
const device = { native: false, push: {} } as never;

beforeEach(() => {
  window.localStorage.clear();
  at('');
});
afterEach(() => cleanup());

/** Task 11 (motion audit 2026-12-03): a testing row picks the gesture settle curve on this device only. */
describe('the motion lab toggle', () => {
  it('is hidden on an ordinary device', () => {
    render(<PreferencesPhone data={coachData()} device={device} />);
    expect(screen.queryByText('Gesture curve (testing)')).toBeNull();
  });

  it('?chMotionLab=1 opts the device in; ?chMotionLab=0 opts it out', () => {
    at('?chMotionLab=1');
    const on = renderHook(() => useMotionLab());
    expect(on.result.current.shown).toBe(true);
    expect(window.localStorage.getItem(CH_MOTION_LAB_KEY)).toBe('1');
    on.unmount();
    at('?chMotionLab=0');
    expect(renderHook(() => useMotionLab()).result.current.shown).toBe(false);
  });

  it('offers Auto, Spring and iOS curve, and writes auto, linear or cubic where chSettleMode reads it', () => {
    expect(SETTLE_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ['auto', 'Auto'],
      ['linear', 'Spring'],
      ['cubic', 'iOS curve'],
    ]);
    window.localStorage.setItem(CH_MOTION_LAB_KEY, '1');
    const { result } = renderHook(() => useMotionLab());
    expect(result.current.pick).toBe('auto');
    act(() => result.current.setPick('cubic'));
    expect(window.localStorage.getItem(CH_SETTLE_KEY)).toBe('cubic');
    expect(chSettleMode()).toBe('cubic');
    act(() => result.current.setPick('linear'));
    expect(chSettleMode()).toBe('linear');
    act(() => result.current.setPick('auto'));
    expect(window.localStorage.getItem(CH_SETTLE_KEY)).toBe('auto');
    expect(result.current.pick).toBe('auto');
  });

  it('a device that already picked a curve shows the row with that pick', () => {
    window.localStorage.setItem(CH_SETTLE_KEY, 'linear');
    render(<PreferencesPhone data={coachData()} device={device} />);
    expect(screen.getByText('Gesture curve (testing)')).toBeTruthy();
  });
});
