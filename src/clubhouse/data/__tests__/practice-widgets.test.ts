import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The reads behind Practice's widgets: a player's rows only, a failed read said as failed, a drill's use counted from played plans. Synthetic ids only. */
type Answer = { data: unknown; error: { code?: string; message: string } | null };
const answers: Record<string, Answer> = {};
const calls: Array<[string, string, ...unknown[]]> = [];
function from(table: string) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'is', 'not', 'lt', 'lte', 'order', 'range', 'limit', 'maybeSingle'])
    chain[m] = (...a: unknown[]) => {
      calls.push([table, m, ...a]);
      return chain;
    };
  chain.then = (ok: (a: Answer) => unknown) => Promise.resolve(answers[table] ?? { data: [], error: null }).then(ok);
  return chain;
}
const log = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: async () => ({ data: [], error: null }) }) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: (...a: unknown[]) => log(...a) }));
vi.mock('../practice-home-follow', () => ({ loadRowFollow: async () => new Map([['p2', { ownWork: { done: 2, of: 9 } }]]) }));

import { PI_DATA } from '../../preview/fixtures-practice-insights';
import { loadGroupScores, loadLastPractice, loadMyDrills, loadPlanBuckets } from '../practice-widgets';
import { teamDrillsIn } from '../practice-library';

const row = (plan: string, player: string, value: number, at: string) => ({ id: `${plan}-${player}`, plan_id: plan, block_id: 'b', drill_id: 'd1', player_id: player, format: 'makes', value, attempts: 10, entered_at: at });
beforeEach(() => {
  for (const k of Object.keys(answers)) delete answers[k];
  calls.length = 0;
  log.mockReset();
});

describe('loadMyDrills', () => {
  const names = { drills: new Map([['d1', 'Six-footers']]), plans: new Set(['p1']) };
  it('asks for the player’s own rows, and links only a plan they can open', async () => {
    answers.golf_practice_drill_results = { data: [row('p1', 'me', 6, '2026-12-01T20:00:00Z')], error: null };
    expect(await loadMyDrills('me', names)).toMatchObject([{ name: 'Six-footers', href: '/golf/dashboard/practice/plan/p1' }]);
    expect(calls).toContainEqual(['golf_practice_drill_results', 'eq', 'player_id', 'me']);
    answers.golf_practice_drill_results = { data: [row('gone', 'me', 6, '2026-12-01T20:00:00Z')], error: null };
    expect(await loadMyDrills('me', names)).toMatchObject([{ href: null }]);
    // Only the scores table is read: no strokes gained, no roster, no drill bank.
    expect(new Set(calls.map((c) => c[0]))).toEqual(new Set(['golf_practice_drill_results']));
  });
  it('a failed read is failed, and a table this database doesn’t have is none', async () => {
    answers.golf_practice_drill_results = { data: null, error: { code: '42501', message: 'no' } };
    expect(await loadMyDrills('me', names)).toBe('failed');
    expect(log).toHaveBeenCalledTimes(1);
    answers.golf_practice_drill_results = { data: null, error: { code: '42P01', message: 'missing' } };
    expect(await loadMyDrills('me', names)).toBeNull();
  });
});

