import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings › Preferences › This device: One-key shortcuts (#2874, WCAG 2.1.4). On the desk, where the command layer runs,
 * a switch for the same device preference as the switch at the top of the Keyboard shortcuts sheet.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ getFeedback: () => undefined, addBreadcrumb: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

import { ToastProvider } from '../ui/Toast';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { SettingsView } from '../screens/settings/SettingsView';
import type { ChDevice, ChSettingsWrites } from '../screens/settings/model';
import { coachData } from '../preview/fixtures-settings';
import { CH_ONE_KEY_STORAGE_KEY, readOneKey, resetOneKey, setOneKey } from '../shell/command/one-key';
import { asCommandDesk } from './command-desk';
import './dialog-polyfill';

const ok = () => Promise.resolve({ success: true });
const writes = (): ChSettingsWrites =>
  new Proxy({ refresh: vi.fn() } as unknown as ChSettingsWrites, { get: (t, k) => (k in t ? t[k as keyof ChSettingsWrites] : vi.fn(ok)) });
const device: ChDevice = { native: false, push: { status: 'unsubscribed', pending: false, subscribe: vi.fn(), unsubscribe: vi.fn() } as unknown as ChDevice['push'] };

function show() {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <SettingsView data={coachData()} writes={writes()} device={device} initialSection="preferences" onDeleted={vi.fn()} />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
}

let restore: () => void = () => {};
beforeEach(() => {
  window.localStorage.removeItem(CH_ONE_KEY_STORAGE_KEY);
  resetOneKey();
});
afterEach(() => {
  cleanup();
  restore();
  restore = () => {};
});

describe('#2874 Settings › Preferences › One-key shortcuts', () => {
  it('on the desk, a switch, on by default, with the keys it covers; off writes the device preference the shell reads', () => {
    restore = asCommandDesk();
    show();
    const toggle = screen.getByRole('switch', { name: 'One-key shortcuts' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    const row = toggle.closest('.ch-set-row')!;
    // jsdom is not an Apple platform, so the modifier reads Ctrl (⌘ on a Mac).
    expect(row.textContent).toContain('G, /, ?, and page letters such as N and T. Off leaves Ctrl shortcuts working.');
    act(() => void fireEvent.click(toggle));
    expect(toggle.checked).toBe(false);
    expect(readOneKey()).toBe(false);
    expect(window.localStorage.getItem(CH_ONE_KEY_STORAGE_KEY)).toBe('off');
    // The sheet's switch (or another tab) turning it back on redraws this one.
    act(() => setOneKey(true));
    expect(toggle.checked).toBe(true);
  });

  it('is not offered where the command layer is off (the phone layout, a device without a hovering pointer)', () => {
    show();
    expect(screen.queryByRole('switch', { name: 'One-key shortcuts' })).toBeNull();
  });
});
