import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Wave 7, item 1: Home's "From your coach" row counts what Team Hub lists for the player (data/player-home.ts,
 * loadPlayerAsks): their own unanswered invitations the server would still take, posts asking for an acknowledgement they
 * haven't given, and their open tasks due within a week. Any read failing hides the row (null), logged.
 */

vi.mock('server-only', () => ({}));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
// Home reads the posts on its own client; the hub's action (with its own client and sign-in check) is not used.
const hubAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: hubAction }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn() }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: vi.fn() }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));

import { createClient } from '@/lib/supabase/server';
import { loadPlayerAsks } from '../data/player-home';
import { replyIsClosed } from '../data/hub';
import { replyClosedAt } from '../screens/calendar/model';

// Wednesday 14 October 2026, noon in New York.
const NOW = new Date('2026-10-14T16:00:00Z');
const hubEvent = (event_id: string, rsvp_status: string | null, event_type = 'practice') => ({
  id: event_id,
  event_id,
  title: event_id,
  event_type,
  start_time: '2026-10-16T19:00:00Z',
  end_time: null,
  location: null,
  is_mandatory: false,
  rsvp_status,
  going_count: 0,
  maybe_count: 0,
});
const rule = (id: string, over: Record<string, unknown> = {}) => ({ id, status: 'confirmed', cancelled_at: null, all_day: false, start_time: '2026-10-16T19:00:00Z', rsvp_deadline: null, requires_rsvp: true, ...over });

function serve() {
  tables.current = {
    'rpc:get_player_hub_events': {
      data: [
        hubEvent('open', 'pending'),
        hubEvent('late', 'pending'),
        hubEvent('answered', 'accepted'),
        // Not on its list: nothing for this player to answer.
        hubEvent('team', null),
      ],
    },
    golf_events: { data: [rule('open'), rule('late', { rsvp_deadline: '2026-10-14T12:00:00Z' })] },
    golf_task_assignments: {
      data: [
        { task_id: 't-soon', status: 'pending' },
        { task_id: 't-overdue', status: 'pending' },
        { task_id: 't-later', status: 'pending' },
        { task_id: 't-done', status: 'completed' },
      ],
    },
    golf_tasks: {
      data: [
        { id: 't-soon', due_date: '2026-10-17' },
        { id: 't-overdue', due_date: '2026-10-01' },
        { id: 't-later', due_date: '2026-11-30' },
      ],
    },
    // The posts asking for an acknowledgement (owed-acks.ts reads only those, newest first), and the player's own.
    golf_announcements: {
      data: [
        { id: 'a1', title: null, requires_acknowledgement: true, is_test: false },
        { id: 'a2', title: 'Already acknowledged', requires_acknowledgement: true, is_test: false },
      ],
    },
    golf_announcement_acknowledgements: { data: [{ announcement_id: 'a2' }] },
  };
}

const load = async () => loadPlayerAsks(await createClient(), { teamId: 't1', playerId: 'p1', now: NOW, today: Promise.resolve('2026-10-14') });

beforeEach(() => {
  logServer.mockClear();
  hubAction.mockClear();
  serve();
});
afterEach(() => {
  tables.current = {};
});

/** `get_player_hub_events` as the database answers it: from `p_since`, soonest first, at most 20 rows. */
function serveLikeTheDatabase(events: Array<ReturnType<typeof hubEvent>>) {
  serve();
  tables.current['rpc:get_player_hub_events'] = (calls: ReadonlyArray<readonly [string, readonly unknown[]]>) => {
    const args = calls.flatMap(([, a]) => a).find((a): a is { p_since: string } => typeof a === 'object' && a !== null && 'p_since' in a);
    return { data: events.filter((e) => Date.parse(e.start_time) >= Date.parse(args!.p_since)).sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time)).slice(0, 20) };
  };
}

