import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * ALL-C34: an old GolfHelm address answers with one 307 to its final page and no page of its own, for the reader's role.
 * Its layout's redirect came after the 200 had begun to stream, so the browser loaded two pages.
 */
type Read = { data: object | null; error: object | null };
let coach: Read;
let player: Read;
const reads: string[] = [];
const getUser = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser, signOut: vi.fn() },
    from: (table: string) => {
      reads.push(table);
      return { select: () => ({ eq: () => ({ maybeSingle: async () => (table === 'golf_coaches' ? coach : player) }) }) };
    },
  })),
}));

import { updateSession } from '@/lib/supabase/middleware';

const none: Read = { data: null, error: null };
const row: Read = { data: { id: 'x', onboarding_completed: true }, error: null };
const PID = '0b6c1d2e-3f40-4a51-8b62-7c83d94e0f15';
const open = (path: string) =>
  updateSession(new NextRequest(`https://app.example.com/golf/dashboard/${path}`, { headers: { 'user-agent': 'Mozilla/5.0 (test)', cookie: `sb_last_activity=${Date.now()}` } }));
const where = (res: Response) => (res.headers.get('location') ?? '').replace('https://app.example.com', '');

beforeEach(() => {
  reads.length = 0;
  coach = none;
  player = none;
  getUser.mockResolvedValue({ data: { user: { id: 'user-1', last_sign_in_at: new Date(Date.now() - 60_000).toISOString() } }, error: null });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://xyz.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
});
afterEach(() => vi.unstubAllEnvs());

describe('an old address is one redirect', () => {
  it.each([
    ['team', '/golf/dashboard/settings?section=team', '/golf/dashboard/settings?section=golf'],
    ['intelligence?view=chat', '/golf/dashboard/coachhelm?view=ask', '/golf/dashboard/coachhelm'],
    [`roster/${PID}`, `/golf/dashboard/stats?player=${PID}`, '/golf/dashboard/roster'],
    ['coachhelm/chat?q=hi', '/golf/dashboard/coachhelm?view=ask&q=hi', '/golf/dashboard/coachhelm'],
  ])('%s', async (path, forCoach, forPlayer) => {
    coach = row;
    let res = await open(path);
    expect([res.status, where(res), res.body]).toEqual([307, forCoach, null]);
    coach = none;
    player = row;
    res = await open(path);
    expect([res.status, where(res), res.body]).toEqual([307, forPlayer, null]);
  });

  it('a profile read that fails leaves the address to its layout', async () => {
    coach = { data: null, error: { message: 'timeout' } };
    player = row;
    expect((await open('team')).status).toBe(200);
  });

  it('an ordinary page costs no profile read', async () => {
    coach = row;
    expect((await open('stats')).status).toBe(200);
    expect(reads).toEqual([]);
  });
});
