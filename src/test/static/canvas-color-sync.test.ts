/**
 * One canvas colour from cold start to first paint.
 *
 * The web's page canvas is the `--fw-color-canvas` token (src/styles/design-tokens.css,
 * light in :root, dark in the `.dark` block). Web places that can't read CSS carry a copy of it:
 *   - the theme-color fallback in src/lib/golf/theme.ts,
 *   - the ThemeScript pre-paint theme-color (src/components/theme/ThemeScript.tsx),
 *   - public/offline.html, which renders with no app CSS.
 *
 * The native app's canvas is one switch (A15): config/native-canvas.json names the active palette, Fairway's
 * `--fw-color-canvas` or Clubhouse's phone `--ch-bg-page`, and scripts/native-canvas.mjs writes it into:
 *   - the iOS AppCanvas colour asset (LaunchScreen.storyboard + the
 *     GolfBridgeViewController view/webView/scrollView background),
 *   - the storyboard's inline namedColor fallback,
 *   - the Splash.imageset images (copied from config/native-canvas/splash/<palette>/),
 *   - capacitor.config.ts SplashScreen / ios / android backgroundColor (and the
 *     generated ios/App/App/capacitor.config.json),
 *   - Android's splash.xml and styles.xml.
 * Each palette is pinned to its token, and every native copy to the active palette. If a token changes and a copy
 * doesn't, the launch shows a visible colour step (a flash in dark mode). This test fails first, naming the stale copy.
 *
 * The launch screen itself is not the canvas (owner, 2026-12-13: "an ivory screen with the ship wheel logo that lasts
 * 2 seconds then the sign in screen"): LaunchScreen.storyboard, which the SplashScreen plugin also shows as its splash,
 * is the LaunchIvory colour (--ch-au-ivory, one value in light and dark) with the Helm mark centred, and the
 * SplashScreen plugin's backgroundColor is that ivory too.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

type RGB = [number, number, number];

/** OKLCH → sRGB (0–255), per Björn Ottosson's OKLab reference matrices. */
function oklchToRgb(L: number, C: number, h: number): RGB {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((x) => {
    const c = Math.min(1, Math.max(0, x));
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(v * 255);
  }) as RGB;
}

function parseOklch(value: string): RGB {
  const m = value.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/);
  if (!m) throw new Error(`--fw-color-canvas is not a plain oklch() value: ${value}`);
  return oklchToRgb(Number(m[1]), Number(m[2]), Number(m[3]));
}

const hexToRgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
};

/** Within one step per channel (OKLCH → 8-bit rounding). */
function expectClose(actual: RGB, expected: RGB, where: string) {
  const off = actual.some((c, i) => Math.abs(c - expected[i]!) > 1);
  expect(off, `${where}: rgb(${actual}) should match --fw-color-canvas rgb(${expected})`).toBe(false);
}

const tokens = read('src/styles/design-tokens.css');
const canvasDecl = /--fw-color-canvas:\s*([^;]+);/;
const lightToken = parseOklch(tokens.match(canvasDecl)![1]!);
const darkStart = tokens.search(/^\.dark,?\s*$/m);
const darkToken = parseOklch(tokens.slice(darkStart).match(canvasDecl)![1]!);

