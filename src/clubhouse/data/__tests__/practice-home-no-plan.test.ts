import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * PRAC-C3 (22 Dec 2026): a player's Practice and Home were built from published plans only, so a practice the coach hadn't planned
 * did not exist for them ("No practice today" on the day of one). The calendar's practices are the rows; a plan is attached where
 * a live version exists.
 */

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn(async () => null) }));
const mine = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../practice-plan', async (real) => ({ ...(await real<typeof import('../practice-plan')>()), loadPlayerPractice: mine.read }));

import { playerTodaysPlan } from '../../screens/home/todays-plan-model';
import { loadPlayerPracticeHome } from '../practice-home';

// Tuesday 17 November 2026, 10 AM in New York.
const NOW = new Date('2026-11-17T15:00:00Z');
const event = (id: string, start: string, end: string, extra: Record<string, unknown> = {}) => ({ id, title: 'Practice', start_time: start, end_time: end, location: 'Lakeside', all_day: false, status: null, cancelled_at: null, ...extra });
const tonight = event('e-tonight', '2026-11-18T01:00:00Z', '2026-11-18T03:00:00Z'); // 8 to 10 PM Tuesday
const early = event('e-early', '2026-11-17T12:00:00Z', '2026-11-17T14:00:00Z'); // 7 to 9 AM Tuesday, over
const yesterday = event('e-mon', '2026-11-16T20:00:00Z', '2026-11-16T22:00:00Z');
const thursday = event('e-thu', '2026-11-19T19:00:00Z', '2026-11-19T21:00:00Z', { title: 'Thursday practice' });
const january = event('e-jan', '2027-01-14T19:00:00Z', '2027-01-14T21:00:00Z');
const live = (eventId: string, title = 'Wedges') => ({ plan_id: `p-${eventId}`, version: 1, title, event_id: eventId, body: null, published_at: '2026-11-15T12:00:00Z' });

async function load(events: unknown[], plans: unknown[] = []) {
  tables.current = {
    golf_teams: { data: { name: 'Varsity', organization_id: 'o1' } },
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_events: { data: events },
    'rpc:golf_practice_plan_player_live': { data: plans },
  };
  const res = await loadPlayerPracticeHome('t1', 'me', NOW);
  if (res.status !== 'ready') throw new Error(res.status);
  return res;
}
const today = (res: Awaited<ReturnType<typeof load>>) => res.data.week.find((t) => t.today)!.items;

describe('a practice with no published plan is still a practice to a player', () => {
  beforeEach(() => {
    mine.read.mockResolvedValue({ status: 'ready', data: { title: 'Wedges', when: '2:00 to 4:00 PM · Lakeside', context: 'Thursday', group: null, stops: [] } });
  });

  it('is on today’s tile, leads the page, and Home doesn’t say there is no practice', async () => {
    const res = await load([tonight]);
    expect(today(res)).toEqual([{ time: '8:00 PM', state: 'No plan', href: null, eventId: null, hasPlan: false, title: 'Practice', place: 'Lakeside' }]);
    expect(res.data.waiting).toEqual({ id: 'e-tonight', title: 'Practice', day: 'Tuesday', date: 'Tue, Nov 17', time: '8:00 to 10:00 PM', place: 'Lakeside' });
    expect(res.data.next).toBeNull();
    expect(playerTodaysPlan(res, NOW.getTime())).toEqual({ kind: 'unposted', time: '8:00 PM', title: 'Practice', place: 'Lakeside', over: false });
  });

  it('comes before a later practice that has its plan, which is still the plan drawn', async () => {
    const res = await load([tonight, thursday], [live('e-thu')]);
    expect(res.data.waiting?.id).toBe('e-tonight');
    expect(res.data.next).toMatchObject({ planId: 'p-e-thu', title: 'Wedges' });
    // Each is on the page once.
    expect(res.data.upcoming).toEqual([]);
  });

  it('is listed after the next plan with its time, place and "No plan yet", and opens nothing', async () => {
    const res = await load([tonight, thursday], [live('e-tonight')]);
    expect(res.data.waiting).toBeNull();
    expect(res.data.next?.planId).toBe('p-e-tonight');
    expect(res.data.upcoming).toEqual([{ id: 'e-thu', day: 'Thu, Nov 19', title: 'Thursday practice', time: '2:00 to 4:00 PM', place: 'Lakeside', line: 'No plan yet', state: 'No plan', href: null }]);
  });

  it('a practice months away isn’t listed as waiting on a plan, unless it is the next one', async () => {
    expect((await load([tonight, january], [live('e-tonight')])).data.upcoming).toEqual([]);
    expect((await load([january])).data.waiting).toMatchObject({ id: 'e-jan', date: 'Thu, Jan 14' });
  });

  it('one that is over today stays on today as ended; one that was over before today is dropped', async () => {
    const res = await load([yesterday, early]);
    expect(res.data.week.flatMap((t) => t.items)).toHaveLength(1);
    expect(today(res)[0]).toMatchObject({ time: '7:00 AM', state: 'Done', hasPlan: false });
    expect(res.data).toMatchObject({ waiting: null, upcoming: [], past: [] });
    expect(playerTodaysPlan(res, NOW.getTime())).toMatchObject({ kind: 'unposted', over: true });
  });

  it('two today: the one still to come is Home’s, not the one that is over', async () => {
    expect(playerTodaysPlan(await load([early, tonight], [live('e-early')]), NOW.getTime())).toMatchObject({ kind: 'unposted', time: '8:00 PM', over: false });
  });
});
