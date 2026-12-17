// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SKY_BOOT } from '@/clubhouse/screens/auth/SkyScript';
import { NATIVE_VIEWPORT_ID, NATIVE_VIEWPORT_LOCK } from '../native-viewport';

/**
 * No pinch-zoom inside the iOS app; the web keeps it (App Store readiness, 2026-12-16). The root <head> boot script
 * (SkyScript) adds a locked viewport tag after Next's when the user agent is the app's.
 */
const NEXT_VIEWPORT = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';
const APP_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 HelmSportsLabsApp';
const SAFARI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1';

const ua = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');

function boot(agent: string, path = '/golf/dashboard') {
  Object.defineProperty(window.navigator, 'userAgent', { value: agent, configurable: true });
  window.history.replaceState(null, '', path);
  new Function(SKY_BOOT)();
}

const viewports = () => Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="viewport"]'));

/** Next's tag and the app's, in that order: both must be there. */
function pair(): [HTMLMetaElement, HTMLMetaElement] {
  const [next, app] = viewports();
  if (!next || !app) throw new Error('expected two viewport tags');
  return [next, app];
}

function only(): HTMLMetaElement {
  const [tag] = viewports();
  if (!tag) throw new Error('expected a viewport tag');
  return tag;
}

beforeEach(() => {
  // A fresh <head> each time: an earlier test's watch stays on the head it was given.
  const head = document.createElement('head');
  head.innerHTML = `<meta charset="utf-8"><meta name="viewport" content="${NEXT_VIEWPORT}"><title>x</title>`;
  document.documentElement.replaceChild(head, document.head);
});

afterEach(() => {
  document.documentElement.removeAttribute('data-ch-native');
  document.head.innerHTML = '';
  if (ua) Object.defineProperty(window.navigator, 'userAgent', ua);
  else delete (window.navigator as { userAgent?: string }).userAgent;
});

describe('the app does not pinch-zoom', () => {
  it('in the app, adds a locked viewport straight after Next’s, keeping everything Next’s says', () => {
    boot(APP_UA);
    const [next, app] = pair();
    expect(next.content).toBe(NEXT_VIEWPORT);
    expect(app.id).toBe(NATIVE_VIEWPORT_ID);
    expect(app.content).toBe(`${NEXT_VIEWPORT}, ${NATIVE_VIEWPORT_LOCK}`);
    expect(app.content).toMatch(/maximum-scale=1/);
    expect(app.content).toMatch(/user-scalable=no/);
    // The last viewport tag is the one WebKit applies.
    expect(viewports().at(-1)).toBe(app);
  });

  it('stays the last viewport tag when React moves Next’s further down the head at hydration', async () => {
    boot(APP_UA);
    const [next, app] = pair();
    document.head.appendChild(next); // what React does with Next's hoisted <meta>: the same node, moved
    await Promise.resolve();
    expect(viewports()).toEqual([next, app]);
    expect(next.content).toBe(NEXT_VIEWPORT); // never edited, so React still matches it
  });

  it('follows a page that brings its own viewport (global-error replaces the head)', async () => {
    boot(APP_UA);
    const own = document.createElement('meta');
    own.name = 'viewport';
    own.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
    document.head.appendChild(own);
    await Promise.resolve();
    const app = viewports().at(-1)!;
    expect(app.id).toBe(NATIVE_VIEWPORT_ID);
    expect(app.content).toBe(`width=device-width, initial-scale=1, viewport-fit=cover, ${NATIVE_VIEWPORT_LOCK}`);
  });

  // The sign in runs the sky's part of the same boot script, whose `h` is the hour and `d` a date: the watch must keep
  // its own head (it threw there before the viewport code had its own function).
  it.each(['/golf/login', '/golf/welcome'])('keeps working on %s, where the sky part of the boot script runs too', async (path) => {
    boot(APP_UA, path);
    const [next, app] = pair();
    document.head.appendChild(next);
    await Promise.resolve();
    expect(viewports()).toEqual([next, app]);
  });

  it('copies a tag that already carries the lock as it is', async () => {
    boot(APP_UA);
    const own = document.createElement('meta');
    own.name = 'viewport';
    own.content = `width=device-width, initial-scale=1, ${NATIVE_VIEWPORT_LOCK}`;
    document.head.appendChild(own);
    await Promise.resolve();
    expect(viewports().at(-1)!.content).toBe(own.content);
  });

  it('a second run adds nothing', () => {
    boot(APP_UA);
    boot(APP_UA);
    expect(viewports()).toHaveLength(2);
  });

  it('on the web, leaves zoom alone', () => {
    boot(SAFARI_UA);
    expect(viewports()).toHaveLength(1);
    expect(only().content).toBe(NEXT_VIEWPORT);
    expect(only().content).not.toMatch(/user-scalable|maximum-scale/);
  });

  it('the website’s own viewport stays zoomable, and the root layout stays static (no headers() for this)', () => {
    const layout = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(layout).not.toMatch(/maximumScale|userScalable/);
    expect(layout).not.toMatch(/generateViewport|from 'next\/headers'/);
  });
});
