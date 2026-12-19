import { beforeEach, describe, expect, it, vi } from 'vitest';

// One render: `cache()` hands every caller the same value for as long as the render lasts. The test stands in for it with a
// single remembered result, and `renders.fresh()` starts the next render.
const renders = vi.hoisted(() => {
  const state = { memo: new Map<unknown, unknown>(), on: true };
  return { state, fresh: () => state.memo.clear() };
});
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    cache: <A extends unknown[], R>(fn: (...a: A) => R) =>
      (...a: A): R => {
        if (!renders.state.on) return fn(...a);
        const key = JSON.stringify(a);
        if (!renders.state.memo.has(key)) renders.state.memo.set(key, fn(...a));
        return renders.state.memo.get(key) as R;
      },
  };
});
vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { homeClock } from '../home-clock';
import { loadPlayerTeamZone } from '../season-figures';
import { loadTeamZone } from '../season';
import { readTeamTimezone } from '../team-timezone';

/** A client that counts the golf_team_settings reads and answers the member lookup the player's zone needs. */
function client(tz: string | null = 'America/Chicago') {
  const calls = { settings: 0 };
  const chain = (table: string, answer: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
    q.maybeSingle = () => {
      if (table === 'golf_team_settings') calls.settings++;
      return Promise.resolve(answer);
    };
    return q;
  };
  const sb = {
    from: (table: string) =>
      chain(table, table === 'golf_team_members' ? { data: { team_id: 't1' }, error: null } : { data: { timezone: tz }, error: null }),
  };
  return { sb: sb as never, calls };
}

describe('the team zone is read once per request (Sentry N+1 1G6, GET /golf/dashboard, golf_team_settings x6)', () => {
  beforeEach(() => {
    renders.state.on = true;
    renders.fresh();
  });

  it('the shell, the clock, the season and the player themes share one read, and each still gets the zone', async () => {
    const { sb, calls } = client();
    const [shell, clock, season, player] = await Promise.all([
      readTeamTimezone(sb, 't1'),
      homeClock(sb, 't1', new Date('2026-12-18T23:00:00Z')),
      loadTeamZone(sb, 't1', 'home'),
      loadPlayerTeamZone(sb, 'p1', 'home'),
    ]);
    expect(calls.settings).toBe(1);
    expect(shell.data?.timezone).toBe('America/Chicago');
    expect(clock.tz).toBe('America/Chicago');
    expect(season).toBe('America/Chicago');
    expect(player).toBe('America/Chicago');
  });

  it('another team is its own read, and the next request reads again', async () => {
    const { sb, calls } = client();
    await Promise.all([loadTeamZone(sb, 't1', 'home'), loadTeamZone(sb, 't2', 'home'), loadTeamZone(sb, 't1', 'home')]);
    expect(calls.settings).toBe(2);
    renders.fresh();
    await loadTeamZone(sb, 't1', 'home');
    expect(calls.settings).toBe(3);
  });

  it('outside a render nothing is shared: every call reads, as before (a server action, a test)', async () => {
    renders.state.on = false;
    const { sb, calls } = client();
    await Promise.all([loadTeamZone(sb, 't1', 'home'), loadTeamZone(sb, 't1', 'home'), loadTeamZone(sb, 't1', 'home')]);
    expect(calls.settings).toBe(3);
  });

  it('a team with no stored zone, or a stored value that is not a zone, still falls back to Eastern', async () => {
    expect(await loadTeamZone(client(null).sb, 't1', 'home')).toBe('America/New_York');
    renders.fresh();
    expect(await loadTeamZone(client('Mars/Olympus').sb, 't1', 'home')).toBe('America/New_York');
  });
});
