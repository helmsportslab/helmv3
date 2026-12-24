// =============================================================================
// Recruiting follows the dashboard layout's role.
//
// Recruiting is a coach screen. Clubhouse Recruiting is drawn only when the
// dashboard layout's role (getGolfDashboardRole, computed for real here from the
// session's profiles) is the coach's. A user whose coach row was never onboarded
// beside an onboarded player profile is on the player dashboard, so never gets
// coach Recruiting: the Clubhouse frame shows them its coach-only state. The
// page's own coach check is unchanged.
// =============================================================================

import { describe, it, expect, vi, beforeEach } from 'vitest';

type Profile = { id: string; onboarding_completed: boolean } | null;

const mocks = vi.hoisted(() => ({
  session: { userId: 'u-1', role: 'coach' as 'coach' | 'player', coach: null as Profile, player: null as Profile },
  getRecruits: vi.fn(async () => ({ success: true, data: [] })),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

function ClubhouseRecruitingRoute() {
  return null;
}

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn(async () => mocks.session) }));
vi.mock('@/clubhouse/routes/recruiting', () => ({ ClubhouseRecruitingRoute }));
vi.mock('@/app/golf/actions/recruiting', () => ({ getRecruits: mocks.getRecruits }));

import RecruitingPage from '../page';

type El = { type: unknown; props: Record<string, unknown> };

beforeEach(() => {
  mocks.redirect.mockClear();
  mocks.getRecruits.mockClear();
});

describe('Recruiting (coach only)', () => {
  it('a dual-profile user on the coach dashboard gets Clubhouse Recruiting', async () => {
    mocks.session = { userId: 'u-1', role: 'coach', coach: { id: 'c-1', onboarding_completed: true }, player: { id: 'p-1', onboarding_completed: true } };
    expect(((await RecruitingPage({ searchParams: Promise.resolve({}) })) as El).type).toBe(ClubhouseRecruitingRoute);
    expect(mocks.getRecruits).not.toHaveBeenCalled();
  });

  it('a dual-profile user on the player dashboard never gets coach Recruiting, and nothing is read for them', async () => {
    mocks.session = { userId: 'u-1', role: 'coach', coach: { id: 'c-1', onboarding_completed: false }, player: { id: 'p-1', onboarding_completed: true } };
    expect(await RecruitingPage({ searchParams: Promise.resolve({}) })).toBeNull();
    expect(mocks.getRecruits).not.toHaveBeenCalled();
  });

  it('a player-only session is still sent Home before any Clubhouse decision', async () => {
    mocks.session = { userId: 'u-1', role: 'player', coach: null, player: { id: 'p-1', onboarding_completed: true } };
    await expect(RecruitingPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/golf/dashboard');
  });
});