describe('From your coach: what the coach is waiting on', () => {
  it('counts the replies the server would still take, the posts to acknowledge, and the open tasks due within a week', async () => {
    // HOME-6: and the asks themselves, on the same rules: events to accept first, then posts, then tasks by due date.
    expect(await load()).toEqual({
      rsvps: 1,
      acks: 1,
      tasksDue: 2,
      items: [
        { kind: 'event', id: 'open', title: 'open', when: 'Fri · 7:00 PM' },
        { kind: 'ack', id: 'a1', title: 'Post from your coach', body: null },
        { kind: 'task', id: 't-overdue', title: 'Task', due: '2026-10-01' },
        { kind: 'task', id: 't-soon', title: 'Task', due: '2026-10-17' },
      ],
      // HOME: the ask Home names is the overdue task, not the first row of the list.
      first: { kind: 'task', id: 't-overdue', title: 'Task', due: '2026-10-01' },
    });
  });

  it('an all-day event is still owed in the evening of its own day, until midnight in the team’s zone', async () => {
    const start_time = '2026-10-14T00:00:00Z';
    tables.current = {
      ...tables.current,
      // The function lists what starts at or after p_since, as the database does.
      'rpc:get_player_hub_events': (calls: ReadonlyArray<readonly [string, readonly unknown[]]>) => {
        const { p_since } = calls[0]![1][0] as { p_since: string };
        return { data: [{ ...hubEvent('allday', 'pending'), start_time }].filter((e) => Date.parse(e.start_time) >= Date.parse(p_since)) };
      },
      golf_events: { data: [rule('allday', { all_day: true, start_time })] },
    } as typeof tables.current;
    const at = async (iso: string, tz: string) => (await loadPlayerAsks(await createClient(), { teamId: 't1', playerId: 'p1', now: new Date(iso), today: '2026-10-14', tz }))!.rsvps;
    expect(await at('2026-10-15T00:30:00Z', 'America/New_York')).toBe(1);
    expect(await at('2026-10-15T04:00:00Z', 'America/New_York')).toBe(0);
    expect(await at('2026-10-15T09:59:00Z', 'Pacific/Honolulu')).toBe(1);
    expect(await at('2026-10-15T10:00:00Z', 'Pacific/Honolulu')).toBe(0);
  });

  it('any read failing hides the row (null) and is logged, never an undercount', async () => {
    const failed = { error: { code: '57014', message: 'timeout' } };
    for (const [table, read] of [
      ['rpc:get_player_hub_events', 'asksEvents'],
      ['golf_announcements', 'asksAnnouncements'],
      ['golf_announcement_acknowledgements', 'asksAnnouncements'],
      ['golf_events', 'asksReplyRules'],
      ['golf_task_assignments', 'asksTasks'],
      ['golf_tasks', 'asksTaskDates'],
    ] as const) {
      serve();
      tables.current = { ...tables.current, [table]: failed };
      logServer.mockClear();
      expect(await load()).toBeNull();
      expect(logServer).toHaveBeenCalledWith('home', read, expect.anything());
    }
  });

  it('no posts yet counts zero to acknowledge, not a failure', async () => {
    tables.current = { ...tables.current, golf_announcements: { data: [] } };
    const { items, first, ...counts } = (await load())!;
    expect(first).toMatchObject({ kind: 'task', id: 't-overdue' });
    expect(counts).toEqual({ rsvps: 1, acks: 0, tasksDue: 2 });
    expect(items?.some((x) => x.kind === 'ack')).toBe(false);
  });

  it('reads the posts on Home’s own client, for this team and player, with no second client or sign-in check', async () => {
    const posts: unknown[] = [];
    const acks: unknown[] = [];
    const postRows = tables.current.golf_announcements;
    const ackRows = tables.current.golf_announcement_acknowledgements;
    tables.current = {
      ...tables.current,
      golf_announcements: (f) => (posts.push(...f), postRows as { data: unknown }),
      golf_announcement_acknowledgements: (f) => (acks.push(...f), ackRows as { data: unknown }),
    };
    const { items: _items, first: _first, ...counts } = (await load())!;
    expect(counts).toEqual({ rsvps: 1, acks: 1, tasksDue: 2 });
    expect(posts).toEqual(expect.arrayContaining([['eq', ['team_id', 't1']], ['eq', ['requires_acknowledgement', true]], ['eq', ['is_test', false]]]));
    expect(acks).toEqual(expect.arrayContaining([['eq', ['player_id', 'p1']], ['in', ['announcement_id', ['a1', 'a2']]]]));
    expect(hubAction).not.toHaveBeenCalled();
  });

  // Player audit 13 Dec 2026: Messages asked "2 need your acknowledgement" for July posts while Home showed the first-run
  // welcome, because Home counted from the hub's function (the newest five posts of the last 30 days).
  it('a post owed for months still counts: no window, as Messages asks for it', async () => {
    tables.current = {
      ...tables.current,
      golf_announcements: {
        data: [
          { id: 'old', title: 'Tournament Conduct & Uniform Policy Reminder', body: 'Read before Saturday.', published_at: '2026-07-07T10:00:00Z', created_at: '2026-07-07T10:00:00Z', requires_acknowledgement: true, is_test: false },
          { id: 'older', title: 'Spring Semester Practice Schedule', body: null, published_at: '2026-06-30T09:00:00Z', created_at: '2026-06-30T09:00:00Z', requires_acknowledgement: true, is_test: false },
        ],
      },
      golf_announcement_acknowledgements: { data: [] },
    };
    const asks = (await load())!;
    expect(asks.acks).toBe(2);
    expect(asks.items?.filter((x) => x.kind === 'ack')).toEqual([
      { kind: 'ack', id: 'old', title: 'Tournament Conduct & Uniform Policy Reminder', body: 'Read before Saturday.' },
      { kind: 'ack', id: 'older', title: 'Spring Semester Practice Schedule', body: null },
    ]);
  });

  it('a reply closes on the same rules as Team Hub’s (replyIsClosed), so the count matches what Hub offers', () => {
    const rows = [
      rule('a'),
      rule('b', { requires_rsvp: null }),
      rule('c', { requires_rsvp: false }),
      rule('d', { status: 'cancelled' }),
      rule('e', { cancelled_at: '2026-10-13T00:00:00Z' }),
      rule('f', { start_time: '2026-10-14T15:00:00Z' }),
      rule('g', { start_time: '2026-10-14T00:00:00Z', all_day: true }),
      rule('h', { start_time: '2026-10-13T00:00:00Z', all_day: true }),
      rule('i', { rsvp_deadline: '2026-10-14T15:59:00Z' }),
      rule('j', { rsvp_deadline: '2026-10-15T00:00:00Z' }),
    ];
    for (const r of rows) expect(replyClosedAt(r, NOW.getTime()), r.id).toBe(replyIsClosed(r, NOW.getTime()));
    // An all-day event is open until its day ends in the team's zone, 4 hours past UTC midnight here (team-hub-42).
    const allDay = rule('k', { start_time: '2026-10-13T00:00:00Z', all_day: true });
    expect(replyClosedAt(allDay, Date.parse('2026-10-14T03:59:00Z'), 'America/New_York')).toBe(false);
    expect(replyClosedAt(allDay, Date.parse('2026-10-14T04:00:00Z'), 'America/New_York')).toBe(true);
  });
});

describe('a full schedule', () => {
  it('counts all 20 coming events: one that closed 36 hours ago takes none of their places', async () => {
    const closed = { ...hubEvent('closed', 'pending'), start_time: '2026-10-13T04:00:00Z' };
    const coming = Array.from({ length: 20 }, (_, n) => ({ ...hubEvent(`up-${n}`, 'pending'), start_time: new Date(Date.parse('2026-10-15T19:00:00Z') + n * 86_400_000).toISOString() }));
    serveLikeTheDatabase([closed, ...coming]);
    const rules = [closed, ...coming].map((e) => rule(e.id, { start_time: e.start_time }));
    // Answers only the ids asked for, as the database does.
    tables.current.golf_events = (calls: ReadonlyArray<readonly [string, readonly unknown[]]>) => {
      const ids = calls.find(([method]) => method === 'in')![1][1] as string[];
      return { data: rules.filter((r) => ids.includes(r.id)) };
    };
    const asks = await loadPlayerAsks(await createClient(), { teamId: 't1', playerId: 'p1', now: NOW, today: '2026-10-14' });
    expect(asks?.rsvps).toBe(20);
  });
});
