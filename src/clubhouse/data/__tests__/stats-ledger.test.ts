import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The Strokes ledger's derived figures (docs/clubhouse/team-stats-ledger DATA-CONTRACT): pure rules, each absent without data,
 * and the loader adds them only with the flag on. The tournaments read has its own failure that never fails the page.
 */

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/lib/admin/rls-denial', () => ({ maybeCaptureRlsDenial: vi.fn() }));

import { biggestGap, biggestMovers, doublesOf, doublesPerRound, fairwaysRate, gapShare, ledgerEvents, ledgerFields, legHalfChange, legWindowChange, usualWeek } from '../stats-ledger';
import { loadTeamStats } from '../stats-team';
import { shotsAnswer } from './sg-shots-fake';
import { coverageLine } from '../../screens/stats/ledger/ledger-model';
import { LEDGER_LEG_PILLARS, LEDGER_PILLARS } from '../../screens/stats/ledger/ledger-pillars';

describe('fairwaysRate', () => {
  it('sums hit over played across rounds, whole percent', () => {
    expect(fairwaysRate([{ fairways_hit: 7, fairways_total: 14 }, { fairways_hit: 10, fairways_total: 14 }, null])).toBe(61);
  });
  it('is null with no fairway recorded', () => {
    expect(fairwaysRate([{ fairways_hit: null, fairways_total: 14 }, { fairways_hit: 0, fairways_total: 0 }])).toBeNull();
  });
});

describe('doublesPerRound', () => {
  it('per 18 holes, one decimal; a nine-hole round counts half', () => {
    expect(doublesPerRound([{ holes_played: 18, doubles: 2 }, { holes_played: 18, doubles: 1 }, { holes_played: 9, doubles: 1 }])).toBe(1.6);
  });
  it('is null when no round has its counts', () => {
    expect(doublesPerRound([{ holes_played: 18, doubles: null }])).toBeNull();
    expect(doublesOf({ double_bogeys: 1, triple_plus: null })).toBeNull();
    expect(doublesOf({ double_bogeys: 1, triple_plus: 2 })).toBe(3);
  });
});

describe('the usual week (STAT-C2)', () => {
  it('spans one spread either side of the mean week, over the weeks with three rounds or more', () => {
    const u = usualWeek([-3, -2, -3, -2, -9], [6, 6, 6, 6, 1])!;
    expect(u.lo).toBeCloseTo(-3.08, 2);
    expect(u.hi).toBeCloseTo(-1.92, 2);
  });
  it('has no usual week under four weeks of three rounds, or when every week is the same', () => {
    expect(usualWeek([-3, -2, -3, -2], [6, 6, 6, 2])).toBeNull();
    expect(usualWeek([-3, -3, -3, -3], [6, 6, 6, 6])).toBeNull();
  });
});

describe('biggestGap and gapShare', () => {
  it('names the leg losing most, and its share of what the losing legs give away', () => {
    const legs = [-0.4, -1.2, 0.3, null];
    expect(biggestGap(legs)).toBe(1);
    expect(gapShare(legs, 1)).toBe(75);
  });
  it('names no gap when no leg loses, or every leg is null', () => {
    expect(biggestGap([0.1, 0.4, null, 0])).toBeNull();
    expect(biggestGap([null, null, null, null])).toBeNull();
    expect(gapShare([0.1], null)).toBeNull();
  });
});

