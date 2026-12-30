// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CH_EASE_IOS_CSS,
  CH_SETTLE_KEY,
  CH_SPRING_SETTLE_MS,
  chBezier,
  chCubicSettleMs,
  chLinearAccelerated,
  chResetSettleMode,
  chSettleMode,
  chSpringCurve,
  CH_EASE_IOS,
} from '../lib/motion';

/**
 * B1 (motion audit 2026-12-03, S1; research synthesis section 2): WebKit before 27.3 runs a `linear()` easing on the main
 * thread, so a gesture's settle there rides the iOS curve, which the compositor runs, at a length that leaves at the
 * finger's speed. A helper pending device proof (D-list 1 and 2), not doctrine: the numbers are pinned here, not in the
 * rules.
 */
const UA = {
  // The Capacitor app's WKWebView: no Version/ and no Safari/ token, only the OS, plus the app's own suffix.
  appWebView272: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 HelmSportsLabsApp',
  appWebView273: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 HelmSportsLabsApp',
  iPhoneSafari272: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  iPhoneSafari273: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1',
  // Safari on iOS 26 and later may freeze the OS token; its Version/ is the truth.
  iPhoneSafariFrozenOs: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/28.0 Mobile/15E148 Safari/604.1',
  iPadSafari272: 'Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  macSafari272: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15',
  macSafari273: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15',
  macSafari30: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/30 Safari/605.1.15',
  // Chrome on iOS is WebKit: its CriOS/ number is Chrome's, the OS is the engine.
  chromeIos272: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  chromeIos273: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:133.0) Gecko/20100101 Firefox/133.0',
  jsdom: 'Mozilla/5.0 (darwin) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/28.1.0',
} as const;

describe('chLinearAccelerated: which engines run linear() on the compositor', () => {
  it.each([
    ['the app WKWebView on iOS 27.2 (OS token only)', UA.appWebView272, false],
    ['the app WKWebView on iOS 27.3', UA.appWebView273, true],
    ['iPhone Safari 27.2', UA.iPhoneSafari272, false],
    ['iPhone Safari 27.3', UA.iPhoneSafari273, true],
    ['iPhone Safari with a frozen OS token, Version/28', UA.iPhoneSafariFrozenOs, true],
    ['iPad Safari 27.2', UA.iPadSafari272, false],
    ['macOS Safari 27.2', UA.macSafari272, false],
    ['macOS Safari 27.3', UA.macSafari273, true],
    ['macOS Safari 30 (no minor)', UA.macSafari30, true],
    ['Chrome on iOS 27.2 (CriOS is WebKit: the OS decides)', UA.chromeIos272, false],
    ['Chrome on iOS 27.3', UA.chromeIos273, true],
    ['Chrome on a Mac', UA.chromeMac, true],
    ['Chrome on Android', UA.chromeAndroid, true],
    ['Edge', UA.edge, true],
    ['Firefox', UA.firefox, true],
    ['a test DOM (jsdom)', UA.jsdom, true],
    ['an empty user agent', '', true],
  ] as const)('%s: %s', (_, ua, expected) => {
    expect(chLinearAccelerated(ua)).toBe(expected);
  });

  it('a WebKit UA it cannot date at all on an iPhone reads as old (the safe side)', () => {
    expect(chLinearAccelerated('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko)')).toBe(false);
  });
});

const SLOPE = 0.51 / 0.29;

describe('chCubicSettleMs: the curve leaving at the finger speed (T = 1.76 / v, 200 to 600 ms)', () => {
  it('matches the start slope: (0.51 / 0.29) / v seconds', () => {
    expect(chCubicSettleMs(SLOPE / 0.3, 600)).toBe(300);
    expect(chCubicSettleMs(SLOPE / 0.45, 600)).toBe(450);
  });

  it('clamps a fast throw to 200 ms and a slow release to the kind settle, at most 600', () => {
    expect(chCubicSettleMs(60, 600)).toBe(200);
    expect(chCubicSettleMs(0.5, 900)).toBe(600);
    expect(chCubicSettleMs(0.5, 462)).toBe(462);
  });

  it('still, or thrown away from its mark, takes the kind settle (capped at 600)', () => {
    expect(chCubicSettleMs(0, 462)).toBe(462);
    expect(chCubicSettleMs(-4, 462)).toBe(462);
    expect(chCubicSettleMs(0, 1400)).toBe(600);
    expect(chCubicSettleMs(Number.NaN, 462)).toBe(462);
    // A tiny spring never makes the cubic shorter than 200.
    expect(chCubicSettleMs(0, 120)).toBe(200);
  });

  it('the initial speed matches the velocity it was given', () => {
    const v = 6; // progress per second
    const ms = chCubicSettleMs(v, 600);
    const ease = chBezier(CH_EASE_IOS);
    const dp = 0.001;
    const start = ease(dp) / ((dp * ms) / 1000);
    expect(start).toBeGreaterThan(v * 0.9);
    expect(start).toBeLessThan(v * 1.1);
  });
});

