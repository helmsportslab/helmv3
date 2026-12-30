import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

/**
 * Placeholders audit (3 Dec 2026, #14): a player's badge counts were `count || 0` on a read that failed, so the Team Hub
 * and bell badges went to 0 during a blip while tasks and calendar updates were waiting. A count whose read failed is
 * now null (unknown) and the badge provider holds the count it showed (notification-badge-context.test.tsx); a count
 * that was read, 0 included, is still the count.
 */
let fake: FakeSupabase;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fake }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/resilient-get-user', () => ({ getUserResilient: async () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/auth/verify-player-access', () => ({
  verifyPlayerAccess: async () => ({ allowed: true, reason: 'self' }),
  verifyTeamAccess: async () => ({ allowed: true }),
}));

import { getPlayerNotificationCounts } from '../player-notifications';

const READ_ERROR = { code: '57014', message: 'canceling statement due to statement timeout' };
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function seed(queryErrors?: Record<string, unknown>) {
  fake = createFakeSupabase({
    user: { id: 'u1' },
    queryErrors,
    tables: {
      golf_team_members: [{ id: 'tm1', team_id: 't1', player_id: 'p1', status: 'active' }],
      golf_player_notification_state: [{ player_id: 'p1', last_announcements_seen_at: minutesAgo(600), last_travel_seen_at: minutesAgo(600) }],
      golf_announcements: [{ id: 'a1', team_id: 't1', title: 'Waiver', published_at: minutesAgo(120), requires_acknowledgement: true, is_test: false }],
      golf_announcement_acknowledgements: [],
      golf_announcement_recipients: [],
      golf_task_assignments: [{ id: 'ta1', player_id: 'p1', status: 'pending' }],
      golf_calendar_notifications: [{ id: 'c1', user_id: 'u1', read_at: null, created_at: minutesAgo(30) }],
      golf_travel_itineraries: [{ id: 'tr1', team_id: 't1', created_at: minutesAgo(60) }],
      golf_conversation_participants: [],
    },
  });
}

/** Every list or count read of `table` answers with an error, as PostgREST does on a timeout. */
function failReadsOf(table: string) {
  const from = fake.from.bind(fake);
  const failing = <B extends PromiseLike<unknown>>(query: B): B =>
    new Proxy(query, {
      get: (target, key, receiver) =>
        key === 'then'
          ? (ok?: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data: null, error: READ_ERROR, count: null }).then(ok, bad)
          : Reflect.get(target, key, receiver),
    });
  fake.from = ((t: string) => {
    const real = from(t);
    return t === table ? { ...real, select: (cols?: string) => failing(real.select(cols)) } : real;
  }) as typeof fake.from;
}

const counts = async () => {
  const r = await getPlayerNotificationCounts('p1', 'u1', 't1');
  expect(r.success).toBe(true);
  const d = r.data!;
  return { announcements: d.unreadAnnouncements, tasks: d.pendingTasks, travel: d.unseenTravel, calendar: d.calendarNotifications };
};

afterEach(() => vi.clearAllMocks());

describe('CH-1212 a player badge count whose read failed is unknown, never 0 (placeholders #14)', () => {
  it('every read answering gives every count', async () => {
    seed();
    expect(await counts()).toEqual({ announcements: 1, tasks: 1, travel: 1, calendar: 1 });
  });

  it.each([
    ['golf_task_assignments', { tasks: null }],
    ['golf_calendar_notifications', { calendar: null }],
    ['golf_travel_itineraries', { travel: null }],
    ['golf_announcements', { announcements: null }],
    ['golf_announcement_acknowledgements', { announcements: null }],
    ['golf_announcement_recipients', { announcements: null }],
  ] as const)('a failed %s read leaves that count unknown and the others standing', async (table, missing) => {
    seed();
    failReadsOf(table);
    expect(await counts()).toEqual({ announcements: 1, tasks: 1, travel: 1, calendar: 1, ...missing });
  });

  it('when the player last looked can’t be read, travel and posts are unknown, not all counted as new', async () => {
    seed({ golf_player_notification_state: READ_ERROR });
    expect(await counts()).toMatchObject({ travel: null, announcements: null });
  });

  it('a read that answered with nothing is 0, not unknown', async () => {
    fake = createFakeSupabase({ user: { id: 'u1' }, tables: { golf_team_members: [{ id: 'tm1', team_id: 't1', player_id: 'p1', status: 'active' }] } });
    expect(await counts()).toEqual({ announcements: 0, tasks: 0, travel: 0, calendar: 0 });
  });
});
