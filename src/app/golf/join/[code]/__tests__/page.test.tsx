/**
 * @vitest-environment node
 *
 * /golf/join/[code]: the code in the address is whatever was pasted. Whatever it holds, the redirects it feeds carry one
 * code and nothing else (no extra parameter, no other destination), in any case, with spaces or dashes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

class Redirected extends Error {
  constructor(public to: string) {
    super(to);
  }
}
const redirect = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  authError: null as unknown,
  team: [] as unknown[],
  teamError: null as unknown,
  player: null as unknown,
  place: null as unknown,
  placeError: null as unknown,
}));
const logServerError = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));

vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));
vi.mock('@/lib/golf/coach-entry-path', () => ({ resolveGolfCoachEntry: vi.fn() }));
vi.mock('@/clubhouse/routes/auth', () => ({ ClubhouseJoinInvalidRoute: () => 'invalid', ClubhouseJoinTeamRoute: () => 'team', ClubhouseJoinUncheckedRoute: () => 'unchecked' }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user }, error: state.authError }) },
    rpc: async () => (state.teamError ? { data: null, error: state.teamError } : { data: state.team, error: null }),
    from: (table: string) => {
      const read = () => (table === 'golf_team_members' ? { data: state.place, error: state.placeError } : { data: table === 'golf_players' ? state.player : null, error: null });
      const chain = { select: () => chain, eq: () => chain, limit: () => chain, maybeSingle: async () => read() };
      return chain;
    },
  }),
}));

import Page from '../page';

beforeEach(() => {
  redirect.mockReset();
  redirect.mockImplementation((to: string) => {
    throw new Redirected(to);
  });
  state.user = null;
  state.authError = null;
  state.team = [];
  state.teamError = null;
  state.player = null;
  state.place = null;
  state.placeError = null;
  logServerError.mockClear();
});

const go = async (code: string) => {
  try {
    await Page({ params: Promise.resolve({ code }) });
  } catch (e) {
    if (e instanceof Redirected) return e.to;
    throw e;
  }
  return null;
};

describe('a signed-out visitor is sent to sign up with the code, and only the code', () => {
  it('lower case, a dash and a space become one clean code', async () => {
    expect(await go('k7pq-x4mn%20')).toBe('/golf/signup?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
  });

  it('a pasted "&next=" cannot add a parameter or a destination', async () => {
    const to = await go(encodeURIComponent('K7PQX4MN&returnTo=https://evil.test'));
    expect(to).not.toContain('evil');
    expect(new URL(to!, 'https://app.test').searchParams.get('next')).toBeNull();
    expect(new URL(to!, 'https://app.test').searchParams.get('returnTo')).toMatch(/^\/golf\/join\/[A-Z0-9]+$/);
  });

  it('a malformed escape does not throw', async () => {
    await expect(go('%E0%A4%A')).resolves.toMatch(/^\/golf\/signup\?returnTo=/);
  });
});

describe('a new player is sent on to onboarding with the code encoded', () => {
  it('once the code names a team', async () => {
    state.user = { id: 'u1', email: 'a@school.test' };
    state.team = [{ id: 't1', name: 'Men’s Golf' }];
    expect(await go('k7pqx4mn')).toBe('/golf/player?joinCode=K7PQX4MN');
  });
});

/** What the page drew: the stub routes stand for themselves by name ('invalid', 'unchecked', 'team'). */
const drawn = async (code: string) => {
  const el = (await Page({ params: Promise.resolve({ code }) })) as { type: () => string };
  return el.type();
};

describe('CH-15291 a code that could not be checked is never a code that names no team', () => {
  beforeEach(() => {
    state.user = { id: 'u1', email: 'a@school.test' };
  });

  it('CH-15291 a lookup that failed says it couldn’t check the code, and is logged', async () => {
    state.teamError = { code: '57014', message: 'statement timeout' };
    expect(await drawn('k7pqx4mn')).toBe('unchecked');
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('team code lookup failed'), expect.objectContaining({ action: 'golf.join.lookup' }));
  });

  it('CH-15935 a lookup that answered with no team is still the wrong code', async () => {
    state.team = [];
    expect(await drawn('k7pqx4mn')).toBe('invalid');
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('CH-15291 an auth server that is down is a check that could not run, never a sign-up redirect', async () => {
    state.user = null;
    state.authError = { name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' };
    expect(await drawn('k7pqx4mn')).toBe('unchecked');
    expect(redirect).not.toHaveBeenCalled();
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('session check failed'), expect.objectContaining({ action: 'golf.join.auth' }), 'error');
  });

  it('a session the auth server ruled invalid is signed out, and logged', async () => {
    state.user = null;
    state.authError = { name: 'AuthApiError', status: 403, message: 'invalid JWT' };
    expect(await go('k7pqx4mn')).toBe('/golf/signup?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('treated as signed out'), expect.objectContaining({ action: 'golf.join.auth' }), 'warning');
  });

  it('no session at all is a signed-out visitor, with nothing logged', async () => {
    const { AuthSessionMissingError } = await import('@supabase/supabase-js');
    state.user = null;
    state.authError = new AuthSessionMissingError();
    expect(await go('k7pqx4mn')).toBe('/golf/signup?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
    expect(logServerError).not.toHaveBeenCalled();
  });
});

describe('CH-15983 the team a player is on now is said before they press Join (login-14)', () => {
  const current = async () => {
    const el = (await Page({ params: Promise.resolve({ code: 'k7pqx4mn' }) })) as { props: { currentTeam: string | null } };
    return el.props.currentTeam;
  };
  beforeEach(() => {
    state.user = { id: 'u1', email: 'a@school.test' };
    state.team = [{ id: 't1', name: 'Men’s Golf' }];
    state.player = { id: 'p1', first_name: 'Sam', last_name: 'Lee', graduation_year: 2029, onboarding_completed: true };
  });

  it('names another team, and says nothing for this team or none', async () => {
    state.place = { team_id: 't9', team: { name: 'Junior Varsity' } };
    expect(await current()).toBe('Junior Varsity');
    state.place = { team_id: 't1', team: { name: 'Men’s Golf' } };
    expect(await current()).toBeNull();
    state.place = null;
    expect(await current()).toBeNull();
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('a read that failed is logged and never blocks the page', async () => {
    state.placeError = { code: '57014', message: 'statement timeout' };
    expect(await current()).toBeNull();
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('current team read failed'), expect.objectContaining({ action: 'golf.join.currentTeam' }), 'warning');
  });
});
