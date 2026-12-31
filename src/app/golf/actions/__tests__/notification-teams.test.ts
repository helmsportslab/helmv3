import { afterEach, describe, expect, it, vi } from 'vitest';
import { relinkFor } from '@/clubhouse/shell/relink';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';
import { conversationIdOf, forTeam, type UnifiedNotificationItem } from '../unified-notifications-model';

/**
 * Coach audit 13 Nov 2026 (§2 Notifications, §7 Team Hub): with Guilford active, the bell and Team Hub's Updates showed
 * Demo University items ("Message from Cole Bennett", "Audit Testplayer has joined Demo University Golf") with nothing to
 * say whose they were. Neither notifications table has a team, so the feed reads it from what each row points at: a
 * message's conversation, or the team a row's data names. A row that points at no team (a direct message) has none.
 */
let fake: FakeSupabase;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { getUnifiedNotifications, markNotificationRead } from '../unified-notifications';

const GUILFORD = '11111111-1111-4111-8111-111111111111';
const DEMO = '22222222-2222-4222-8222-222222222222';
const DEMO_CONV = '33333333-3333-4333-8333-333333333333';
const DM_CONV = '44444444-4444-4444-8444-444444444444';
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function seed() {
  fake = createFakeSupabase({
    user: { id: 'coach-user' },
    tables: {
      golf_calendar_notifications: [
        { id: 'c1', user_id: 'coach-user', notification_type: 'message', title: 'Message from Cole Bennett', message: 'Staging test', action_url: `/golf/dashboard/messages?conversation=${DEMO_CONV}`, created_at: minutesAgo(5), read_at: null, event_id: null },
        { id: 'c2', user_id: 'coach-user', notification_type: 'message', title: 'Message from Sam', message: 'hi', action_url: `/golf/dashboard/messages?conversation=${DM_CONV}`, created_at: minutesAgo(9), read_at: null, event_id: null },
      ],
      notifications: [
        { id: 'n1', user_id: 'coach-user', type: 'team_join', title: 'Audit Testplayer has joined Demo University Golf', body: null, action_url: '/golf/dashboard/roster', created_at: minutesAgo(7), read_at: null, data: { team_id: DEMO } },
      ],
      // The conversations read embeds its team (`team:golf_teams(id, name)`); the fake returns rows as stored.
      golf_conversations: [
        { id: DEMO_CONV, team_id: DEMO, team: { id: DEMO, name: 'Demo University Golf' } },
        { id: DM_CONV, team_id: null, team: null },
      ],
      golf_teams: [
        { id: GUILFORD, name: 'Guilford College Men’s Golf (Test Copy)' },
        { id: DEMO, name: 'Demo University Golf' },
      ],
    },
  });
}

const byId = (items: UnifiedNotificationItem[]) => Object.fromEntries(items.map((i) => [i.id, i]));

afterEach(() => vi.clearAllMocks());

describe('each notification says which team it is for', () => {
  it('a message names the team of its conversation', async () => {
    seed();
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(r.success).toBe(true);
    expect(byId(r.data!.items).c1?.team).toEqual({ id: DEMO, name: 'Demo University Golf' });
  });

  it('a "has joined" row names the team in its data', async () => {
    seed();
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(byId(r.data!.items).n1?.team).toEqual({ id: DEMO, name: 'Demo University Golf' });
  });

  it('a direct message (a conversation with no team) has none', async () => {
    seed();
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(byId(r.data!.items).c2?.team).toBeNull();
  });

  it('when the teams can’t be read, the feed still loads, with no team on any item', async () => {
    seed();
    const from = fake.from.bind(fake);
    fake.from = ((table: string) => {
      if (table === 'golf_conversations') throw new Error('network');
      return from(table);
    }) as typeof fake.from;
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(r.success).toBe(true);
    expect(r.data!.items).toHaveLength(3);
    expect(r.data!.items.every((i) => i.team == null)).toBe(true);
  });
});

/**
 * Placeholders audit (3 Dec 2026, #2): a feed read that failed came back as `success: true` with what loaded, so the bell
 * said "You're all caught up" (CH-1302), the welcome "Nothing new since your last visit" (CH-15301) and Team Hub
 * "Nothing new" (CH-10302) over unread items. Any failed read, and no session, now fails the feed, and each surface draws
 * its "didn't load" state (CH-1201, CH-15201, CH-10202).
 */
