/**
 * SET-C7 (settings-18): the bell showed the same line over and over, because every run of the nightly jobs added a new one.
 * An unread notice of the same kind is now brought up to date, and goal suggestions are announced once a week.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; read_at: string | null; created_at: string; data: Record<string, unknown> };

const store: {
  notices: Row[];
  suggestions: Array<{ id: string; player_id: string; state: string; suggested_at: string }>;
  failLookup: boolean;
} = { notices: [], suggestions: [], failLookup: false };

/** Both players turned team standing on: it is off until somebody does (`DEFAULT_CHANNELS`). Every other kind is on its default. */
const savedChoices = ['p1', 'p2'].map((player_id) => ({
  player_id,
  quiet_mode: false,
  prefs: { standing_percentile_changed: { push: false, email: false, in_app: true } },
}));

/** Just enough of a query for these reads and writes: filters are collected, then run over the rows. */
function query<T extends Record<string, unknown>>(rows: T[], after: (hit: T[]) => unknown = (hit) => ({ data: hit, error: null })) {
  const tests: Array<(row: T) => boolean> = [];
  let sorted: string | null = null;
  const hit = () => {
    const found = rows.filter((row) => tests.every((test) => test(row)));
    return sorted ? [...found].sort((a, b) => String(b[sorted!]).localeCompare(String(a[sorted!]))) : found;
  };
  const q = {
    eq: (key: string, value: unknown) => (tests.push((row) => row[key] === value), q),
    is: (key: string, value: unknown) => (tests.push((row) => row[key] === value), q),
    gte: (key: string, value: string) => (tests.push((row) => String(row[key]) >= value), q),
    contains: (key: string, part: Record<string, unknown>) => (
      tests.push((row) => Object.entries(part).every(([k, v]) => (row[key] as Record<string, unknown>)?.[k] === v)), q
    ),
    order: (key: string, options?: { ascending?: boolean }) => ((sorted = options?.ascending === false ? key : null), q),
    range: async (from: number, to: number) => after(hit().slice(from, to + 1)),
    limit: async (count: number) => after(hit().slice(0, count)),
    select: async () => after(hit()),
    maybeSingle: async () => ({ data: hit()[0] ?? null, error: null }),
  };
  return q;
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'golf_player_notification_state') return { select: () => query(savedChoices) };
      if (table === 'golf_players') {
        return { select: () => query([{ id: 'p1', user_id: 'u1', users: { email: null } }, { id: 'p2', user_id: 'u2', users: { email: null } }]) };
      }
      if (table === 'golf_goal_suggestions') return { select: () => query(store.suggestions) };
      if (table === 'notifications') {
        return {
          select: () =>
            query(store.notices, (hit) => (store.failLookup ? { data: null, error: { message: 'timeout' } } : { data: hit, error: null })),
          update: (values: Record<string, unknown>) =>
            query(store.notices, (hit) => {
              for (const row of hit) Object.assign(row, values);
              return { data: hit, error: null };
            }),
          insert: async (row: Record<string, unknown>) => {
            store.notices.push({ id: `n${store.notices.length + 1}`, read_at: null, created_at: new Date().toISOString(), data: {}, ...row });
            return { error: null };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  }),
}));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: vi.fn() }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (_type: string, run: () => unknown) => run() }));
vi.mock('@/lib/coachhelm/v3/goals/suggestion-writer', async (original) => ({
  ...((await original()) as object),
  runSuggestionWriter: vi.fn(async () => ({ per_player: [{ player_id: 'p1', inserted: 1, metric_ids: ['sg_putting'] }], suggestions_inserted: 1 })),
}));

import { GET } from '@/app/api/cron/v3/goal-suggestions-write/route';
import {
  notifyCoachAssignedGoal,
  notifyEngineSuggestedGoals,
  notifyRoundReviewReady,
  notifyStandingPercentileChanged,
} from '@/lib/coachhelm/v3/notifications/notify';

