/**
 * Whose pushes a phone shows. Only the app's own sign-out turned a push address off: any other way out (an idle
 * sign-out, an expired session, another product's button) left the last person's pushes coming to a shared phone, and
 * the next person's sign-in never moved the address to them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  granted: 'granted',
  onToken: null as ((token: { value: string }) => Promise<void>) | null,
  calls: [] as string[],
  registerDeviceToken: vi.fn(),
  failUnregister: false,
  answers: true,
}));

vi.mock('@/app/golf/actions/push-notifications', () => ({
  registerDeviceToken: m.registerDeviceToken,
  unregisterDeviceToken: vi.fn(async () => ({ success: true })),
}));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => true }));
vi.mock('@/lib/native-haptics', () => ({ fwHaptic: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'ios', isPluginAvailable: () => true } }));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    addListener: async (name: string, fn: never) => {
      if (name === 'registration') m.onToken = fn;
    },
    checkPermissions: async () => ({ receive: m.granted }),
    register: async () => {
      m.calls.push('register');
      if (m.answers) await m.onToken?.({ value: 'phone' });
    },
    unregister: async () => {
      if (m.failUnregister) throw new Error('no plugin');
      m.calls.push('unregister');
    },
  },
}));

/** Fresh module per test: the address and its owner are module state. */
async function launch() {
  vi.resetModules();
  return import('@/lib/utils/push-registration');
}

describe('setPushOwner', () => {
  beforeEach(() => {
    m.granted = 'granted';
    m.onToken = null;
    m.calls.length = 0;
    m.failUnregister = false;
    m.answers = true;
    m.registerDeviceToken.mockReset().mockResolvedValue({ success: true });
  });

  it('stops this phone’s pushes when nobody is signed in any more', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    await mod.setPushOwner(null);
    expect(m.calls).toEqual(['register', 'unregister']);
  });

  it('starts them again for the next person who signs in', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    await mod.setPushOwner(null);
    m.registerDeviceToken.mockClear();
    await mod.setPushOwner('ben');
    expect(m.calls).toEqual(['register', 'unregister', 'register']);
    expect(m.registerDeviceToken).toHaveBeenCalledTimes(1);
    expect(m.registerDeviceToken).toHaveBeenCalledWith('phone', 'ios');
  });

  it('moves the address when one person signs in over another', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    m.registerDeviceToken.mockClear();
    await mod.setPushOwner('ben');
    expect(m.registerDeviceToken).toHaveBeenCalledTimes(1);
    expect(m.calls).toEqual(['register']);
  });

  it('sends nothing again while the same person stays signed in', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    m.registerDeviceToken.mockClear();
    await mod.setPushOwner('ana');
    expect(m.registerDeviceToken).not.toHaveBeenCalled();
    expect(m.calls).toEqual(['register']);
  });

  it('opened signed out: stops what an earlier launch started, and asks only when someone signs in', async () => {
    const mod = await launch();
    const wired = mod.initPushListeners();
    await Promise.all([wired, mod.setPushOwner(null)]);
    expect(m.calls).toEqual(['unregister']);
    await mod.setPushOwner('ben');
    expect(m.calls.at(-1)).toBe('register');
    expect(m.registerDeviceToken).toHaveBeenCalledTimes(1);
  });

  it('asks again on the next page when the phone never answered', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    await mod.setPushOwner(null);
    m.registerDeviceToken.mockClear();
    m.answers = false;
    await mod.setPushOwner('ben');
    expect(m.registerDeviceToken).not.toHaveBeenCalled();
    m.answers = true;
    await mod.setPushOwner('ben');
    expect(m.registerDeviceToken).toHaveBeenCalledTimes(1);
    await mod.setPushOwner('ben');
    expect(m.calls).toEqual(['register', 'unregister', 'register', 'register']);
  });

  it('signed out before the phone answered: stops it, and a late answer doesn’t count for the next person', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    await mod.setPushOwner(null);
    m.answers = false;
    await mod.setPushOwner('ben');
    await mod.setPushOwner(null);
    expect(m.calls).toEqual(['register', 'unregister', 'register', 'unregister']);
    m.registerDeviceToken.mockClear();
    await m.onToken?.({ value: 'late' });
    expect(m.registerDeviceToken).not.toHaveBeenCalled();
    m.answers = true;
    await mod.setPushOwner('cam');
    expect(m.calls.at(-1)).toBe('register');
    expect(m.registerDeviceToken).toHaveBeenCalledExactlyOnceWith('phone', 'ios');
  });

  it('a late answer just as the next person signs in still leaves the phone asked for them', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    await mod.setPushOwner(null);
    const signedIn = mod.setPushOwner('ben');
    await Promise.all([m.onToken?.({ value: 'late' }), signedIn]);
    expect(m.calls).toEqual(['register', 'unregister', 'register']);
    await mod.setPushOwner(null);
    expect(m.calls.at(-1)).toBe('unregister');
  });

  it('keeps the address for the next person when the phone can’t stop pushes', async () => {
    m.failUnregister = true;
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    await mod.setPushOwner(null);
    m.registerDeviceToken.mockClear();
    await mod.setPushOwner('ben');
    expect(m.registerDeviceToken).toHaveBeenCalledWith('phone', 'ios');
  });

  it('asks the phone for nothing when permission was never given', async () => {
    m.granted = 'prompt';
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner(null);
    await mod.setPushOwner('ben');
    expect(m.calls).toEqual([]);
  });

  it('a save still on its way when the person changes is sent again for the new one', async () => {
    const mod = await launch();
    let finish = (_: { success: true }) => {};
    m.registerDeviceToken.mockReset()
      .mockResolvedValueOnce({ success: true })
      .mockImplementationOnce(() => new Promise((done) => { finish = done; }))
      .mockResolvedValue({ success: true });
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    const toBen = mod.setPushOwner('ben');
    await vi.waitFor(() => expect(m.registerDeviceToken).toHaveBeenCalledTimes(2));
    const toCam = mod.setPushOwner('cam');
    finish({ success: true });
    await Promise.all([toBen, toCam]);
    expect(m.registerDeviceToken).toHaveBeenCalledTimes(3);
  });

  it('does not call the phone connected for the next person until its address is saved for them', async () => {
    const mod = await launch();
    await mod.initPushListeners();
    await mod.setPushOwner('ana');
    expect(mod.pushConnection()).toBe('connected');
    await mod.setPushOwner(null);
    expect(mod.pushConnection()).toBe('connecting');
    m.answers = false;
    await mod.setPushOwner('ben');
    expect(mod.pushConnection()).toBe('connecting');
    await m.onToken?.({ value: 'phone' });
    expect(mod.pushConnection()).toBe('connected');
  });
});