describe('CH-1201 CH-10202 CH-15201 a feed that could not be read is a failed feed, never an empty one', () => {
  const READ_ERROR = { code: '57014', message: 'canceling statement due to statement timeout' };
  /** Every read of `table` answers with an error, as PostgREST does on a timeout. */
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

  it.each(['notifications', 'golf_calendar_notifications'])('a failed %s read fails the feed, with nothing to draw as caught up', async (table) => {
    seed();
    failReadsOf(table);
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(r).toEqual({ success: false, error: 'Failed to load notifications' });
  });

  it('a failed read on a later page fails that page too', async () => {
    seed();
    failReadsOf('golf_calendar_notifications');
    const r = await getUnifiedNotifications({ limit: 30, before: minutesAgo(1) });
    expect(r.success).toBe(false);
    expect(r.data).toBeUndefined();
  });

  it('no session is not an empty feed', async () => {
    fake = createFakeSupabase({ user: null, tables: {} });
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(r.success).toBe(false);
    expect(r.authExpired).toBe(true);
    expect(r.data).toBeUndefined();
  });

  it('CH-1302 CH-10302 CH-15301 a feed read whole and empty is still an empty success', async () => {
    fake = createFakeSupabase({ user: { id: 'coach-user' }, tables: { notifications: [], golf_calendar_notifications: [] } });
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(r).toEqual({ success: true, data: { items: [], unreadCount: 0 } });
  });
});

describe('reading a conversation id out of a link', () => {
  it('finds the conversation a message links to', () => {
    expect(conversationIdOf(`/golf/dashboard/messages?conversation=${DEMO_CONV}`)).toBe(DEMO_CONV);
    expect(conversationIdOf(`/golf/dashboard/messages?tab=all&conversation=${DEMO_CONV}#end`)).toBe(DEMO_CONV);
  });

  it('a link with no conversation, or not an id, has none', () => {
    expect(conversationIdOf('/golf/dashboard/roster')).toBeNull();
    expect(conversationIdOf('/golf/dashboard/messages?conversation=not-an-id')).toBeNull();
    expect(conversationIdOf(null)).toBeNull();
  });
});

/**
 * Full check, 31 Dec 2026: a head coach on two teams opened the other team's event, task and plan from the bell and was
 * told "This event isn’t available" or "That task was removed". Each now names its team, so the bell switches first.
 */
describe('a notice about another team’s event, task, plan or player names that team', () => {
  const ID = (n: number) => `55555555-5555-4555-8555-55555555555${n}`;
  const demo = { id: DEMO, name: 'Demo University Golf' };
  const seedLinked = () => {
    const row = (id: string, action_url: string, m: number) => ({ id, user_id: 'coach-user', type: 'event_reminder', title: id, body: null, action_url, created_at: minutesAgo(m), read_at: null, data: {} });
    fake = createFakeSupabase({
      user: { id: 'coach-user' },
      tables: {
        golf_calendar_notifications: [{ id: 'event', user_id: 'coach-user', notification_type: 'rsvp_response', title: 'Reply', message: null, action_url: `/golf/dashboard/calendar?event=${ID(1)}`, created_at: minutesAgo(1), read_at: null, event_id: ID(1) }],
        notifications: [
          row('task', `/golf/dashboard/tasks?task=${ID(2)}`, 2),
          row('plan', `/golf/dashboard/practice/plan/${ID(3)}`, 3),
          row('player', `/golf/dashboard/stats?player=${ID(4)}&tab=dev`, 4),
          row('both', `/golf/dashboard/stats?player=${ID(5)}&tab=dev`, 5),
          row('gone', `/golf/dashboard/tasks?task=${ID(6)}`, 6),
          { ...row('worse', `/golf/dashboard/players/${ID(4)}`, 8), data: { coachhelm_category: 'focus_area_verdict', player_id: ID(4) } },
          row('page', '/golf/dashboard/calendar', 7),
        ],
        golf_events: [{ id: ID(1), team: demo }],
        golf_tasks: [{ id: ID(2), team: demo }],
        golf_practice_plans: [{ id: ID(3), team: demo }],
        golf_team_members: [
          { player_id: ID(4), status: 'active', team: demo },
          { player_id: ID(4), status: 'removed', team: { id: GUILFORD, name: 'Guilford' } },
          { player_id: ID(5), status: 'active', team: demo },
          { player_id: ID(5), status: 'active', team: { id: GUILFORD, name: 'Guilford' } },
        ],
      },
    });
  };
  const teams = async () => Object.fromEntries((await getUnifiedNotifications({ limit: 30 })).data!.items.map((i) => [i.id, i.team?.id ?? null]));

  it('reads each from what the notice links to; a player on both teams, a deleted task and a plain page name none', async () => {
    seedLinked();
    expect(await teams()).toEqual({ event: DEMO, task: DEMO, plan: DEMO, player: DEMO, both: null, gone: null, page: null, worse: DEMO });
  });

  it('a task opens at Team Hub’s own address, so the bell can open it over Team Hub’s board', async () => {
    seedLinked();
    const task = (await getUnifiedNotifications({ limit: 30 })).data!.items.find((i) => i.id === 'task')!;
    expect(task.action_url).toBe(`/golf/dashboard/team-hub?tab=tasks&task=${ID(2)}`);
    expect(relinkFor(task.action_url!, '/golf/dashboard/team-hub', '')).toMatchObject({ when: 'arrival' });
  });

  it('one kind that can’t be read leaves the others their teams', async () => {
    seedLinked();
    const from = fake.from.bind(fake);
    fake.from = ((t: string) => {
      const real = from(t);
      if (t !== 'golf_tasks') return real;
      const failing = { in: () => Promise.resolve({ data: null, error: { code: '57014', message: 'timeout' } }) };
      return { ...real, select: () => failing };
    }) as unknown as typeof fake.from;
    expect(await teams()).toMatchObject({ event: DEMO, task: null, plan: DEMO });
  });
});

