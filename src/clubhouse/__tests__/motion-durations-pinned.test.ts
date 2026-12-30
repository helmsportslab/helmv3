import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CH_CASCADE, CH_PALETTE_MS, CH_POP_BACK_MS } from '../lib/motion';

/**
 * What must hold whatever the motion looks like: the stylesheet and the script agree, Animations off and Reduce Motion
 * work, and pages share one timing. The values themselves are the design's to choose (docs/design/DESIGN_GUIDE.md); a new
 * value changes in styles/tokens.css and lib/motion.ts together. motion-vocabulary.test.ts holds the main set the same way.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');

/** The first definition is the root one; reduced-motion and Animations-off overrides come later in the file. */
function token(name: string, source = css): string {
  const m = new RegExp(`--${name}:\\s*([^;]+);`).exec(source);
  if (!m) throw new Error(`--${name} is not defined`);
  return m[1]!.trim();
}

describe('Clubhouse motion holds together', () => {
  it('the tapped Back, the palette and the first-view cascade are the same in CSS and in script', () => {
    expect(token('ch-dur-pop-back')).toBe(`${CH_POP_BACK_MS}ms`);
    expect(token('ch-dur-palette')).toBe(`${CH_PALETTE_MS}ms`);
    expect([token('ch-cascade-rise'), token('ch-cascade-step'), token('ch-cascade-max')]).toEqual([`${CH_CASCADE.risePx}px`, `${CH_CASCADE.stepMs}ms`, `${CH_CASCADE.maxSteps}`]);
  });

  it('the shared figure and the desk history fade ride the push and the crossfade, never their own timing', () => {
    const share = readFileSync(join(process.cwd(), 'src/clubhouse/lib/share-morph.ts'), 'utf8');
    const nav = readFileSync(join(process.cwd(), 'src/clubhouse/lib/nav-motion.ts'), 'utf8');
    // The ghost takes the push's own timing (520 ms on the iOS curve), handed in by playPush.
    expect(share).not.toMatch(/duration:\s*\d/);
    expect(nav).toMatch(/flyShare\(page, layer, timing,/);
    // The desk's history fade reads the view-transition tokens.
    expect(nav).toMatch(/--ch-dur-vt-out/);
    expect(nav).toMatch(/--ch-dur-vt-in/);
    expect(nav).toMatch(/--ch-dur-vt-fade/);
  });

  it('skeletons show at once, whole (the only wait is a crossfade\'s hold, not a skeleton delay)', () => {
    expect(css).not.toContain('--ch-skel-delay');
  });

  it('Animations off zeroes every one of them', () => {
    const off = css.slice(css.indexOf("[data-motion='off']") >= 0 ? css.indexOf("[data-motion='off']") : css.indexOf('[data-motion="off"]'));
    for (const name of ['ch-dur-press', 'ch-dur-quick', 'ch-dur-base', 'ch-dur-release', 'ch-dur-marks', 'ch-dur-reveal', 'ch-dur-standard', 'ch-dur-sheet', 'ch-dur-celebrate', 'ch-dur-fade', 'ch-dur-menu', 'ch-dur-pop-back', 'ch-dur-palette', 'ch-dur-spring-smooth', 'ch-dur-typing', 'ch-dur-typing-step']) {
      expect(token(name, off), name).toBe('0ms');
    }
  });

  it('Swap fades under Reduce Motion, and the pushed pages read the shared push and pop timing', () => {
    const src = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse', f), 'utf8');
    expect(src('ui/Swap.tsx')).toMatch(/if \(mode === 'fade'\) return FADE;/);
    expect(src('shell/PhoneScreen.tsx')).toMatch(/duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS/);
    expect(src('screens/settings/phone/SettingsPhone.tsx')).toMatch(/CH_PUSH_TWEEN/);
    expect(src('screens/settings/phone/SettingsPhone.tsx')).toMatch(/CH_POP_TWEEN/);
  });

  it('the glass edge goes away under Reduce Transparency', () => {
    // The media query (light and dark) and the native bridge's attribute.
    expect(css.match(/--ch-glass-specular: 0 0 0 0 transparent;/g)).toHaveLength(3);
  });
});
