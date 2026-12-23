/**
 * The bell's number and its "older" summary row.
 *
 * A chat message is already counted by Messages, so the bell's number leaves message rows out; the rows stay in the
 * list. Rows older than the cutoff collapse into one summary, which says what they are instead of calling all of them
 * calendar updates.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

const world = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => world.client) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => world.client) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/app/actions/messages', () => ({ getGolfActiveTeamConversationIds: vi.fn(async () => null) }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyPlayerAccess: vi.fn(async () => ({ allowed: true, reason: 'self' })), verifyTeamAccess: vi.fn(async () => ({ allowed: true })) }));

import { getUnifiedNotifications } from '../unified-notifications';
import { getCoachNotificationCounts } from '../coach-notifications';
import { getPlayerNotificationCounts } from '../player-notifications';

const USER = 'user-1';
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
let n = 0;
const row = (notification_type: string, age: number, read = false) => ({
  id: `r${(n += 1)}`,
  user_id: USER,
  notification_type,
  title: notification_type,
  message: 'words',
  action_url: '/golf/dashboard/messages',
  created_at: daysAgo(age),
  read_at: read ? daysAgo(age) : null,
});

function seed(calendar: ReturnType<typeof row>[]) {
  world.client = createFakeSupabase({
    user: { id: USER },
    tables: {
      golf_calendar_notifications: calendar,
      notifications: [],
      golf_team_members: [{ id: 'm1', team_id: 't1', player_id: 'p1', status: 'active' }],
    },
  });
}

beforeEach(() => vi.clearAllMocks());

describe('the bell number leaves chat messages out', () => {
  const rows = () => [row('message', 1), row('message', 2), row('event_reminder_24h', 1)];

  it('the feed counts the reminder only, and still lists the messages', async () => {
    seed(rows());
    const res = await getUnifiedNotifications({ limit: 30 });
    expect(res.data?.unreadCount).toBe(1);
    expect(res.data?.items.filter((i) => i.category === 'messages')).toHaveLength(2);
  });

  it('the coach badge poll counts the reminder only', async () => {
    seed(rows());
    const res = await getCoachNotificationCounts(USER);
    expect(res.data?.calendarNotifications).toBe(1);
  });

  it('the player badge poll counts the reminder only', async () => {
    seed(rows());
    const res = await getPlayerNotificationCounts('p1', USER, 't1');
    expect(res.data?.calendarNotifications).toBe(1);
  });
});

describe('the summary of older bell rows says what they are', () => {
  const older = async (rows: ReturnType<typeof row>[]) => {
    seed(rows);
    const res = await getUnifiedNotifications({ limit: 30 });
    return res.data?.items.find((i) => i.id === 'calendar-older-summary');
  };

  it('only messages: called messages, and opens Messages', async () => {
    const summary = await older([row('message', 40), row('message', 41, true), row('message', 50)]);
    expect(summary).toMatchObject({ title: '3 older messages', category: 'messages', action_url: '/golf/dashboard/messages' });
  });

  it('a mix: one count, with each kind named, opening where most of them are', async () => {
    const summary = await older([
      row('message', 40),
      row('message', 41),
      row('message', 42),
      row('event_updated', 45),
      row('announcement', 45),
      row('task_assigned', 45),
      row('task_assigned', 46),
    ]);
    expect(summary?.title).toBe('7 older updates');
    expect(summary?.body).toBe('3 messages, 1 calendar update, 1 announcement and 2 tasks from more than 30 days ago.');
    expect(summary?.action_url).toBe('/golf/dashboard/messages');
  });
});
