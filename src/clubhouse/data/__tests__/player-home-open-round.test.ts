import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * home-02: a round that was started and never posted has to stay on the player's Home, however old it is. The live card only
 * reads today and yesterday, so a finished round from last week was on no screen the player opens first.
 */

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { loadPlayerHome } from '../player-home';

type Filters = Array<[string, unknown[]]>;
const status = (f: Filters) => f.find(([k, a]) => k === 'eq' && a[0] === 'status')?.[1][1];

const open = (id: string, over: Record<string, unknown> = {}) => ({
  id, course_name: 'Hope Valley CC', tees_played: 'Blue', round_date: '2026-10-07', round_type: 'qualifier', holes_played: 18, current_hole: 18, updated_at: '2026-10-07T21:00:00Z', ...over,
});
const holes = (round: string, n: number) => Array.from({ length: n }, (_, i) => ({ round_id: round, hole_number: i + 1, par: 4, score: 4 }));
const base = (rounds: unknown[], scored: unknown[], posted: unknown[] = []): import('../../__tests__/supabase-fake').ChFakeTables => ({
  golf_team_settings: { data: { timezone: 'America/New_York' } },
  golf_events: { data: [] },
  golf_rounds: (f) => ({ data: status(f) === 'in_progress' ? rounds : status(f) === 'completed' && f.some(([k, a]) => k === 'in' && a[0] === 'round_date') ? posted : [] }),
  golf_holes: { data: scored },
});
const load = () => loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' });

beforeEach(() => {
  // Monday 12 October, noon in New York: the round below is five days old.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-12T16:00:00Z'));
});
afterEach(() => {
  tables.current = {};
  vi.useRealTimers();
});

describe('player Home · the round not posted yet (home-02)', () => {
  it('returns a round started five days ago with all 18 holes scored, ready to post', async () => {
    tables.current = base([open('u1')], holes('u1', 18));
    expect((await load()).openRound).toMatchObject({ id: 'u1', course: 'Hope Valley CC', date: '2026-10-07', holes: 18, readyToSubmit: true });
  });

  it('returns an unfinished round with the holes it has', async () => {
    tables.current = base([open('u1')], holes('u1', 7));
    const round = (await load()).openRound;
    expect(round).toMatchObject({ id: 'u1', readyToSubmit: false, nextHole: 8 });
    expect(round?.played).toHaveLength(7);
  });

  it('puts the round that only needs posting before a newer one that is half played', async () => {
    tables.current = base([open('new', { round_date: '2026-10-10' }), open('done')], [...holes('new', 5), ...holes('done', 18)]);
    expect((await load()).openRound?.id).toBe('done');
  });

  it('leaves out a round with no hole scored: there is nothing to finish or post', async () => {
    tables.current = base([open('empty')], []);
    expect((await load()).openRound).toBeNull();
  });

  it('never asks for a second post of a course and day that already has one', async () => {
    tables.current = base([open('u1')], holes('u1', 18), [{ course_name: 'Hope Valley CC', round_date: '2026-10-07', total_score: 74 }]);
    const data = await load();
    expect(data.openRound).toBeNull();
    // The live card reads this, so today's copy of the same round is not offered either.
    expect(data.heldRounds).toEqual(['u1']);
  });

  it('says so when the read fails, never "no round"', async () => {
    const t = base([], []);
    tables.current = { ...t, golf_rounds: (f) => (status(f) === 'in_progress' ? { error: { message: 'boom' } } : { data: [] }) };
    const data = await load();
    expect(data.openRound).toBeUndefined();
    expect(data.openRoundError).toBe(true);
  });

  it('a finished round that can’t be checked against the posted ones is a failed read, not a Post round', async () => {
    const t = base([open('u1')], holes('u1', 18));
    tables.current = { ...t, golf_rounds: (f) => (status(f) === 'in_progress' ? { data: [open('u1')] } : f.some(([k, a]) => k === 'in' && a[0] === 'round_date') ? { error: { message: 'boom' } } : { data: [] }) };
    const data = await load();
    expect(data.openRound).toBeUndefined();
    expect(data.openRoundError).toBe(true);
  });
});
