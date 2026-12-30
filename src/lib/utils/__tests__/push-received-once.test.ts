// @vitest-environment jsdom
/**
 * APP-C22 (app-store-28): a push that arrives with the app open is shown once. The phone draws the banner
 * (capacitor.config.ts presentationOptions, AppDelegate willPresent), so the page adds no notice of its own.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listeners = vi.hoisted(() => new Map<string, (payload: unknown) => void>());
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: () => true } }));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    addListener: vi.fn(async (name: string, fn: (payload: unknown) => void) => {
      listeners.set(name, fn);
      return { remove: vi.fn() };
    }),
    checkPermissions: vi.fn(async () => ({ receive: 'granted' })),
    register: vi.fn(async () => undefined),
  },
}));
vi.mock('@capacitor/browser', () => ({ Browser: {} }));
vi.mock('@capacitor/haptics', () => ({ Haptics: { impact: vi.fn(async () => undefined), selectionChanged: vi.fn(async () => undefined) }, ImpactStyle: {}, NotificationType: {} }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: {}, Style: {} }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: {} }));
vi.mock('@/app/golf/actions/push-notifications', () => ({ registerDeviceToken: vi.fn() }));

import config from '../../../../capacitor.config';
import { initPushListeners } from '@/lib/utils/push-registration';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

beforeEach(() => listeners.clear());

describe('a push while the app is open', () => {
  it('is shown by the phone', () => {
    const shown = (config.plugins?.PushNotifications as { presentationOptions: string[] }).presentationOptions;
    expect(shown).toContain('banner');
    expect(source('ios/App/App/AppDelegate.swift')).toMatch(/completionHandler\(\[\.banner/);
  });

  it('raises nothing on the page', async () => {
    const dispatched = vi.spyOn(window, 'dispatchEvent');
    await initPushListeners();
    await vi.waitFor(() => expect(listeners.has('pushNotificationActionPerformed')).toBe(true));
    listeners.get('pushNotificationReceived')?.({ title: 'Practice moved', body: 'Now 4:30 PM', data: { url: '/golf/calendar' } });
    expect(dispatched).not.toHaveBeenCalled();
    dispatched.mockRestore();
  });

  it('the app’s shell raises no notice for one either', () => {
    expect(source('src/components/providers/CapacitorProvider.tsx')).not.toMatch(/fairwayToast|PUSH_RECEIVED_EVENT/);
  });
});
