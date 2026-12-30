/**
 * MO-12 (owner pick, 2026-12-03; CH-8609): a Settings section rides the shell's own drill-in. It comes in from the right
 * over 525 ms on the iOS curve while the list draws back 30% under the push's dim, and Back pops it over 300 ms on the
 * same curve as the list returns and its dim lifts. Reduce Motion crossfades over 180 ms; Animations off, and a pop iOS
 * already drew, swap at once. Transform and opacity only.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CH_EASE_IOS, CH_EASE_OUT } from '../../../lib/motion';
import { SETTINGS_DIM, SETTINGS_PUSH, settingsWay, type SettingsWay } from '../phone/SettingsPhone';

type Target = { transform?: string; opacity?: number; transition?: { duration: number; ease?: readonly number[] } };
const at = (v: (w: SettingsWay) => object, w: SettingsWay) => v(w) as Target;

describe('which move a page change makes', () => {
  it('a push and Back with motion on, a fade under Reduce Motion, nothing with Animations off or after iOS drew the pop', () => {
    expect(settingsWay(1, 'full')).toBe('push');
    expect(settingsWay(-1, 'full')).toBe('pop');
    expect(settingsWay(1, 'fade')).toBe('fade');
    expect(settingsWay(-1, 'fade')).toBe('fade');
    expect(settingsWay(1, 'off')).toBe('none');
    expect(settingsWay(0, 'full')).toBe('none');
    expect(settingsWay(0, 'fade')).toBe('none');
  });
});

describe('the section and the list (CH-8609)', () => {
  it('push: the section in from the right edge over 525 ms on the iOS curve; the list draws back 30% on the same', () => {
    expect(at(SETTINGS_PUSH.enter, 'push')).toEqual({ transform: 'translateX(100%)', opacity: 1 });
    expect(at(SETTINGS_PUSH.shown, 'push')).toEqual({ transform: 'translateX(0%)', opacity: 1, transition: { duration: 0.525, ease: CH_EASE_IOS } });
    expect(at(SETTINGS_PUSH.leave, 'push')).toEqual({ transform: 'translateX(-30%)', opacity: 1, transition: { duration: 0.525, ease: CH_EASE_IOS } });
  });

  it('pop: the section off to the right over 300 ms on the iOS curve; the list back from 30% on the same', () => {
    expect(at(SETTINGS_PUSH.leave, 'pop')).toEqual({ transform: 'translateX(100%)', opacity: 1, transition: { duration: 0.3, ease: CH_EASE_IOS } });
    expect(at(SETTINGS_PUSH.enter, 'pop')).toEqual({ transform: 'translateX(-30%)', opacity: 1 });
    expect(at(SETTINGS_PUSH.shown, 'pop')).toMatchObject({ transform: 'translateX(0%)', transition: { duration: 0.3, ease: CH_EASE_IOS } });
  });

  it('Reduce Motion: the pages crossfade in place over 180 ms on ease-out', () => {
    expect(at(SETTINGS_PUSH.enter, 'fade')).toEqual({ transform: 'translateX(0%)', opacity: 0 });
    expect(at(SETTINGS_PUSH.shown, 'fade').transition).toEqual({ duration: 0.18, ease: CH_EASE_OUT });
    expect(at(SETTINGS_PUSH.leave, 'fade')).toEqual({ transform: 'translateX(0%)', opacity: 0, transition: { duration: 0.18, ease: CH_EASE_OUT } });
  });

  it('Animations off, or a pop iOS already drew: at once', () => {
    expect(at(SETTINGS_PUSH.shown, 'none').transition).toEqual({ duration: 0 });
    expect(at(SETTINGS_PUSH.leave, 'none')).toMatchObject({ opacity: 0, transition: { duration: 0 } });
    expect(at(SETTINGS_PUSH.enter, 'none')).toEqual({ transform: 'translateX(0%)', opacity: 1 });
  });
});

describe('the list’s dim', () => {
  it('comes in with the push, lifts with the pop, and is never there otherwise', () => {
    expect(at(SETTINGS_DIM.leave, 'push')).toEqual({ opacity: 1, transition: { duration: 0.525, ease: CH_EASE_IOS } });
    expect(at(SETTINGS_DIM.enter, 'pop')).toEqual({ opacity: 1 });
    expect(at(SETTINGS_DIM.shown, 'pop')).toEqual({ opacity: 0, transition: { duration: 0.3, ease: CH_EASE_IOS } });
    for (const w of ['fade', 'none'] as const) {
      expect(at(SETTINGS_DIM.enter, w).opacity).toBe(0);
      expect(at(SETTINGS_DIM.leave, w)).toEqual({ opacity: 0, transition: { duration: 0 } });
    }
  });

  it('is the push’s own veil, opacity only: the 0.075 black, out to the page’s sides', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/settings.css'), 'utf8');
    expect(css).toMatch(/\.ch-setm-dim \{[^}]*background: var\(--ch-push-dim\);[^}]*opacity: 0;/);
    expect(css).toMatch(/\.ch-setm\[data-ch-moving\] \{[^}]*min-height: var\(--ch-setm-hold, auto\);[^}]*overflow: clip;/);
    // Transform and opacity only, in every variant.
    const props = new Set<string>();
    for (const v of [SETTINGS_PUSH, SETTINGS_DIM]) for (const f of Object.values(v)) for (const w of ['push', 'pop', 'fade', 'none'] as const) for (const k of Object.keys(f(w))) props.add(k);
    expect(props).toEqual(new Set(['transform', 'opacity', 'transition']));
  });
});
