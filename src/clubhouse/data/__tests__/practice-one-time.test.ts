import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * PRAC-C9: a plan with its own time was drawn on two days at once. Its row and Up next used the plan's time; the week strip, the
 * week's hours and Insights used the calendar's. Practice uses the plan's time everywhere now, says what the calendar says when the
 * two differ, and counts the calendar's hours and the planned ones apart. A stand-in for Supabase; made-up practices.
 */
vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn(async () => null), loadActiveRosterResult: async () => ({ roster: [{ id: 'p1', name: 'Ada Park' }], failed: false }) }));
vi.mock('../season', async (orig) => ({ ...(await orig<typeof import('../season')>()), loadTeamZone: async () => 'America/New_York', loadSeasonRounds: async () => ({ rounds: [], error: false }) }));

import { planWindow } from '@/lib/golf/practice-plan-time';
import { loadCoachPracticeHome, loadPlayerPracticeHome } from '../practice-home';
import { loadPracticeInsights } from '../practice-insights';

// Monday 16 November 2026, 9 AM in New York (UTC-5). The week is Monday 16 to Sunday 22.
const NOW = new Date('2026-11-16T14:00:00Z');
const HREF = '/golf/dashboard/practice/plan/plan-1';
// On the calendar Wednesday 3 to 5 PM; the plan was moved to Thursday 9 to 10:30 AM without moving the calendar.
const EVENT = { id: 'ev-1', team_id: 't1', title: 'Practice', start_time: '2026-11-18T20:00:00Z', end_time: '2026-11-18T22:00:00Z', location: 'Lakeside', all_day: false, status: 'scheduled', cancelled_at: null, event_type: 'practice' };
const OWN = { event_id: 'ev-1', starts_at: '2026-11-19T14:00:00Z', ends_at: '2026-11-19T15:30:00Z' };
const block = { id: 'a', kind: 'team', title: 'Putting', len: 90, coach: null, note: '', place: '', drill: null };
const shared = { v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: ['p1'], groups: [] };
const BODY = { ...shared, variants: { main: { blocks: [block] }, rain: null } };
const LIVE = { ...shared, variant: 'main', blocks: [block], drills: {} };
const PLAN = { id: 'plan-1', title: 'Short game', status: 'published', event_id: 'ev-1', version: 1, published_version: 1, edited_after_publish: false, updated_at: '2026-11-15T12:00:00Z', body: BODY, step: null, team_id: 't1' };

function setTables(own: Array<typeof OWN>, event: Record<string, unknown> = EVENT) {
  const version = { plan_id: 'plan-1', version: 1, title: 'Short game', event_id: 'ev-1', team_id: 't1', is_live: true, kind: 'event', body: LIVE, published_at: '2026-11-15T12:00:00Z' };
  tables.current = {
    golf_teams: { data: { name: 'Varsity', organization_id: 'o1' } },
    golf_practice_plans: { data: [PLAN] },
    golf_practice_plan_versions: { data: [version] },
    golf_team_members: { data: [] },
    golf_events: { data: [event] },
    'rpc:golf_practice_plan_windows': { data: own },
    'rpc:golf_practice_plan_player_view': { data: [] },
    'rpc:golf_practice_plan_player_live': { data: [version] },
  };
}
const coach = async () => {
  const load = await loadCoachPracticeHome('t1', NOW);
  if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
  return load.data;
};
const insightDay = async () => {
  const load = await loadPracticeInsights('t1', NOW);
  if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
  return load.data.practices.map((p) => p.day);
};
const daysOf = (week: Array<{ key: string; items: Array<{ time: string }> }>) => week.filter((t) => t.items.length).map((t) => [t.key, t.items.map((i) => i.time)]);

beforeEach(() => setTables([OWN]));

describe('planWindow', () => {
  it('is the plan’s own time when it has one, and says whether the calendar differs', () => {
    const w = planWindow(EVENT, { start: OWN.starts_at, end: OWN.ends_at });
    expect(w.differs).toBe(true);
    expect(w.plan).toMatchObject({ id: 'ev-1', start_time: OWN.starts_at, end_time: OWN.ends_at, all_day: false });
    expect(planWindow(EVENT, undefined)).toEqual({ plan: EVENT, differs: false });
    // The same instant written another way is the same time.
    expect(planWindow(EVENT, { start: '2026-11-18T15:00:00-05:00', end: '2026-11-18T17:00:00-05:00' }).differs).toBe(false);
  });
  it('gives a plan with a time its time, though the calendar says all day', () => {
    expect(planWindow({ ...EVENT, all_day: true }, { start: OWN.starts_at, end: OWN.ends_at })).toMatchObject({ differs: true, plan: { all_day: false } });
  });
});

describe('A plan moved off its calendar time is on one day everywhere in Practice', () => {
  it('coach: the row, Up next, the week strip and Insights all say Thursday at 9', async () => {
    const d = await coach();
    expect(d.published.map((r) => [r.day, r.time])).toEqual([['Thu, Nov 19', '9:00 to 10:30 AM']]);
    expect(d.upNext?.from).toBe('9:00 AM');
    expect(daysOf(d.week)).toEqual([['2026-11-19', ['9:00 AM']]]);
    expect(await insightDay()).toEqual(['2026-11-19']);
  });

  it('coach: the row and Up next say what the calendar says', async () => {
    const d = await coach();
    expect(d.published[0]!.onCalendar).toBe('Wed, Nov 18 · 3:00 to 5:00 PM');
    expect(d.upNext?.onCalendar).toBe('Wed, Nov 18 · 3:00 to 5:00 PM');
  });

  it('coach: the week counts the calendar’s hours and the planned ones apart', async () => {
    const d = await coach();
    expect(d.weekMinutes).toEqual({ calendar: 120, planned: 90 });
    expect(d.weekLine).toBe('2 h on the calendar this week · 1 h 30 planned');
  });

  it('player: the same day, with the calendar’s time beside it', async () => {
    const load = await loadPlayerPracticeHome('t1', 'p1', NOW);
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(daysOf(load.data.week)).toEqual([['2026-11-19', ['9:00 AM']]]);
    expect(load.data.week.flatMap((t) => t.items)[0]).toMatchObject({ href: HREF });
  });

  it('leaves out the day when only the hour differs, and says nothing when nothing does', async () => {
    setTables([{ ...OWN, starts_at: '2026-11-18T19:00:00Z', ends_at: '2026-11-18T20:30:00Z' }]);
    expect((await coach()).published[0]!.onCalendar).toBe('3:00 to 5:00 PM');
    setTables([]);
    const same = await coach();
    expect(same.published[0]!.onCalendar).toBeUndefined();
    expect(same.upNext?.onCalendar).toBeUndefined();
    expect(daysOf(same.week)).toEqual([['2026-11-18', ['3:00 PM']]]);
    expect(await insightDay()).toEqual(['2026-11-18']);
  });
});
