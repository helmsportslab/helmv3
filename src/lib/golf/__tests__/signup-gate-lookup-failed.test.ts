/**
 * @vitest-environment node
 *
 * A code whose lookup failed is not a wrong code. The gate still lets nobody through on it, and a throttled try still
 * reads as no match.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Answer = { data: unknown; error: { message: string } | null } | 'throws' | Promise<unknown>;
const answers = vi.hoisted(() => ({ golf_teams: null as unknown, golf_staff_invite_codes: null as unknown }));
const allowed = vi.hoisted(() => ({ value: true, wait: null as Promise<void> | null }));
const jar = vi.hoisted(() => new Map<string, string>());
const logged = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  headers: async () => new Map([['x-forwarded-for', '203.0.113.9']]),
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n) } : undefined), set: (n: string, v: string) => void jar.set(n, v) }),
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: logged, logServerException: logged, logServerEvent: vi.fn(async () => undefined) }));
vi.mock('@/lib/auth/supabase-rate-limit', () => ({
  RATE_LIMITS: { SIGNUP: { maxAttempts: 10 }, SIGNUP_SAME_CODE: { maxAttempts: 60 }, SIGNUP_ALL: { maxAttempts: 200 } },
  checkRateLimit: async () => {
    await allowed.wait;
    return { allowed: allowed.value, remaining: 5, resetAt: 0 };
  },
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: 'golf_teams' | 'golf_staff_invite_codes') => {
      const q = {
        select: () => q,
        eq: () => q,
        limit: () => q,
        maybeSingle: async () => {
          const a = answers[table] as Answer;
          if (a === 'throws') throw new Error('fetch failed');
          return a;
        },
      };
      return q;
    },
  }),
}));

import { validateAccessCode } from '@/app/golf/actions/access-code';
import { grantSignupAccess, verifySignupGate } from '../signup-gate';

const NONE: Answer = { data: null, error: null };
const DOWN: Answer = { data: null, error: { message: 'connection refused' } };
const TEAM: Answer = { data: { id: 't1', name: 'Varsity Golf' }, error: null };
const STAFF: Answer = { data: { code: 'STAFF234', expires_at: '2999-01-01T00:00:00Z' }, error: null };
const set = (team: Answer, staff: Answer) => Object.assign(answers, { golf_teams: team, golf_staff_invite_codes: staff });

beforeEach(() => {
  allowed.value = true;
  allowed.wait = null;
  jar.clear();
  logged.mockReset();
  logged.mockResolvedValue(undefined);
});

describe('a code that could not be looked up', () => {
  it.each([
    ['the team lookup answers with an error', DOWN, NONE],
    ['the team lookup throws', 'throws', NONE],
    ['the staff lookup answers with an error and no team has the code', NONE, DOWN],
    ['both fail', DOWN, 'throws'],
  ] as Array<[string, Answer, Answer]>)('reads as unchecked, and opens nothing: %s', async (_name, team, staff) => {
    set(team, staff);
    expect(await validateAccessCode('K7PQX4MN')).toEqual({ scope: 'unchecked', teamName: null });
    expect(await grantSignupAccess('K7PQX4MN')).toBe(false);
    expect(jar.size).toBe(0);
    jar.set('helm_golf_signup_gate', 'K7PQX4MN');
    expect(await verifySignupGate()).toEqual({ passed: false, teamJoinCode: null, staffInviteCode: null });
  });

  it('is logged without the code', async () => {
    set(DOWN, NONE);
    await validateAccessCode('K7PQX4MN');
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain('K7PQX4MN');
  });
});

describe('a check that gets no answer', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('ends within 10 seconds as unchecked, and an answer that comes later opens nothing', async () => {
    let answer: (a: unknown) => void = () => {};
    set(new Promise((resolve) => (answer = resolve)), NONE);
    const said = vi.fn();
    void validateAccessCode('K7PQX4MN').then(said);
    await vi.advanceTimersByTimeAsync(9_500);
    expect(said).toHaveBeenCalledWith({ scope: 'unchecked', teamName: null });
    answer(TEAM);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(jar.size).toBe(0);
  });

  it('does not wait for its own log, and names the time limit in it', async () => {
    logged.mockImplementation(() => new Promise(() => {}));
    set(new Promise(() => {}), NONE);
    const said = vi.fn();
    void validateAccessCode('K7PQX4MN').then(said);
    await vi.advanceTimersByTimeAsync(9_500);
    expect(said).toHaveBeenCalledWith({ scope: 'unchecked', teamName: null });
    expect(JSON.stringify(logged.mock.calls)).toContain('no answer in time');
    expect(JSON.stringify(logged.mock.calls)).not.toContain('K7PQX4MN');
  });

  it('covers the wait before the lookup too', async () => {
    allowed.wait = new Promise(() => {});
    set(TEAM, NONE);
    const said = vi.fn();
    void validateAccessCode('K7PQX4MN').then(said);
    await vi.advanceTimersByTimeAsync(9_500);
    expect(said).toHaveBeenCalledWith({ scope: 'unchecked', teamName: null });
  });

  it('a slow answer inside the limit still counts', async () => {
    set(new Promise((resolve) => setTimeout(() => resolve(TEAM), 5_000)), NONE);
    const said = vi.fn();
    void validateAccessCode('K7PQX4MN').then(said);
    await vi.advanceTimersByTimeAsync(5_500);
    expect(said).toHaveBeenCalledWith({ scope: 'roster', teamName: 'Varsity Golf' });
    expect(jar.size).toBe(1);
  });
});

describe('what stays as it was', () => {
  it('a code that was looked up and names nothing is no match', async () => {
    set(NONE, NONE);
    expect(await validateAccessCode('K7PQX4MN')).toEqual({ scope: 'invalid', teamName: null });
  });

  it('an expired staff code is no match', async () => {
    set(NONE, { data: { code: 'STAFF234', expires_at: '2000-01-01T00:00:00Z' }, error: null });
    expect(await validateAccessCode('STAFF234')).toEqual({ scope: 'invalid', teamName: null });
  });

  it('a throttled try is no match, even while the lookup is down', async () => {
    allowed.value = false;
    set(DOWN, DOWN);
    expect(await validateAccessCode('K7PQX4MN')).toEqual({ scope: 'invalid', teamName: null });
  });

  it('a code one lookup finds still works while the other is down', async () => {
    set(TEAM, DOWN);
    expect(await validateAccessCode('K7PQX4MN')).toEqual({ scope: 'roster', teamName: 'Varsity Golf' });
    set(DOWN, STAFF);
    expect(await validateAccessCode('STAFF234')).toEqual({ scope: 'staff', teamName: null });
  });
});
