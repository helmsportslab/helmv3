import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Practice home, what the week and Up next know: a draft's blocks and problems (PRAC-C33), time left open after the last block
 * (PRAC-C34), and the days the team is away (EAR-C51). A stand-in for Supabase; synthetic ids only.
 */

vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: log }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn(async () => null) }));

import { loadCoachPracticeHome, loadPlayerPracticeHome } from '../practice-home';

// Tuesday 1 Dec 2026, 9 AM in New York. The practice is Thursday, 2:30 to 5:30 PM.
const NOW = new Date('2026-12-01T14:00:00Z');
const EVENT = { id: 'e1', title: 'Practice', start_time: '2026-12-03T19:30:00Z', end_time: '2026-12-03T22:30:00Z', location: 'Lakeside', all_day: false, status: null, cancelled_at: null };
const block = (id: string, len: number) => ({ id, kind: 'team', title: `Block ${id}`, len, place: 'Range', drill: null, why: null });
const draft = (...blocks: unknown[]) => ({ v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: [], groups: [], variants: { main: { blocks }, rain: null } });
const trip = (over: Record<string, unknown> = {}) => ({ id: 'tr1', event_name: 'Coastal Invitational', destination: null, departure_date: '2026-12-03', return_date: '2026-12-05', ...over });

const set = (body: unknown, over: Partial<typeof tables.current> = {}) => {
  tables.current = {
    golf_teams: { data: { name: 'Varsity', organization_id: 'o1' } },
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_team_members: { data: [] },
    golf_practice_plans: { data: [{ id: 'p1', title: 'Wedges', status: 'draft', event_id: 'e1', version: 1, published_version: null, updated_at: '2026-12-01T12:00:00Z', body }] },
    golf_events: { data: [EVENT] },
    ...over,
  };
};
const home = async () => {
  const load = await loadCoachPracticeHome('t1', NOW);
  if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
  return load.data;
};
const away = (week: { date: string; away?: string }[]) => week.filter((t) => t.away).map((t) => [t.date, t.away]);

beforeEach(() => log.mockClear());

describe('Up next on a draft', () => {
  it('an empty draft has no blocks, and its whole length is not called open time', async () => {
    set(draft());
    const { upNext } = await home();
    expect(upNext).toMatchObject({ state: 'Draft', blocks: 0 });
    expect(upNext!.openMin).toBeUndefined();
  });
  it('blocks that end at 4:10 in a practice until 5:30 leave 80 minutes', async () => {
    set(draft(block('a', 60), block('b', 40)));
    expect((await home()).upNext).toMatchObject({ blocks: 2, errors: 0, openMin: 80 });
  });
  it('five minutes at the end is a tidy finish', async () => {
    set(draft(block('a', 100), block('b', 75)));
    expect((await home()).upNext!.openMin).toBeUndefined();
  });
  it('a plan that runs past the practice has no open time', async () => {
    set(draft(block('a', 200)));
    expect((await home()).upNext!.openMin).toBeUndefined();
  });
  it('counts what Publish would refuse: a rotation with more groups than stations', async () => {
    const station = { id: 'x', place: 'Range', drill: null, coach: null };
    set(draft({ id: 's', kind: 'stations', title: 'Stations', len: 40, coach: null, note: '', groupIds: ['g1', 'g2'], turnMin: 20, moveMin: 0, turns: 2, grid: null, stations: [station] } as never));
    expect((await home()).upNext!.errors).toBeGreaterThan(0);
  });
});

describe('the week says Away', () => {
  const DAYS = [['3', 'Coastal Invitational'], ['4', 'Coastal Invitational'], ['5', 'Coastal Invitational']];
  it('on each day of a trip, to the coach and to the player', async () => {
    set(draft(), { golf_travel_itineraries: { data: [trip()] } });
    expect(away((await home()).week)).toEqual(DAYS);
    const mine = await loadPlayerPracticeHome('t1', 'me', NOW);
    if (mine.status !== 'ready') throw new Error(mine.status);
    expect(away(mine.data.week)).toEqual(DAYS);
  });
  it('a trip with no way back on file is its first day alone', async () => {
    set(draft(), { golf_travel_itineraries: { data: [trip({ return_date: null })] } });
    expect(away((await home()).week)).toEqual([['3', 'Coastal Invitational']]);
  });
  it('trips that didn’t load are logged, and the week still draws', async () => {
    set(draft(), { golf_travel_itineraries: { data: null, error: { message: 'down' } } });
    const { week } = await home();
    expect(week).toHaveLength(7);
    expect(away(week)).toEqual([]);
    expect(log).toHaveBeenCalledWith('practice.home', 'trips', expect.anything(), 'practice_plans');
  });
});