describe('loadLastPractice', () => {
  const base = PI_DATA.practices[0]!;
  const data = { ...PI_DATA, practices: [{ ...base, planId: 'p1', day: '2026-12-01', at: Date.parse('2026-12-01T19:00:00Z'), upcoming: false }, { ...base, planId: 'p2', day: '2026-12-08', at: Date.parse('2026-12-08T19:00:00Z'), upcoming: false }, { ...base, planId: 'p3', day: '2026-12-15', upcoming: true }] };
  const NOW = new Date('2026-12-09T12:00:00Z');
  it('is never the one still running', async () => {
    answers.golf_practice_plans = { data: { published_version: null }, error: null };
    expect((await loadLastPractice('t', data, new Date('2026-12-08T19:05:00Z')))?.planId).toBe('p1');
  });
  it('is the newest that is over, with its scores beside the time before and its own work', async () => {
    answers.golf_practice_plans = { data: { published_version: 1 }, error: null };
    answers.golf_practice_drill_results = { data: [row('p1', 'a', 4, '2026-12-01T20:00:00Z'), row('p2', 'a', 7, '2026-12-08T20:00:00Z')], error: null };
    expect(await loadLastPractice('t', data, NOW)).toMatchObject({ planId: 'p2', ownWork: { done: 2, of: 9 }, scores: [{ average: 7, before: { average: 4, day: '2026-12-01' } }] });
    expect(calls).toContainEqual(['golf_practice_drill_results', 'eq', 'team_id', 't']);
  });
  it('says its scores failed rather than that nothing was scored', async () => {
    answers.golf_practice_plans = { data: { published_version: null }, error: null };
    answers.golf_practice_drill_results = { data: null, error: { code: '42501', message: 'no' } };
    const last = await loadLastPractice('t', data, NOW);
    expect(last?.scores).toBe('failed');
    expect(last).not.toHaveProperty('ownWork');
  });
  it('is nothing before a first practice', async () => {
    expect(await loadLastPractice('t', { ...data, practices: data.practices.slice(2) }, NOW)).toBeNull();
  });
});

describe('loadPlanBuckets', () => {
  const body = { variants: { main: { blocks: [{ kind: 'team', len: 30, drill: { src: 'team', id: 'd1' } }, { kind: 'team', len: 20, drill: { src: 'team', id: 'd2' } }, { kind: 'break', len: 10 }] } } } as unknown as Parameters<typeof loadPlanBuckets>[1];
  const kept = { 'team:d1': { area: 'putting' } } as unknown as Parameters<typeof loadPlanBuckets>[2];
  it('reads a drill as published, and the bank only for one the version didn’t keep', async () => {
    answers.golf_team_drills = { data: [{ id: 'd2', area: 'tee' }], error: null };
    expect(await loadPlanBuckets('t', body, kept)).toEqual({ putting: 30, tee: 20, break: 10 });
    expect(calls).toContainEqual(['golf_team_drills', 'in', 'id', ['d2']]);
  });
  it('says failed when the bank didn’t read', async () => {
    answers.golf_team_drills = { data: null, error: { code: '42501', message: 'no' } };
    expect(await loadPlanBuckets('t', body, kept)).toBe('failed');
  });
});

it('teamDrillsIn: each of the team’s drills once, in blocks and in stations, and never GolfHelm’s', () => {
  const team = (id: string) => ({ src: 'team', id });
  const layouts = { main: { blocks: [{ kind: 'team', drill: team('d1') }, { kind: 'stations', stations: [{ drill: team('d1') }, { drill: team('d2') }, { drill: { src: 'lib', id: 'g1' } }] }] }, rain: null };
  expect([...teamDrillsIn(layouts)].sort()).toEqual(['d1', 'd2']);
  expect([...teamDrillsIn(null)]).toEqual([]);
});

describe('loadGroupScores', () => {
  const groups = [{ id: 'g1', name: 'Early', playerIds: ['a'] }, { id: 'g2', name: 'Late', playerIds: ['c'] }];
  it('reads this team’s results, and still shows them when the drills’ names don’t load', async () => {
    answers.golf_practice_drill_results = { data: [row('p1', 'a', 4, '2026-12-01T20:00:00Z'), row('p1', 'c', 7, '2026-12-01T20:00:00Z')], error: null };
    answers.golf_team_drills = { data: null, error: { message: 'no' } };
    expect(await loadGroupScores('t', groups)).toMatchObject({ planId: 'p1', rows: [{ name: 'Drill', averages: [4, 7], best: 1 }] });
    expect(calls).toContainEqual(['golf_practice_drill_results', 'eq', 'team_id', 't']);
    expect(log).toHaveBeenCalledTimes(1);
  });
  it('a failed read is failed, and a table this database doesn’t have is none', async () => {
    answers.golf_practice_drill_results = { data: null, error: { code: '42501', message: 'no' } };
    expect(await loadGroupScores('t', groups)).toBe('failed');
    answers.golf_practice_drill_results = { data: null, error: { code: '42P01', message: 'missing' } };
    expect(await loadGroupScores('t', groups)).toBeNull();
  });
});
