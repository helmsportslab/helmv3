import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * A link into a page's own section (`/golf/dashboard/settings?section=team`) opens that section after sign in. Only the
 * known view and record keys travel; words someone typed, addresses and tokens are dropped, from `returnTo` and from the
 * sign-in address itself.
 */
const getUser = vi.fn();
const signOut = vi.fn(async () => ({ error: null }));
vi.mock('@supabase/ssr', () => ({ createServerClient: vi.fn(() => ({ auth: { getUser, signOut } })) }));

import { resolveSignInHref } from '@/lib/auth/golf-sign-in-logic';
import { updateSession } from '@/lib/supabase/middleware';

const ORIGIN = 'https://app.example.com';
const ID = '0b6c1d2e-3f40-4a51-8b62-7c83d94e0f15';
const open = async (path: string, cookie = '') => {
  const res = await updateSession(new NextRequest(`${ORIGIN}${path}`, { headers: { 'user-agent': 'Mozilla/5.0 (test)', cookie } }));
  return new URL(res.headers.get('location') ?? 'about:blank');
};
const HOURS_9 = 9 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://xyz.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
});
afterEach(() => vi.unstubAllEnvs());

describe.each([
  ['signed out', { user: null }, ''],
  ['signed out for idling', { user: { id: 'user-1' } }, `sb_last_activity=${Date.now() - HOURS_9}`],
] as const)('a GolfHelm dashboard link, %s', (_name, data, cookie) => {
  beforeEach(() => {
    getUser.mockResolvedValue({ data, error: null });
  });

  it.each([
    '/golf/dashboard/settings?section=team',
    '/golf/dashboard/coachhelm?view=deep-dive',
    '/golf/dashboard/team-hub?tab=travel',
    `/golf/dashboard/stats?player=${ID}&tab=goals`,
    `/golf/dashboard/calendar?event=${ID}`,
    '/golf/dashboard/calendar?date=2026-10-14',
    '/golf/dashboard/stats',
  ])('%s comes back whole, through the welcome', async (link) => {
    const at = await open(link, cookie);
    expect([at.origin, at.pathname]).toEqual([ORIGIN, '/golf/login']);
    expect(at.searchParams.get('returnTo')).toBe(link);
    expect(resolveSignInHref('/golf/dashboard', at.searchParams.get('returnTo'))).toBe(`/golf/welcome?next=${encodeURIComponent(link)}`);
  });

  it.each([
    ['a search', 'roster?search=jordan%40example.test&tab=requests', 'roster?tab=requests'],
    ['a message', `messages?prefill=Sorry+about+today&conversation=${ID}`, `messages?conversation=${ID}`],
    ['a question', 'coachhelm?view=ask&q=how+is+Sam', 'coachhelm?view=ask'],
    ['a token or address', 'settings?token=abc123&token_hash=x&code=y&email=a%40b.test', 'settings'],
    ['a form to open', 'calendar?new=1', 'calendar'],
    ['a person to write to', `messages?player=${ID}`, 'messages'],
    ['an account to write to', `messages?user=${ID}`, 'messages'],
    ['a second value', 'settings?section=team&section=golf', 'settings?section=team'],
  ])('%s is left out of the return and of the sign-in address', async (_what, link, kept) => {
    const at = await open(`/golf/dashboard/${link}`, cookie);
    expect(at.searchParams.get('returnTo')).toBe(`/golf/dashboard/${kept}`);
    expect([...at.searchParams.keys()]).toEqual(cookie ? ['message', 'returnTo'] : ['returnTo']);
  });

  it.each([
    'section=https%3A%2F%2Fevil.example',
    'section=%2F%2Fevil.example',
    'section=%5C%5Cevil.example',
    'section=a%40b.test',
    'section=two%20words',
    'section=team%0Aheader',
    `section=${'a'.repeat(40)}`,
    'player=jordan',
    'date=tomorrow',
    'section=',
  ])('a known key with any other kind of value is dropped: %s', async (query) => {
    expect((await open(`/golf/dashboard/settings?${query}`, cookie)).searchParams.get('returnTo')).toBe('/golf/dashboard/settings');
  });

  it('a returnTo already on the link is never followed', async () => {
    const at = await open('/golf/dashboard/settings?returnTo=https%3A%2F%2Fevil.example', cookie);
    expect(at.searchParams.getAll('returnTo')).toEqual(['/golf/dashboard/settings']);
    expect(at.href).not.toContain('evil');
  });
});

describe('everything else redirects as before', () => {
  beforeEach(() => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  it.each([
    ['/baseball/dashboard/settings?section=team&search=x', '/baseball/login?section=team&search=x&returnTo=%2Fbaseball%2Fdashboard%2Fsettings'],
    ['/baseball/player/today?tab=lift', '/baseball/login?tab=lift&returnTo=%2Fbaseball%2Fplayer%2Ftoday'],
    ['/lifting/dashboard/plans?tab=week', '/lifting/login?tab=week&returnTo=%2Flifting%2Fdashboard%2Fplans'],
    ['/golf/admin/crm?tab=outreach', '/golf/login?tab=outreach&returnTo=%2Fgolf%2Fadmin%2Fcrm'],
    ['/admin/errors?tab=open', '/golf/login?tab=open&returnTo=%2Fadmin%2Ferrors'],
  ])('%s', async (link, to) => {
    const at = await open(link);
    expect(at.pathname + at.search).toBe(to);
  });

  it.each([
    ['/baseball/dashboard/settings?section=team', '/baseball/login?message=session_expired&returnTo=%2Fbaseball%2Fdashboard%2Fsettings'],
    ['/lifting/dashboard/plans?tab=week', '/lifting/login?message=session_expired&returnTo=%2Flifting%2Fdashboard%2Fplans'],
    ['/golf/admin/crm?tab=outreach', '/golf/login?message=session_expired&returnTo=%2Fgolf%2Fadmin%2Fcrm'],
  ])('idle, %s keeps the path alone', async (link, to) => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    const at = await open(link, `sb_last_activity=${Date.now() - HOURS_9}`);
    expect(at.pathname + at.search).toBe(to);
  });
});

describe('someone already signed in who opens the sign-in address', () => {
  beforeEach(() => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1', last_sign_in_at: new Date(Date.now() - 60_000).toISOString() } }, error: null });
  });

  it.each([
    ['/golf/dashboard/settings?section=team', '/golf/dashboard/settings?section=team'],
    ['https://evil.example/golf/dashboard?section=team', '/golf/dashboard'],
    ['//evil.example/golf/dashboard', '/golf/dashboard'],
    ['/\\\\evil.example', '/golf/dashboard'],
    ['/golf/dashboard//evil.example', '/golf/dashboard'],
  ])('%s goes to %s', async (returnTo, to) => {
    const at = await open(`/golf/login?returnTo=${encodeURIComponent(returnTo)}`, `sb_last_activity=${Date.now()}`);
    expect(at.href).toBe(ORIGIN + to);
  });
});
