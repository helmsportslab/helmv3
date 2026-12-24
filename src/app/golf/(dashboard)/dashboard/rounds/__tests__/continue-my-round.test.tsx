/** "Continue my round" (Siri, Shortcuts) resolves to the signed-in player's own unfinished round. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isRebuilt } from '@/clubhouse/shell/nav';

const at = vi.hoisted(() => ({
  session: null as null | { userId: string; player: { id: string } | null },
  role: 'player',
  row: null as null | { id: string },
  error: null as null | { message: string },
  filters: [] as Array<[string, unknown]>,
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => at.session }));
vi.mock('@/lib/auth/get-golf-dashboard-role', () => ({ getGolfDashboardRole: async () => at.role }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const q = {
      from: () => q,
      select: () => q,
      eq: (column: string, value: unknown) => {
        at.filters.push([column, value]);
        return q;
      },
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: at.row, error: at.error }),
    };
    return q;
  },
}));

import ContinueMyRoundPage from '../continue/page';

beforeEach(() => {
  at.session = { userId: 'u1', player: { id: 'p1' } };
  at.role = 'player';
  at.row = { id: 'r9' };
  at.error = null;
  at.filters = [];
});

describe('/golf/dashboard/rounds/continue', () => {
  it('opens the player’s own unfinished round', async () => {
    await expect(ContinueMyRoundPage()).rejects.toThrow('redirect:/golf/dashboard/rounds/continue/r9');
    expect(at.filters).toEqual([['player_id', 'p1'], ['status', 'in_progress'], ['is_test', false]]);
  });

  it('goes to the library with no round, and for a coach', async () => {
    at.row = null;
    await expect(ContinueMyRoundPage()).rejects.toThrow('redirect:/golf/dashboard/rounds');
    at.role = 'coach';
    at.row = { id: 'r9' };
    await expect(ContinueMyRoundPage()).rejects.toThrow(/redirect:\/golf\/dashboard\/rounds$/);
  });

  it('asks a signed-out person to sign in, and says a failed read failed', async () => {
    at.session = null;
    await expect(ContinueMyRoundPage()).rejects.toThrow('redirect:/golf/login');
    at.session = { userId: 'u1', player: { id: 'p1' } };
    at.error = { message: 'down' };
    await expect(ContinueMyRoundPage()).rejects.toThrow('Couldn\'t find your round');
  });
});

it('the frame renders the segment for either role, so the redirect can fire', () => {
  // Left out of the rebuilt patterns, the frame drew "Rounds isn’t available here" and dropped the page.
  expect(isRebuilt('/golf/dashboard/rounds/continue', 'player')).toBe(true);
  expect(isRebuilt('/golf/dashboard/rounds/continue', 'coach')).toBe(true);
});
