import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = { remember: vi.fn(), forget: vi.fn() };
const native = { isNative: true, platform: 'ios' };
const registered = vi.hoisted(() => ({ name: '' }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.isNative, getPlatform: () => native.platform },
  registerPlugin: (name: string) => {
    registered.name = name;
    return { remember: (o: unknown) => calls.remember(o), forget: () => calls.forget() };
  },
}));

import { forgetOpenRound, rememberOpenRound } from '../open-round';

const ROUND = { roundId: '7f0c1d9e-1111-4222-8333-444455556666', course: 'Pine Hollow', hole: 7 };

beforeEach(() => {
  calls.remember.mockReset().mockResolvedValue(undefined);
  calls.forget.mockReset().mockResolvedValue(undefined);
  native.isNative = true;
  native.platform = 'ios';
});

describe('the open round the phone remembers (APP-C04)', () => {
  it('hands the round, course and hole to the app', () => {
    rememberOpenRound(ROUND);
    expect(calls.remember).toHaveBeenCalledWith(ROUND);
  });

  it('a round started with no signal has no id yet, and is still remembered', () => {
    rememberOpenRound({ ...ROUND, roundId: null });
    expect(calls.remember).toHaveBeenCalledWith({ course: 'Pine Hollow', hole: 7 });
  });

  it('does nothing on the web or Android', async () => {
    native.isNative = false;
    rememberOpenRound(ROUND);
    native.isNative = true;
    native.platform = 'android';
    await forgetOpenRound();
    expect(calls.remember).not.toHaveBeenCalled();
    expect(calls.forget).not.toHaveBeenCalled();
  });

  it('an app build without the plugin is left alone', async () => {
    calls.remember.mockRejectedValue(new Error('UNIMPLEMENTED'));
    calls.forget.mockRejectedValue(new Error('UNIMPLEMENTED'));
    expect(() => rememberOpenRound(ROUND)).not.toThrow();
    await expect(forgetOpenRound()).resolves.toBeUndefined();
  });
});

describe('the app side', () => {
  const swift = readFileSync(join(process.cwd(), 'ios/App/App/GolfBridgeViewController.swift'), 'utf8');

  it('registers a plugin of the same name, with the three calls the page and the offline page make', () => {
    expect(registered.name).toBe('HelmOpenRound');
    expect(swift).toContain('registerPluginInstance(HelmOpenRoundPlugin())');
    expect(swift).toContain('jsName = "HelmOpenRound"');
    for (const name of ['remember', 'read', 'forget']) {
      expect(swift).toContain(`CAPPluginMethod(name: "${name}", returnType: CAPPluginReturnPromise)`);
      expect(swift).toContain(`@objc func ${name}(_ call: CAPPluginCall)`);
    }
  });
});