const runJobOn = async (day: string) => {
  vi.setSystemTime(new Date(`${day}T03:20:00Z`));
  const answer = await GET(
    new NextRequest('http://x/api/cron/v3/goal-suggestions-write', { headers: { authorization: 'Bearer cron-secret-value' } }),
  );
  expect(answer.status).toBe(200);
};
const suggested = (id: string, day: string, player = 'p1', state = 'pending') =>
  store.suggestions.push({ id, player_id: player, state, suggested_at: `${day}T03:20:00.000Z` });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  process.env.CRON_SECRET = 'cron-secret-value';
  store.notices = [];
  store.suggestions = [];
  store.failLookup = false;
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.CRON_SECRET;
});

describe('the goals job', () => {
  it('leaves one unread line after two weeks for a player who reads nothing', async () => {
    suggested('s1', '2026-12-10');
    await runJobOn('2026-12-14'); // Monday
    suggested('s2', '2026-12-16');
    suggested('s3', '2026-12-18');
    await runJobOn('2026-12-21'); // Monday
    expect(store.notices).toHaveLength(1);
    expect(store.notices[0]).toMatchObject({
      body: 'CoachHelm has 2 new goals for you to review.',
      created_at: '2026-12-21T03:20:00.000Z',
      read_at: null,
    });
  });

  it('says nothing on the other days of the week', async () => {
    suggested('s1', '2026-12-15');
    await runJobOn('2026-12-15'); // Tuesday
    await runJobOn('2026-12-16');
    expect(store.notices).toHaveLength(0);
  });

  it('counts only what still waits on the player', async () => {
    suggested('s1', '2026-12-16');
    suggested('s2', '2026-12-16', 'p1', 'accepted');
    suggested('s3', '2026-12-16', 'p2', 'dismissed');
    suggested('s4', '2026-12-01');
    await runJobOn('2026-12-21');
    expect(store.notices.map((row) => [row.user_id, row.body])).toEqual([['u1', 'CoachHelm has 1 new goal for you to review.']]);
  });
});

describe('an unread notice of the same kind', () => {
  it('is updated, and one already read is left alone', async () => {
    await notifyStandingPercentileChanged({ player_id: 'p1', direction: 'down' });
    await notifyStandingPercentileChanged({ player_id: 'p1', direction: 'up' });
    expect(store.notices.map((row) => row.title)).toEqual(['You moved up in team standing']);
    store.notices[0]!.read_at = '2026-12-20T00:00:00.000Z';
    await notifyStandingPercentileChanged({ player_id: 'p1', direction: 'down' });
    expect(store.notices).toHaveLength(2);
    expect(store.notices[0]).toMatchObject({ title: 'You moved up in team standing' });
  });

  it("never touches another player's or another kind", async () => {
    await notifyStandingPercentileChanged({ player_id: 'p1', direction: 'up' });
    await notifyStandingPercentileChanged({ player_id: 'p2', direction: 'up' });
    await notifyEngineSuggestedGoals({ player_id: 'p1', count: 1 });
    expect(store.notices).toHaveLength(3);
  });

  it('keeps one line for each round and each goal', async () => {
    await notifyRoundReviewReady({ player_id: 'p1', round_id: 'r1' });
    await notifyRoundReviewReady({ player_id: 'p1', round_id: 'r2' });
    await notifyRoundReviewReady({ player_id: 'p1', round_id: 'r1' });
    await notifyCoachAssignedGoal({ player_id: 'p1', goal_id: 'g1', goal_title: 'Putts per round' });
    await notifyCoachAssignedGoal({ player_id: 'p1', goal_id: 'g2', goal_title: 'Greens hit' });
    expect(store.notices.map((row) => row.data.roundId ?? row.data.goalId)).toEqual(['r1', 'r2', 'g1', 'g2']);
  });

  it('still arrives when the unread one cannot be looked up', async () => {
    store.failLookup = true;
    await notifyStandingPercentileChanged({ player_id: 'p1', direction: 'up' });
    expect(store.notices).toHaveLength(1);
  });
});
