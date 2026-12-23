import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Whose team each notice is for, and the older calendar updates (SET-C64, SET-C66). A calendar, task, qualifier,
 * tournament or round notice from another team used to carry no team, so opening it landed on "not found".
 */

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/delivery/own-reads-client', () => ({ visibleReadIds: vi.fn(async () => new Set()) }));
const tables = vi.hoisted(() => ({ current: {} as import('../../../../clubhouse/__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => {
  const fake = (await import('../../../../clubhouse/__tests__/supabase-fake')).fakeServer(tables);
  return { createClient: async () => ({ ...(await fake.createClient()), auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } }) };
});

import { getUnifiedNotifications } from '../unified-notifications';
import { notificationTeamRef } from '../unified-notifications-model';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const WOMEN = { id: uuid(900), name: 'Women’s golf' };
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const note = (id: string, action_url: string | null) => ({ id, type: 'info', title: id, body: null, action_url, data: null, created_at: ago(1), read_at: null });
const calendarRow = (id: string, days: number, event_id: string) => ({ id, notification_type: 'event_updated', title: id, message: null, action_url: null, created_at: ago(days), read_at: null, event_id });
const has = (filters: Array<[string, unknown[]]>, method: string) => filters.some(([m]) => m === method);

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  tables.current = {};
});

describe('notificationTeamRef', () => {
  it.each([
    [{ action_url: `/golf/dashboard/calendar?event=${uuid(1)}` }, { kind: 'event', id: uuid(1) }],
    [{ action_url: null, event_id: uuid(2) }, { kind: 'event', id: uuid(2) }],
    [{ action_url: `/golf/dashboard/tasks?task=${uuid(3)}` }, { kind: 'task', id: uuid(3) }],
    [{ action_url: `/golf/dashboard/qualifiers/${uuid(4)}?tab=field` }, { kind: 'qualifier', id: uuid(4) }],
    [{ action_url: `/golf/dashboard/tournaments/${uuid(5)}#lineup` }, { kind: 'tournament', id: uuid(5) }],
    [{ action_url: `/golf/dashboard/rounds/${uuid(6)}` }, { kind: 'round', id: uuid(6) }],
    [{ action_url: '/golf/dashboard/qualifiers' }, null],
    [{ action_url: '/golf/dashboard/rounds/new' }, null],
    [{ action_url: null }, null],
  ])('%j', (row, ref) => {
    expect(notificationTeamRef(row)).toEqual(ref);
  });
});

describe('each notice carries the team of what it is about', () => {
  it('by its event, task, qualifier, tournament or round', async () => {
    const team = (n: number) => ({ data: [{ id: uuid(n), team: WOMEN }] });
    tables.current = {
      notifications: {
        data: [
          note('task', `/golf/dashboard/tasks?task=${uuid(3)}`),
          note('qualifier', `/golf/dashboard/qualifiers/${uuid(4)}`),
          note('tournament', `/golf/dashboard/tournaments/${uuid(5)}`),
          note('round', `/golf/dashboard/rounds/${uuid(6)}`),
          note('plain', '/golf/dashboard/settings'),
        ],
        count: 5,
      },
      golf_calendar_notifications: (f) => (has(f, 'lt') ? { data: [], count: 0 } : { data: [calendarRow('event', 1, uuid(2))], count: 1 }),
      golf_events: team(2),
      golf_tasks: team(3),
      golf_qualifiers: team(4),
      golf_tournaments: team(5),
      golf_rounds: team(6),
    };
    const r = await getUnifiedNotifications({ limit: 30 });
    const of = Object.fromEntries((r.data?.items ?? []).map((i) => [i.id, i.team?.name ?? null]));
    expect(of).toEqual({ task: WOMEN.name, qualifier: WOMEN.name, tournament: WOMEN.name, round: WOMEN.name, event: WOMEN.name, plain: null });
  });
});

describe('the older calendar updates', () => {
  const rows = [40, 41, 42].map((d) => calendarRow(`old-${d}`, d, uuid(2)));

  it('come a page at a time, as read, with a line for what is left', async () => {
    tables.current = {
      golf_calendar_notifications: (f) => {
        const [from, to] = f.find(([m]) => m === 'range')![1] as [number, number];
        return { data: rows.slice(from, to + 1), count: rows.length };
      },
      golf_events: { data: [{ id: uuid(2), team: WOMEN }] },
    };
    const first = await getUnifiedNotifications({ limit: 2, olderCalendarSkip: 0 });
    expect(first.data?.items.map((i) => i.title)).toEqual(['old-40', 'old-41', '1 older calendar update']);
    expect(first.data?.items.every((i) => i.read_at !== null)).toBe(true);
    expect(first.data?.items[0]?.team?.name).toBe(WOMEN.name);
    const rest = await getUnifiedNotifications({ limit: 2, olderCalendarSkip: 2 });
    expect(rest.data?.items.map((i) => i.title)).toEqual(['old-42']);
  });

  it('a failed read says so', async () => {
    tables.current = { golf_calendar_notifications: { error: { code: '57014', message: 'timeout' } } };
    expect((await getUnifiedNotifications({ olderCalendarSkip: 0 })).success).toBe(false);
  });
});