describe('chSpringCurve: linear() where accelerated, the iOS curve where not', () => {
  let ua: ReturnType<typeof vi.spyOn>;
  const setUa = (value: string) => ua.mockReturnValue(value);

  beforeEach(() => {
    ua = vi.spyOn(window.navigator, 'userAgent', 'get');
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    chResetSettleMode();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    chResetSettleMode();
  });

  it('Chromium keeps the sampled spring', () => {
    setUa(UA.chromeMac);
    const c = chSpringCurve('smooth');
    expect(c.settle).toBe('linear');
    expect(c.linear).toMatch(/^linear\(0, /);
    expect(c.ms).toBe(592);
  });

  it('the app WKWebView on 27.2 settles on the curve, read back by ease', () => {
    setUa(UA.appWebView272);
    const c = chSpringCurve('smooth', { velocity: 7.5 });
    expect(c.settle).toBe('cubic');
    expect(c.linear).toBe(CH_EASE_IOS_CSS);
    expect(c.ms).toBe(chCubicSettleMs(7.5, CH_SPRING_SETTLE_MS));
    const bez = chBezier(CH_EASE_IOS);
    for (const p of [0, 0.1, 0.5, 0.9, 1]) expect(c.ease(p)).toBeCloseTo(bez(p), 6);
  });

  it('still, it keeps the spring length (592 for smooth), never past 600', () => {
    setUa(UA.iPhoneSafari272);
    expect(chSpringCurve('smooth').ms).toBe(592);
    expect(chSpringCurve('settle').ms).toBeLessThan(592);
    expect(chSpringCurve('gesture').ms).toBeLessThanOrEqual(600);
    expect(chSpringCurve('reveal').ms).toBe(592);
  });

  it('never passes its mark on the cubic, hold or not', () => {
    setUa(UA.macSafari272);
    const c = chSpringCurve('smooth', { velocity: 50 });
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => c.ease(i / 100)));
    expect(peak).toBeLessThanOrEqual(1);
    expect(c.ms).toBe(200);
  });

  it('the shared settle stays 592 ms whatever the engine', () => {
    expect(CH_SPRING_SETTLE_MS).toBe(592);
  });

  it('localStorage overrides it either way', () => {
    setUa(UA.appWebView272);
    window.localStorage.setItem(CH_SETTLE_KEY, 'linear');
    expect(chSettleMode()).toBe('linear');
    expect(chSpringCurve('smooth').linear).toMatch(/^linear\(/);
    setUa(UA.chromeMac);
    window.localStorage.setItem(CH_SETTLE_KEY, 'cubic');
    expect(chSettleMode()).toBe('cubic');
    expect(chSpringCurve('smooth').linear).toBe(CH_EASE_IOS_CSS);
    window.localStorage.setItem(CH_SETTLE_KEY, 'nonsense');
    expect(chSettleMode()).toBe('linear');
  });

  it('?chSettle= writes the override once, and ?chSettle=auto clears it', () => {
    setUa(UA.appWebView272);
    window.history.replaceState(null, '', '/golf/dashboard?chSettle=linear');
    expect(chSettleMode()).toBe('linear');
    expect(window.localStorage.getItem(CH_SETTLE_KEY)).toBe('linear');
    // Read once a page: a later URL without it keeps the stored choice.
    window.history.replaceState(null, '', '/golf/dashboard');
    expect(chSettleMode()).toBe('linear');
    chResetSettleMode();
    window.history.replaceState(null, '', '/golf/dashboard?chSettle=auto');
    expect(chSettleMode()).toBe('cubic');
    expect(window.localStorage.getItem(CH_SETTLE_KEY)).toBeNull();
    chResetSettleMode();
    window.history.replaceState(null, '', '/?chSettle=cubic');
    setUa(UA.chromeMac);
    expect(chSettleMode()).toBe('cubic');
  });

  it('blocked storage falls back to automatic', () => {
    setUa(UA.iPhoneSafari272);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(chSettleMode()).toBe('cubic');
  });

  it('an engine with no linear() under the linear override keeps the pre-17.2 fallback, read back by ease', () => {
    setUa(UA.chromeMac);
    window.localStorage.setItem(CH_SETTLE_KEY, 'linear');
    const supports = vi.fn(() => false);
    vi.stubGlobal('CSS', { supports });
    try {
      const c = chSpringCurve('smooth');
      expect(c.linear).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
      expect(c.settle).toBe('cubic');
      expect(c.ms).toBe(592);
      expect(c.ease(0.5)).toBeCloseTo(chBezier([0.29, 0.51, 0.03, 1])(0.5), 6);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
