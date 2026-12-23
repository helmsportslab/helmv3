import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';
import type { createClient } from '@/lib/supabase/server';

/** HUB-C27, HUB-C26: Team Hub, Home and the menu count late tasks by one rule: today's roster, this season. */
vi.mock('server-only', () => ({}));
let fake: FakeSupabase;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForCoach: vi.fn(async () => ({ effectivelyEnabled: false })) }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: vi.fn(async () => ({ success: true, data: [] })) }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: vi.fn() }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: vi.fn() }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(async () => ({ success: true, data: { items: [] } })) }));

import { dueThisSeason, loadTeamHub, NO_ONE_LEFT, taskStatus } from '../hub';
import { loadCoachQueue } from '../home-queue';
import { countOverdueTasks } from '../shell';

const NOW = new Date('2026-12-22T17:00:00Z');
const TZ = 'America/New_York';
type Client = Awaited<ReturnType<typeof createClient>>;

const task = (id: string, due_date: string | null) => ({ id, team_id: 't1', title: id, description: null, due_date, category: null, status: 'active', is_test: false, parent_task_id: null });
const given = (id: string, task_id: string, player_id: string, status = 'pending') => ({ id, task_id, player_id, status });

function team(tasks: ReturnType<typeof task>[], assignments: ReturnType<typeof given>[]) {
  fake = createFakeSupabase({
    user: { id: 'u1' },
    tables: {
      golf_team_settings: [{ team_id: 't1', timezone: TZ }],
      golf_team_members: [{ team_id: 't1', status: 'active', player_id: 'p1', player: { id: 'p1', first_name: 'Ann', last_name: 'Lee' } }],
      golf_tasks: tasks,
      golf_task_assignments: assignments,
    },
  });
}
const hub = () => loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
const home = async () => (await loadCoachQueue(fake as unknown as Client, { teamId: 't1', userId: 'u1', now: NOW, tz: Promise.resolve(TZ), names: Promise.resolve(new Map([['p1', 'Ann Lee']])) })).overdueTasks;
const late = (d: Awaited<ReturnType<typeof hub>>) => d.tasks.rows.filter((t) => t.status === 'overdue').map((t) => t.id);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('late tasks', () => {
  it('one only a former player left open is late nowhere, and says nobody is left', async () => {
    team([task('gone', '2026-12-10'), task('open', '2026-12-11')], [given('a1', 'gone', 'left'), given('a2', 'open', 'p1')]);
    const d = await hub();
    expect(late(d)).toEqual(['open']);
    expect(d.tasks.rows.find((t) => t.id === 'gone')).toMatchObject({ done: [0, 0], status: 'pending' });
    expect(await home()).toBe(1);
  });

  it('one due before August 1 is last season’s: listed apart, counted nowhere', async () => {
    team([task('june', '2026-06-05'), task('undated', null), task('now', '2026-12-11')], [given('a1', 'june', 'p1'), given('a2', 'undated', 'p1'), given('a3', 'now', 'p1')]);
    const d = await hub();
    expect(d.tasks.rows.map((t) => t.id).sort()).toEqual(['now', 'undated']);
    expect(d.tasks.older?.map((t) => t.id)).toEqual(['june']);
    expect(d.ledger?.[0]?.tasks?.map((t) => t.id).sort()).toEqual(['now', 'undated']);
    expect(await home()).toBe(1);
  });

  it('the menu asks for the same: today’s roster, from August 1 to today', async () => {
    const calls: Array<[string, unknown[]]> = [];
    const chain = (answer: object): unknown =>
      new Proxy({}, { get: (_, k: string) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok) : (...args: unknown[]) => (calls.push([k, args]), chain(answer))) });
    const client = (members: string[]) =>
      ({ from: (t: string) => chain(t === 'golf_team_members' ? { data: members.map((player_id) => ({ player_id })), error: null } : { count: 3, error: null }) }) as unknown as Client;
    expect(await countOverdueTasks(client(['p1']), 't1', '2026-12-22', '2026-08-01')).toBe(3);
    expect(calls).toContainEqual(['in', ['golf_task_assignments.player_id', ['p1']]]);
    expect(calls).toContainEqual(['gte', ['due_date', '2026-08-01']]);
    expect(calls).toContainEqual(['lt', ['due_date', '2026-12-22']]);
    expect(await countOverdueTasks(client([]), 't1', '2026-12-22', '2026-08-01')).toBe(0);
  });

  it('the rules themselves', () => {
    expect(taskStatus('2026-12-10', NO_ONE_LEFT, TZ, NOW)).toBe('pending');
    expect(taskStatus('2026-12-10', undefined, TZ, NOW)).toBe('overdue');
    expect([dueThisSeason('2026-07-31', '2026-08-01'), dueThisSeason('2026-08-01', '2026-08-01'), dueThisSeason(null, '2026-08-01')]).toEqual([false, true, true]);
  });
});
