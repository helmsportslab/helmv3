import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * The iOS app never creates an account (owner, 2026-12-14; App Review refused
 * it before). Universal links send /golf/* and /baseball/* into the app, so
 * the proxy must send the app's sign-up and join pages to sign in, and leave
 * the web's alone.
 */
const updateSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/middleware', () => ({ updateSession }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { proxy } from '@/proxy';
import { isAccountCreationRoute } from '@/lib/native/account-creation-routes';

const NATIVE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 HelmSportsLabsApp';
const SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';

const CREATION_PATHS = [
  '/golf/signup',
  '/golf/signup?returnTo=%2Fgolf%2Fdashboard',
  '/golf/join',
  '/golf/join/ABC123',
  '/golf/staff/join/some-token',
  '/baseball/signup',
  '/baseball/complete-signup',
  '/baseball/join/XYZ',
  '/baseball/staff/join/CODE',
  '/lifting/signup',
  '/lifting/join/token',
];

const request = (path: string, ua: string) =>
  new NextRequest(`https://helmsportslabs.com${path}`, { headers: { 'user-agent': ua } });

describe('account creation is web only', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateSession.mockResolvedValue(NextResponse.next());
  });

  it.each(CREATION_PATHS)('the app asking for %s is sent to sign in', async (path) => {
    const result = await proxy(request(path, NATIVE_UA));

    expect(result.status).toBe(307);
    expect(new URL(result.headers.get('location')!).pathname).toBe('/golf/login');
    expect(updateSession).not.toHaveBeenCalled();
  });

  it.each(CREATION_PATHS)('Safari asking for %s still reaches the page', async (path) => {
    await proxy(request(path, SAFARI_UA));

    expect(updateSession).toHaveBeenCalledTimes(1);
  });

  it.each(['/golf/login', '/golf/dashboard', '/golf/forgot-password', '/golf/reset-password', '/golf/joined', '/golf/signups-report'])(
    'the app still reaches %s',
    async (path) => {
      const result = await proxy(request(path, NATIVE_UA));

      expect(result.headers.get('location')).toBeNull();
      expect(updateSession).toHaveBeenCalledTimes(1);
    },
  );

  it('matches whole path segments only', () => {
    expect(isAccountCreationRoute('/golf/signup')).toBe(true);
    expect(isAccountCreationRoute('/golf/signup/step-2')).toBe(true);
    expect(isAccountCreationRoute('/golf/signups')).toBe(false);
    expect(isAccountCreationRoute('/golf/joined')).toBe(false);
    expect(isAccountCreationRoute('/golf/dashboard/settings/staff')).toBe(false);
  });
});
