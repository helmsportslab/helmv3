import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * The demo request page (/golf/demo) is a lead form: name, school, work email. The app reaches it without meaning to (an
 * expired shared-demo session is sent there), so the proxy sends the app to sign in instead, as it does for sign-up
 * (App Review risk check, 16 Dec 2026). The web keeps the page.
 */
const updateSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/middleware', () => ({ updateSession }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { proxy } from '@/proxy';
import { isNativeWebOnlyRoute } from '@/lib/native/account-creation-routes';

const NATIVE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 HelmSportsLabsApp';
const SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';

const request = (path: string, ua: string) =>
  new NextRequest(`https://helmsportslabs.com${path}`, { headers: { 'user-agent': ua } });

const DEMO_PATHS = ['/golf/demo', '/golf/demo?message=demo_session_expired', '/golf/demo?ref=coach%40school.edu', '/baseball/demo'];

describe('the demo lead form is web only', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateSession.mockResolvedValue(NextResponse.next());
  });

  it.each(DEMO_PATHS)('the app asking for %s is sent to sign in', async (path) => {
    const result = await proxy(request(path, NATIVE_UA));

    expect(result.status).toBe(307);
    expect(new URL(result.headers.get('location')!).pathname).toBe('/golf/login');
    expect(updateSession).not.toHaveBeenCalled();
  });

  it.each(DEMO_PATHS)('Safari asking for %s still reaches the page', async (path) => {
    const result = await proxy(request(path, SAFARI_UA));

    expect(result.headers.get('location')).toBeNull();
    expect(updateSession).toHaveBeenCalledTimes(1);
  });

  it('matches whole path segments only, and still covers sign-up', () => {
    expect(isNativeWebOnlyRoute('/golf/demo')).toBe(true);
    expect(isNativeWebOnlyRoute('/golf/signup')).toBe(true);
    expect(isNativeWebOnlyRoute('/golf/demos')).toBe(false);
    expect(isNativeWebOnlyRoute('/golf/admin/demo-sessions')).toBe(false);
    expect(isNativeWebOnlyRoute('/golf/dashboard')).toBe(false);
  });
});

describe('universal links (apple-app-site-association)', () => {
  const aasa = JSON.parse(readFileSync(join(process.cwd(), 'public/.well-known/apple-app-site-association'), 'utf8')) as {
    applinks: { details: Array<{ appIDs: string[]; components: Array<{ '/': string; exclude?: boolean }> }> };
  };

  it('claim /golf/* only: the app is GolfHelm, and it sent /baseball/* links to golf sign-in', () => {
    const paths = aasa.applinks.details.flatMap((d) => d.components.filter((c) => !c.exclude).map((c) => c['/']));
    expect(paths).toEqual(['/golf/*']);
  });

  it('leaves the demo, and the sign-up and join pages, which the app never shows, to the browser', () => {
    const left = aasa.applinks.details.flatMap((d) => d.components.filter((c) => c.exclude).map((c) => c['/']));
    expect(left).toEqual([
      '/golf/signup', '/golf/signup/*',
      '/golf/join', '/golf/join/*',
      '/golf/staff/join', '/golf/staff/join/*',
      '/golf/demo', '/golf/demo/*',
    ]);
  });
});