describe('the biggest movers (STAT-C3)', () => {
  const r = (v: number | null, holes = 18) => ({ holes_played: holes, v });
  it('a player’s newer half less their older half in one leg with its standard error, needing four whole rounds', () => {
    const c = legHalfChange([r(-2), r(-2), r(0), r(0)], (x) => x.v, 3)!;
    expect(c.delta).toBe(2);
    // Under five rounds a half, the putting leg's own pooled spread (2.0): sqrt(4/2 + 4/2).
    expect(c.se).toBeCloseTo(2, 5);
    expect(legHalfChange([r(-2), r(0), r(1)], (x) => x.v, 3)).toBeNull();
    expect(legHalfChange([r(-2), r(null), r(0), r(1), r(1, 9)], (x) => x.v, 3)).toBeNull();
  });

  // Stats root cause STAT-C36: the pillars' change against the window before. Under five rounds a side the leg's own pooled spread stands in.
  it('a leg’s change between two windows is the later less the earlier, a nine at half weight', () => {
    const c = legWindowChange([r(-1), r(-1), r(2, 9)], [r(-2), r(-2)], (x) => x.v, 3)!;
    expect(c.delta).toBeCloseTo((-1 - 1 + 2) / 2.5 + 2, 5);
    expect(c.se).toBeGreaterThan(0);
    expect(legWindowChange([r(-1)], [r(null)], (x) => x.v, 3)).toBeNull();
  });
  const at = (delta: number, se: number) => ({ delta, se });
  it('names only a change past its normal swing, slipping players first, three at most, each player once', () => {
    const m = biggestMovers([
      { playerId: 'a', name: 'Ada', legs: [at(0.9, 0.3), null, null, at(1.4, 0.5)] },
      { playerId: 'b', name: 'Bo', legs: [null, at(-1.4, 0.4), null, null] },
      { playerId: 'c', name: 'Cy', legs: [at(-3, 2), null, null, null] },
      { playerId: 'd', name: 'Di', legs: [at(2, 0.5), null, null, null] },
      { playerId: 'e', name: 'Ed', legs: [at(-1.1, 0.4), null, null, null] },
    ]);
    expect(m!.map((x) => [x.name, x.leg, x.delta])).toEqual([['Bo', 1, -1.4], ['Ed', 0, -1.1], ['Di', 0, 2]]);
  });
  it('measured but nobody past it is an empty list; nobody measured is null', () => {
    expect(biggestMovers([{ playerId: 'c', name: 'Cy', legs: [at(-1.4, 1), null, null, null] }])).toEqual([]);
    expect(biggestMovers([{ playerId: 'a', name: 'Ada', legs: [null, null, null, null] }])).toBeNull();
  });
});

describe('ledgerEvents', () => {
  const ev = (id: string, startDate: string) => ({ id, name: id, startDate, endDate: startDate });
  it('the window’s events oldest first, and the next one after today', () => {
    const out = ledgerEvents([ev('c', '2027-02-09'), ev('a', '2026-09-14'), ev('b', '2026-10-05'), ev('old', '2026-07-01'), ev('d', '2027-03-01')], '2026-08-20', '2026-12-14');
    expect(out.events.map((e) => e.id)).toEqual(['a', 'b']);
    expect(out.nextEvent?.id).toBe('c');
  });
  it('no next event when none is scheduled', () => {
    expect(ledgerEvents([ev('a', '2026-09-14')], '2026-08-20', '2026-12-14').nextEvent).toBeNull();
  });
});

describe('ledgerFields', () => {
  it('leaves every field out when there is no data', () => {
    expect(ledgerFields({ fairwayRows: [], doubleRounds: [], teamSgWeeks: [], sgWeekRounds: [], legTotals: [null, null, null, null], playerLegChanges: [] })).toEqual({});
  });
});

describe('LEDGER_PILLARS', () => {
  it('holds the five pillars the owner chose, the four legs in LEGS order', () => {
    expect(LEDGER_PILLARS.map((p) => p.name)).toEqual(['Off the tee', 'Approach', 'Around the green', 'Putting', 'Scoring']);
    expect(LEDGER_LEG_PILLARS.map((p) => p.kind.leg)).toEqual([0, 1, 2, 3]);
    for (const p of LEDGER_PILLARS) expect(p.token).toMatch(/^var\(--ch-(leg-[a-z]+|ink-500)\)$/);
  });
});