/** Clubhouse's page: one light value at every width (the phone-only block is gone), the dark in the dark theme. */
const ch = read('src/clubhouse/styles/tokens.css');
const chPage = /--ch-bg-page:\s*(#[0-9a-fA-F]{6});/;
const chLight = ch.slice(ch.search(/^\[data-ui='clubhouse'\] \{/m), ch.search(/html\[data-fw-theme='dark'\] \[data-ui='clubhouse'\] \{/));
const chDark = ch.slice(ch.search(/html\[data-fw-theme='dark'\] \[data-ui='clubhouse'\] \{/));
const chLightToken = hexToRgb(chLight.match(chPage)![1]!);
const chDarkToken = hexToRgb(chDark.match(chPage)![1]!);

const native = JSON.parse(read('config/native-canvas.json')) as { active: string; palettes: Record<string, { light: string; dark: string }> };
const active = native.palettes[native.active]!;
const nativeLight = hexToRgb(active.light);
const nativeDark = hexToRgb(active.dark);

describe('native canvas palettes (config/native-canvas.json) match their tokens', () => {
  it('fairway is --fw-color-canvas', () => {
    expectClose(hexToRgb(native.palettes.fairway!.light), lightToken, 'palette fairway light');
    expectClose(hexToRgb(native.palettes.fairway!.dark), darkToken, 'palette fairway dark');
  });

  it('clubhouse is --ch-bg-page, and it has one light value', () => {
    // The flat light ivory page (contrast pass, 19 Dec 2026; the 15 Nov linen was #e8e3d5).
    expect(chLightToken).toEqual(hexToRgb('#eeebe2'));
    // No phone-only page colour comes back without this file and the native palette hearing of it.
    expect(chLight.match(new RegExp(chPage.source, 'g'))).toHaveLength(1);
    // The colour behind a rubber-band on the phone is the page's.
    expect(ch).toMatch(/html:has\(\[data-ui='clubhouse'\]\) body \{\s*background: #eeebe2;/);
    expect(hexToRgb(native.palettes.clubhouse!.light)).toEqual(chLightToken);
    expect(hexToRgb(native.palettes.clubhouse!.dark)).toEqual(chDarkToken);
  });

  it('the active palette is one of them, and scripts/native-canvas.mjs --check agrees with every copy', () => {
    expect(Object.keys(native.palettes)).toContain(native.active);
    expect(() => execFileSync(process.execPath, [join(root, 'scripts/native-canvas.mjs'), '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});

describe('--fw-color-canvas copies stay in sync', () => {
  it('parses both token values', () => {
    expect(darkStart).toBeGreaterThan(0);
  });

  it('iOS AppCanvas colour asset (any + dark) is the active native palette', () => {
    const json = JSON.parse(read('ios/App/App/Assets.xcassets/AppCanvas.colorset/Contents.json'));
    const toRgb = (c: { components: Record<string, string> }): RGB =>
      (['red', 'green', 'blue'] as const).map((k) => parseInt(c.components[k]!, 16)) as RGB;
    const any = json.colors.find((c: { appearances?: unknown }) => !c.appearances);
    const dark = json.colors.find((c: { appearances?: { value: string }[] }) =>
      c.appearances?.some((a) => a.value === 'dark'),
    );
    expectClose(toRgb(any.color), nativeLight, 'AppCanvas (Any)');
    expectClose(toRgb(dark.color), nativeDark, 'AppCanvas (Dark)');
  });

  it('LaunchScreen.storyboard is the launch ivory (--ch-au-ivory) with the Helm mark centred, its fallback and asset matching', () => {
    const ivory = hexToRgb(read('src/clubhouse/styles/auth-tokens.css').match(/--ch-au-ivory:\s*(#[0-9a-fA-F]{6})/)![1]!);
    const sb = read('ios/App/App/Base.lproj/LaunchScreen.storyboard');
    expect(sb).toContain('<color key="backgroundColor" name="LaunchIvory"/>');
    expect(sb).toContain('image="LaunchMark"');
    // E · Horizon (owner, 2026-12-13): hills along the bottom edge (the view's, not the safe area's), full width, 390:300.
    expect(sb).toContain('image="LaunchHills"');
    // The launch motion's overlay draws the same picture from LaunchHills, LaunchWheel and LaunchBoat (the mark split
    // in two, src/test/static/launch-overlay.test.ts) over the same LaunchIvory.
    for (const set of ['LaunchHills', 'LaunchWheel', 'LaunchBoat', 'LaunchMark']) {
      expect(JSON.parse(read(`ios/App/App/Assets.xcassets/${set}.imageset/Contents.json`)).images).toHaveLength(3);
    }
    expect(sb).toMatch(/firstAttribute="bottom" secondItem="hil-Ls-v01" secondAttribute="bottom"/);
    expect(sb).toMatch(/multiplier="390:300"/);
    expect(sb).toMatch(/firstAttribute="centerY"[^>]*secondAttribute="centerY" multiplier="0\.855"/);
    expect(sb).toMatch(/firstAttribute="centerX"[^>]*secondAttribute="centerX"/);
    const m = sb.match(/<namedColor name="LaunchIvory">\s*<color red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)"/);
    expect(m).not.toBeNull();
    expectClose([1, 2, 3].map((i) => Math.round(Number(m![i]) * 255)) as RGB, ivory, 'storyboard LaunchIvory fallback');
    const asset = JSON.parse(read('ios/App/App/Assets.xcassets/LaunchIvory.colorset/Contents.json'));
    expect(asset.colors).toHaveLength(1);
    const c = asset.colors[0].color.components as Record<string, string>;
    expectClose([parseInt(c.red!, 16), parseInt(c.green!, 16), parseInt(c.blue!, 16)], ivory, 'LaunchIvory colour asset');
    const ts = read('capacitor.config.ts').match(/SplashScreen:\s*{[^}]*backgroundColor:\s*'(#[0-9A-Fa-f]{6})'/);
    expectClose(hexToRgb(ts![1]!), ivory, 'capacitor.config.ts SplashScreen');
    expectClose(hexToRgb(JSON.parse(read('ios/App/App/capacitor.config.json')).plugins.SplashScreen.backgroundColor), ivory, 'capacitor.config.json SplashScreen');
  });

  it('GolfBridgeViewController reads the asset', () => {
    expect(read('ios/App/App/GolfBridgeViewController.swift')).toContain('UIColor(named: "AppCanvas")');
  });

  it('capacitor.config.ts web views, the generated iOS config and Android\'s splash use the active light canvas', () => {
    const ts = read('capacitor.config.ts');
    const json = JSON.parse(read('ios/App/App/capacitor.config.json'));
    const ios = ts.match(/ios:\s*{[^}]*backgroundColor:\s*'(#[0-9A-Fa-f]{6})'/);
    const android = ts.match(/android:\s*{[^}]*backgroundColor:\s*'(#[0-9A-Fa-f]{6})'/);
    expectClose(hexToRgb(ios![1]!), nativeLight, 'capacitor.config.ts ios');
    expectClose(hexToRgb(android![1]!), nativeLight, 'capacitor.config.ts android');
    expectClose(hexToRgb(json.ios.backgroundColor), nativeLight, 'capacitor.config.json ios');
    expectClose(hexToRgb(read('android/app/src/main/res/drawable/splash.xml').match(/android:color="(#[0-9A-Fa-f]{6})"/)![1]!), nativeLight, 'android splash.xml');
    expectClose(hexToRgb(read('android/app/src/main/res/values/styles.xml').match(/windowSplashScreenBackground">(#[0-9A-Fa-f]{6})</)![1]!), nativeLight, 'android styles.xml');
  });

  it('theme.ts fallback theme-color', () => {
    const m = read('src/lib/golf/theme.ts').match(/THEME_COLOR = \{ dark: '(#[0-9a-fA-F]{6})', light: '(#[0-9a-fA-F]{6})' \}/);
    expectClose(hexToRgb(m![1]!), darkToken, 'theme.ts THEME_COLOR.dark');
    expectClose(hexToRgb(m![2]!), lightToken, 'theme.ts THEME_COLOR.light');
  });

  it('ThemeScript pre-paint theme-color (dark + light)', () => {
    const m = read('src/components/theme/ThemeScript.tsx').match(/d\?'(#[0-9a-fA-F]{6})':'(#[0-9a-fA-F]{6})'/);
    expect(m).not.toBeNull();
    expectClose(hexToRgb(m![1]!), darkToken, 'ThemeScript theme-color dark');
    expectClose(hexToRgb(m![2]!), lightToken, 'ThemeScript theme-color light');
  });

  it('ThemeScript pre-paint theme-color on the admin (its green top bar, light only)', () => {
    const m = read('src/components/theme/ThemeScript.tsx').match(/if\(v&&!d\)m\.setAttribute\('content','(#[0-9a-fA-F]{6})'\)/);
    expect(m).not.toBeNull();
    const chrome = read('src/app/admin/_components/admin-ivory.css').match(/--bridge-chrome:\s*(#[0-9a-fA-F]{6})/);
    expect(chrome).not.toBeNull();
    expectClose(hexToRgb(m![1]!), hexToRgb(chrome![1]!), 'ThemeScript theme-color admin chrome');
  });

  it('public/offline.html canvas (light + dark) is the active native palette', () => {
    // The app shows this page (Capacitor's errorPath) over the launch canvas, so it shares that colour.
    const html = read('public/offline.html');
    const all = [...html.matchAll(/--canvas:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]);
    expect(all).toHaveLength(2);
    expectClose(hexToRgb(all[0]!), nativeLight, 'offline.html light --canvas');
    expectClose(hexToRgb(all[1]!), nativeDark, 'offline.html dark --canvas');
    expect(read('ios/App/App/public/offline.html')).toBe(html);
  });

  it('public/offline.html button is the Clubhouse primary (light + dark)', () => {
    // Light --ch-primary-bg is --ch-field-green, which is --ch-green-800; dark sets its own value.
    expect(ch).toMatch(/--ch-primary-bg:\s*var\(--ch-field-green\);/);
    expect(ch).toMatch(/--ch-field-green:\s*var\(--ch-green-800\);/);
    const lightPrimary = ch.match(/--ch-green-800:\s*(#[0-9a-fA-F]{6});/)![1]!;
    const darkPrimary = chDark.match(/--ch-primary-bg:\s*(#[0-9a-fA-F]{6});/)![1]!;
    const html = read('public/offline.html');
    const accents = [...html.matchAll(/--accent:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => hexToRgb(m[1]!));
    expect(accents).toEqual([hexToRgb(lightPrimary), hexToRgb(darkPrimary)]);
  });
});
