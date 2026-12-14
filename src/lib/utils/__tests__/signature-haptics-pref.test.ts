// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  SIGNATURE_HAPTICS_KEY,
  __resetSignatureHapticsCache,
  areSignatureHapticsEnabled,
  setSignatureHapticsEnabled,
} from '../haptics-pref';

afterEach(() => {
  window.localStorage.clear();
  __resetSignatureHapticsCache();
});

describe('signature haptics preference (shipped on, 2026-12-14)', () => {
  it('is on for a device that never touched the switch', () => {
    expect(areSignatureHapticsEnabled()).toBe(true);
  });

  it('a device that switched it off stays off, stored as 0', () => {
    setSignatureHapticsEnabled(false);
    expect(window.localStorage.getItem(SIGNATURE_HAPTICS_KEY)).toBe('0');
    __resetSignatureHapticsCache();
    expect(areSignatureHapticsEnabled()).toBe(false);
  });

  it('switching it back on clears the stored value and reads on', () => {
    setSignatureHapticsEnabled(false);
    setSignatureHapticsEnabled(true);
    expect(window.localStorage.getItem(SIGNATURE_HAPTICS_KEY)).toBeNull();
    __resetSignatureHapticsCache();
    expect(areSignatureHapticsEnabled()).toBe(true);
  });

  it("a tester's old opt-in value of 1 still reads on", () => {
    window.localStorage.setItem(SIGNATURE_HAPTICS_KEY, '1');
    expect(areSignatureHapticsEnabled()).toBe(true);
  });
});
