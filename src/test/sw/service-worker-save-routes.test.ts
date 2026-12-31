import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { shotEntry } from '../../clubhouse/shell/nav';

/**
 * public/sw.js: a dashboard save sent as its page closes goes straight to the network (Chrome cuts it off otherwise), and
 * shot entry's pages stay on the fetch handler as before. Which source wins is worked out as the browser does: the first
 * route that matches, else the fetch handler. The browser's own answer was measured in Chromium by hand (31 Dec 2026).
 */
const SW = readFileSync(join(__dirname, '../../..', 'public/sw.js'), 'utf8');
const ORIGIN = 'https://helmsportslabs.com';
type Route = { condition: { requestMethod: string; urlPattern: { test(url: string): boolean; hasRegExpGroups: boolean } }; source: string };

function install(addRoutes?: (r: Route[]) => unknown) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => (handlers[t] = f), location: { href: `${ORIGIN}/sw.js`, origin: ORIGIN }, skipWaiting: async () => {} };
  const cache = { add: async () => undefined };
  const context = vm.createContext({ self, caches: { open: async () => cache }, URL, URLPattern: (globalThis as { URLPattern?: unknown }).URLPattern, Promise, console: { warn: () => {} } });
  vm.runInContext(SW, context);
  const waited = vi.fn();
  handlers.install!({ waitUntil: waited, addRoutes });
  return waited;
}
function routes(): Route[] {
  let got: Route[] = [];
  install((r) => (got = r));
  return got;
}
const sourceOf = (method: string, url: string) => routes().find((r) => r.condition.requestMethod === method && r.condition.urlPattern.test(url))?.source ?? 'fetch-event';
const at = (path: string) => `${ORIGIN}/golf/dashboard${path}`;

const ENTRY = ['/rounds/new', '/rounds/new/', '/rounds/new?qualifier=q1', '/rounds/recover', '/rounds/recover/', '/rounds/continue', '/rounds/continue/', '/rounds/continue/0b1c', '/rounds/continue/0b1c/', '/rounds/continue/0b1c?hole=4'];
/** Every page the app has under Rounds, so one added there is held to `shotEntry` too. */
const ROUNDS = join(__dirname, '../../app/golf/(dashboard)/dashboard/rounds');
const PAGES = readdirSync(ROUNDS, { recursive: true, encoding: 'utf8' })
  .filter((f) => /(^|\/)page\.tsx$/.test(f))
  .map((f) => `/rounds/${f.replace(/\/?page\.tsx$/, '').replace(/\[[^\]]+\]/g, '0b1c')}`.replace(/\/$/, ''));
const OTHER = ['', '/', '/coachhelm/player/p1?tab=reads', '/calendar', '/practice', '/rounds', '/rounds/0b1c', '/rounds/course/new', '/rounds/newest'];

describe('sw.js: saves sent as a page closes', () => {
  it('a save from a dashboard page goes straight to the network', () => {
    for (const path of OTHER) expect(sourceOf('POST', at(path)), path).toBe('network');
  });

  it('shot entry keeps the fetch handler, on every address the app calls shot entry', () => {
    for (const path of ENTRY) expect(sourceOf('POST', at(path)), path).toBe('fetch-event');
    expect(PAGES).toContain('/rounds/continue/0b1c');
    for (const path of [...ENTRY, ...OTHER, ...PAGES]) {
      expect(sourceOf('POST', at(path)) === 'fetch-event', path).toBe(shotEntry(new URL(at(path)).pathname));
    }
  });

  it('of every API route the app has, only publishing a practice goes straight to the network', () => {
    const api = readdirSync(join(__dirname, '../../app/api'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /(^|\/)route\.ts$/.test(f))
      .map((f) => `/api/${f.replace(/\/?route\.ts$/, '').replace(/\[[^\]]+\]/g, '0b1c')}`);
    expect(api).toContain('/api/golf/rounds/partial-save');
    expect(api.filter((path) => sourceOf('POST', `${ORIGIN}${path}`) === 'network')).toEqual(['/api/golf/practice/publish']);
  });

  it('reads, other API calls and other origins are not routed at all', () => {
    expect(sourceOf('GET', at('/calendar'))).toBe('fetch-event');
    for (const url of [`${ORIGIN}/api/golf/rounds`, `${ORIGIN}/api/golf/rounds/partial-save`, `${ORIGIN}/golf/login`, `${ORIGIN}/baseball/dashboard`, 'https://example.supabase.co/golf/dashboard/calendar']) {
      expect(routes().some((r) => r.condition.urlPattern.test(url)), url).toBe(false);
    }
  });

  it('uses only patterns a browser accepts: one with a regular expression group is refused, and every route with it', () => {
    expect(routes().map((r) => r.condition.urlPattern.hasRegExpGroups)).not.toContain(true);
    expect(routes().length).toBeGreaterThan(0);
  });

  it('installs without static routing, and when the routes are refused', () => {
    expect(install(undefined)).toHaveBeenCalledTimes(1);
    expect(install(() => { throw new TypeError('refused'); })).toHaveBeenCalledTimes(1);
    expect(install(() => Promise.reject(new TypeError('refused')))).toHaveBeenCalledTimes(1);
  });
});
