/** The push listeners at launch: the token is asked for only once someone is listening for it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  order: [] as string[],
  granted: 'granted',
  register: vi.fn(),
}));

vi.mock('@/app/golf/actions/push-notifications', () => ({ registerDeviceToken: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => true }));
vi.mock('@/lib/native-haptics', () => ({ fwHaptic: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'ios', isPluginAvailable: () => true } }));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    // A real bridge attaches a listener a moment after it is asked to.
    addListener: async (name: string) => {
      await new Promise((r) => setTimeout(r, 5));
      m.order.push(name);
    },
    checkPermissions: async () => ({ receive: m.granted }),
    register: async () => {
      m.order.push('register');
      m.register();
    },
  },
}));

describe('initPushListeners', () => {
  beforeEach(() => {
    m.order.length = 0;
    m.granted = 'granted';
    vi.clearAllMocks();
  });

  it('asks for the token after the registration listener is attached', async () => {
    const { initPushListeners } = await import('@/lib/utils/push-registration');
    await initPushListeners();
    expect(m.register).toHaveBeenCalledTimes(1);
    expect(m.order.indexOf('registration')).toBeGreaterThanOrEqual(0);
    expect(m.order.indexOf('registration')).toBeLessThan(m.order.indexOf('register'));
  });

  it('never asks when permission was not given', async () => {
    m.granted = 'prompt';
    const { initPushListeners } = await import('@/lib/utils/push-registration');
    await initPushListeners();
    expect(m.register).not.toHaveBeenCalled();
  });
});