describe('Team Hub keeps only this team’s updates', () => {
  const item = (id: string, team: UnifiedNotificationItem['team']): UnifiedNotificationItem => ({
    id, source: 'notifications', category: 'messages', title: id, body: null, action_url: null, created_at: minutesAgo(1), read_at: null, team,
  });

  it('drops another team’s items and keeps this team’s and those with no team', () => {
    const kept = forTeam(
      [item('mine', { id: GUILFORD, name: 'Guilford' }), item('theirs', { id: DEMO, name: 'Demo University Golf' }), item('dm', null), item('older', undefined)],
      GUILFORD,
    );
    expect(kept.map((i) => i.id)).toEqual(['mine', 'dm', 'older']);
  });
});

describe('a chat’s messages are one line in the bell (messages-67)', () => {
  const link = `/golf/dashboard/messages?conversation=${DEMO_CONV}`;
  const row = (id: string, m: number, over: Record<string, unknown> = {}) => ({
    id, user_id: 'coach-user', notification_type: 'message', title: 'Message from Cole Bennett', message: `words ${id}`, action_url: link, created_at: minutesAgo(m), read_at: null, event_id: null, ...over,
  });
  const chat = () => {
    const rows = [
      row('late', 1),
      row('drawn', 5),
      row('early', 9),
      row('other', 12, { action_url: `/golf/dashboard/messages?conversation=${DM_CONV}` }),
      row('theirs', 9, { user_id: 'someone-else' }),
    ];
    fake = createFakeSupabase({
      user: { id: 'coach-user' },
      tables: {
        golf_calendar_notifications: rows,
        notifications: [],
        golf_conversations: [{ id: DEMO_CONV, title: null, is_team_chat: true, team_id: DEMO, team: { id: DEMO, name: 'Demo University Golf' } }],
        golf_teams: [{ id: DEMO, name: 'Demo University Golf' }],
      },
    });
    return rows;
  };

  it('names the chat and says how many', async () => {
    chat();
    const r = await getUnifiedNotifications({ limit: 30 });
    expect(r.data!.items.map((i) => i.title)).toEqual(['Team chat, 3 new', 'Message from Cole Bennett']);
  });

  it('marking the line read reads its earlier rows, and nothing newer, in another chat or of another person', async () => {
    const rows = chat();
    expect(await markNotificationRead('drawn', 'golf_calendar_notifications')).toMatchObject({ success: true });
    const unread = rows.filter((n) => !n.read_at).map((n) => n.id);
    expect(unread).toEqual(['late', 'other', 'theirs']);
  });
});
