// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SKY_BOOT } from '../SkyScript';

/**
 * The front door's glitch pass (2026-11-29, owner: "fix the glitchiness in the sign in on mobile and desktop"): what
 * used to change in front of the person after the first frame, held to the first frame.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/auth.css'), 'utf8');
const ui = readFileSync(join(process.cwd(), 'src/clubhouse/styles/ui.css'), 'utf8');

function rule(src: string, selector: string): string {
  const start = src.indexOf(`${selector} {`);
  expect(start, `${selector} rule`).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf('}', start));
}

describe('the app build: links it leaves out are never drawn', () => {
  const ua = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
  afterEach(() => {
    document.documentElement.removeAttribute('data-ch-native');
    if (ua) Object.defineProperty(window.navigator, 'userAgent', ua);
    else delete (window.navigator as { userAgent?: string }).userAgent;
  });
  const boot = (agent: string, path: string) => {
    Object.defineProperty(window.navigator, 'userAgent', { value: agent, configurable: true });
    window.history.replaceState(null, '', path);
    new Function(SKY_BOOT)();
  };

  it('stamps <html> before first paint on any hard load inside the app shell', () => {
    boot('Mozilla/5.0 (iPhone) AppleWebKit HelmSportsLabsApp', '/golf/reset-password');
    expect(document.documentElement.hasAttribute('data-ch-native')).toBe(true);
  });

  it('leaves a browser alone', () => {
    boot('Mozilla/5.0 (iPhone) AppleWebKit Safari', '/golf/login');
    expect(document.documentElement.hasAttribute('data-ch-native')).toBe(false);
  });

  it('hides what the app leaves out from that stamp', () => {
    expect(rule(css, 'html[data-ch-native] .ch-au [data-ch-web-only]')).toMatch(/display:\s*none/);
  });
});

describe('the phone sheet over the keyboard', () => {
  it('moves the veil with the window by transform, never by snapping its height', () => {
    expect(css).not.toMatch(/\.ch-au\[data-kb='up'\] :is\([^)]*\.ch-au-veil/);
    expect(rule(css, ".ch-au[data-kb='up'] .ch-au-veil")).toMatch(/transform:\s*translateY\(calc\(var\(--ch-au-kb-lift\) \* -1\)\)/);
  });

  it('fades the line where it is instead of moving it with the window', () => {
    expect(css).not.toMatch(/\.ch-au\[data-kb='up'\] :is\([^)]*\.ch-au-say/);
  });

  it('keeps the keyboard duration off the opening', () => {
    expect(css).toMatch(/\.ch-au\[data-kb\]:not\(\[data-phase='opening'\]\) \.ch-au-photo > \.ch-au-scene/);
    expect(css).not.toMatch(/\n\s*\.ch-au\[data-kb\] \.ch-au-photo > \.ch-au-scene \{/);
  });

  it('makes room for the keys only while the sheet is up, with the foot hidden', () => {
    const phonePanel = css.match(/\n {2}\.ch-au-panel \{\n {4}top: var\(--ch-au-phone-sheet-top\);[^}]*\}/)?.[0] ?? '';
    expect(phonePanel).toMatch(/padding: var\(--ch-space-6\) var\(--ch-space-5\) var\(--ch-space-10\);/);
    expect(phonePanel).not.toContain('--keyboard-height');
    expect(rule(css, ".ch-au[data-kb='up'] .ch-au-panel")).toMatch(/padding-bottom:\s*calc\(var\(--ch-space-10\) \+ var\(--keyboard-height, 0px\)\)/);
    expect(rule(css, ".ch-au[data-kb='up'] .ch-au-bottom")).toMatch(/visibility:\s*hidden/);
  });

  it('leaves the wordmark inks alone: on its own glass they read over the course and the pine (1 Jan 2027)', () => {
    expect(rule(css, '.ch-au .ch-au-photo .ch-au-mark span')).toMatch(/color: var\(--ch-au-mark-ink\)/);
    expect(css).not.toMatch(/\[data-kb[^{}]*\.ch-au-mark[^{}]*\{/);
  });
});

describe('the Sign in key before hydration', () => {
  it('is drawn as it will be, not faded', () => {
    expect(rule(ui, '.ch-btn[data-ch-prehydrate]:disabled')).toMatch(/opacity:\s*1;[\s\S]*filter:\s*none/);
    // The blocked look (RD-011, one rule for every worded key) leaves a key that is only waiting for hydration alone.
    expect(ui).toMatch(/\.ch-btn\.ch-btn:not\(\.ch-iconbtn\):is\(:disabled, \[aria-disabled='true'\], \.is-blocked\):not\(\[aria-busy='true'\], \[data-ch-prehydrate\]\) \{/);
  });
});