// The loader: Monday 14 December 2026, a season of shot-tracked rounds.
const NOW = new Date('2026-12-14T17:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);
const round = (player: string, week: number, sg: number) => ({
  id: `${player}-w${week}`, player_id: player, round_date: day(week * 7 + 2), total_score: 76, score_to_par: 4, front_nine: 38, back_nine: 38,
  holes_played: 18, status: 'completed', is_test: false, round_type: 'tournament', course_name: 'Pines', tees_played: 'White', total_putts: 31, total_gir: 10,
  total_gir_possible: 18, strokes_gained_total: sg, strokes_gained_tee: sg / 4, strokes_gained_approach: sg / 2, strokes_gained_around_green: sg / 8, strokes_gained_putting: sg / 8,
});
const ROUNDS = Array.from({ length: 8 }, (_, w) => ['ada', 'bo', 'cy'].map((p) => round(p, w, -2 - w * 0.25))).flat();
const CACHE = ROUNDS.map((r) => ({ round_id: r.id, fairways_hit: 7, fairways_total: 14, greens_hit: 9, greens_total: 18, double_bogeys: 1, triple_plus: 0, birdies: 2, eagles: 0, pars: 10, bogeys: 5 }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  tables.current = {
    golf_teams: { data: { name: 'Varsity', gender: 'women' } },
    golf_team_members: { data: [{ player: { id: 'ada', first_name: 'Ada', last_name: 'Lin' } }, { player: { id: 'bo', first_name: 'Bo', last_name: 'Fox' } }, { player: { id: 'cy', first_name: 'Cy', last_name: 'Park' } }] },
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_rounds: { data: ROUNDS },
    golf_round_stats_cache: { data: CACHE },
    golf_pga_standards: { data: [{ metric_id: 'fairway_pct', pga_tour_value: 70 }] },
    golf_shots: shotsAnswer(ROUNDS.map((r) => r.id)),
    golf_tournaments: { data: [{ id: 'e1', name: 'Old Town', start_date: day(20), end_date: day(19) }, { id: 'e2', name: 'Spring Open', start_date: '2027-02-09', end_date: '2027-02-10' }] },
  };
});
afterEach(() => {
  vi.useRealTimers();
  tables.current = {};
});

const LEDGER_KEYS = ['fairwaysRate', 'fairwaysTour', 'doublesPerRound', 'sgWeekRounds', 'sgUsual', 'biggestGap', 'gapShare', 'movers', 'events', 'nextEvent', 'eventsError', 'ledgerToday'];

describe('loadTeamStats and the ledger flag', () => {
  it('flag off: no ledger field and no tournaments read, so the page reads as today', async () => {
    const read = vi.fn(() => ({ data: [] }));
    tables.current.golf_tournaments = read;
    const data = await loadTeamStats({ teamId: 't1', window: 'season' });
    for (const k of LEDGER_KEYS) expect(data).not.toHaveProperty(k);
    expect(read).not.toHaveBeenCalled();
  });

  it('a tournament that is only on the calendar is Up next, and one that is set up is listed once, under Tournaments', async () => {
    const entry = (id: string, title: string, date: string) => ({ id, title, start_time: `${date}T14:00:00Z`, end_time: `${date}T22:00:00Z`, all_day: false });
    tables.current.golf_events = { data: [entry('c1', 'Winter Invitational', '2027-01-16'), entry('c2', 'Winter Invitational', '2027-01-17'), entry('c3', 'Spring Open Rd 1', '2027-02-09')] };
    tables.current.golf_tournament_rounds = { data: [{ round_event_id: 'c3' }] };
    const data = await loadTeamStats({ teamId: 't1', window: 'season', ledger: true });
    expect(data.nextEvent).toEqual({ id: 'c1', name: 'Winter Invitational', startDate: '2027-01-16', endDate: '2027-01-17', source: 'calendar' });
    expect(data.eventsError).toBe(false);

    // The calendar cannot be read: the ledger says its tournaments didn't load, never that nothing is scheduled.
    tables.current.golf_events = { data: null, error: { message: 'boom' } };
    const failed = await loadTeamStats({ teamId: 't1', window: 'season', ledger: true });
    expect(failed.eventsError).toBe(true);
    expect(failed.nextEvent).toBeNull();
  });

  it('the head names the season only while every round in the window is this season’s, and always gives the real dates', async () => {
    const all = await loadTeamStats({ teamId: 't1', window: 'last10' });
    expect(all.season).toBe('2026–27');
    // Four rounds this fall and the rest last spring: two seasons, so the dates speak and no season is named.
    const spring = ROUNDS.map((r, i) => (i < 4 ? r : { ...r, round_date: '2026-03-09' }));
    tables.current.golf_rounds = { data: spring };
    const crossed = await loadTeamStats({ teamId: 't1', window: 'last10' });
    expect(crossed.season).toBeNull();
    expect(crossed.windowLabel).toMatch(/Mar 9.* to .*Dec 12/);
  });

  it('counts the players in the team figure, not the rounds: one with under three rounds is named as missing', async () => {
    tables.current.golf_rounds = { data: ROUNDS.filter((r) => r.player_id !== 'cy' || r.id === 'cy-w0' || r.id === 'cy-w1') };
    const data = await loadTeamStats({ teamId: 't1', window: 'season', ledger: true });
    expect(data.roundCount).toBe(18);
    expect(data.sgPlayers).toEqual({ counted: 2, of: 3 });
    expect(coverageLine(data)).toBe('From 2 of 3 players. 1 needs 3 rounds with shots');
  });

  it('each best that is about one round carries that round', async () => {
    const { bests } = await loadTeamStats({ teamId: 't1', window: 'season' });
    expect(ROUNDS.map((r) => r.id)).toContain(bests.find((b) => b.label === 'Low round')!.roundId);
    expect(bests.find((b) => b.label === 'Most improved')?.roundId).toBeUndefined();
  });

  it('flag on: the derived figures and the tournaments, the rest unchanged', async () => {
    const off = await loadTeamStats({ teamId: 't1', window: 'season' });
    const on = await loadTeamStats({ teamId: 't1', window: 'season', ledger: true });
    expect(on.fairwaysRate).toBe(50);
    expect(on.fairwaysTour).toBe(70);
    expect(on.doublesPerRound).toBe(1);
    expect(on.biggestGap).toBe(1);
    expect(on.sgWeekRounds).toEqual(on.team.sg.map((v) => (v == null ? 0 : 3)));
    expect(on.sgUsual!.lo).toBeLessThan(on.sgUsual!.hi);
    // Newer rounds are better by one stroke a round in total: half of that on approach, inside its normal swing, so nobody is named.
    expect(on.movers).toEqual([]);
    expect(on.events!.map((e) => e.name)).toEqual(['Old Town']);
    expect(on.nextEvent!.name).toBe('Spring Open');
    expect(on.eventsError).toBe(false);
    expect(on.ledgerToday).toBe('2026-12-14');
    // Strokes gained against the team's own Tour: a women's team is graded on the women's baseline.
    expect(on.tour).toBe('lpga');
    const strip = (d: object) => Object.fromEntries(Object.entries(d).filter(([k]) => !LEDGER_KEYS.includes(k)));
    expect(strip(on)).toEqual(strip(off));
  });

  it('a failed tournaments read is the ledger’s own: no pins, no next event, the page loads', async () => {
    tables.current.golf_tournaments = { error: { message: 'boom', code: '500' } };
    const on = await loadTeamStats({ teamId: 't1', window: 'season', ledger: true });
    expect(on.roundsError).toBe(false);
    expect(on.eventsError).toBe(true);
    expect(on.events).toEqual([]);
    expect(on.nextEvent).toBeNull();
    expect(on.fairwaysRate).toBe(50);
  });
});
