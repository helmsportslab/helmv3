import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import { loadRounds } from '@/lib/coachhelm/v3/chat/work-out/load';

/**
 * Ask works out a stat of its own over the rounds Stats counts. `src/lib` cannot import the Stats loader, so the calculator has its own
 * read, and this holds the two together: the same rows, one player at a time, the same rounds with holes and the same rounds without.
 */

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { countsForScoring, loadSeasonRounds, type ChRound } from '../season';
import { hasHoleScores } from '../round-scope';
import { filterFor, type ChFilter } from '../stats-filter';
import { roundsInFilter } from '../stats-common';

const TEAM = 'team-a';
const SEASON = '2026-08-01';
const FLOOR = '2025-12-21';
type Rec = Record<string, unknown>;

const row = (id: string, round_date: string, over: Rec = {}): Rec => ({
  id,
  player_id: 'p1',
  team_id: TEAM,
  is_test: false,
  status: 'completed',
  round_date,
  created_at: `${round_date}T20:00:00.000Z`,
  course_library: null,
  course_name: 'Hilltop',
  round_type: 'tournament',
  holes_played: 18,
  total_score: 74,
  score_to_par: 2,
  front_nine: 37,
  back_nine: 37,
  total_putts: 31,
  strokes_gained_total: -3,
  ...over,
});
const asTotal = { front_nine: null, back_nine: null, total_putts: null, strokes_gained_total: null };

/** Every kind of row the rule turns on, with two pairs on one day whose ids sort against the order they were posted in. */
const ROWS: Rec[] = [
  row('t1', '2026-09-26', { ...asTotal, round_type: 'qualifier' }),
  row('t2', '2026-09-25', { ...asTotal, round_type: 'qualifier' }),
  row('a-early', '2026-10-04', { created_at: '2026-10-04T15:00:00.000Z' }),
  row('z-late', '2026-10-04', { created_at: '2026-10-04T22:00:00.000Z' }),
  row('nine', '2026-10-05', { holes_played: 9, total_score: 37, front_nine: 37, back_nine: null, total_putts: 15 }),
  row('nine-total', '2026-10-06', { ...asTotal, holes_played: 9, total_score: 37 }),
  row('practice', '2026-10-07', { round_type: 'practice' }),
  row('no-kind', '2026-10-08', { round_type: null }),
  row('odd-kind', '2026-10-09', { round_type: 'scramble' }),
  row('no-length', '2026-10-10', { holes_played: null }),
  row('half', '2026-10-11', { back_nine: null }),
  row('no-total', '2026-10-12', { total_score: null }),
  row('too-low', '2026-10-13', { total_score: 37, front_nine: 19, back_nine: 18, total_putts: 18 }),
  row('too-good', '2026-10-14', { strokes_gained_total: 34.5 }),
  row('stale', '2026-10-15', { total_score: 99 }),
  row('test', '2026-10-16', { is_test: true }),
  row('open', '2026-10-17', { status: 'in_progress' }),
  // A coach of two teams: the database shows them this one too, and Stats counts it.
  row('elsewhere', '2026-10-18', { team_id: 'team-b' }),
  row('no-team', '2026-10-19', { team_id: null }),
  ...Array.from({ length: 14 }, (_, i) => row(`s${String(i).padStart(2, '0')}`, `2026-0${3 + (i % 5)}-1${i % 9}`, { round_type: i % 3 ? 'tournament' : 'qualifier' })),
  row('b-early', '2026-02-02', { created_at: '2026-02-02T15:00:00.000Z' }),
  row('y-late', '2026-02-02', { created_at: '2026-02-02T22:00:00.000Z' }),
  row('too-old', '2025-12-20'),
];
const client = () => createFakeSupabase({ tables: { golf_rounds: ROWS.map((r) => ({ ...r })) } });

/** The rounds Stats counts: its loader, its practice rule (left out unless the filter names a kind), its filter. */
async function onStats(f: ChFilter, since: string): Promise<{ holed: string[]; totals: string[] }> {
  const { rounds, error } = await loadSeasonRounds(client() as unknown as Parameters<typeof loadSeasonRounds>[0], ['p1'], { surface: 'test', since });
  expect(error).toBe(false);
  const window = roundsInFilter(f.types.length ? rounds : rounds.filter(countsForScoring), f, SEASON);
  const ids = (list: ChRound[]) => list.map((r) => r.id);
  return { holed: ids(window.filter(hasHoleScores)), totals: ids(window.filter((r) => !hasHoleScores(r))) };
}
async function inAsk(over: { from: string; to?: string; newest: number | null; round_type?: 'practice' | 'qualifier' | 'tournament' }) {
  const found = await loadRounds(client() as unknown as Parameters<typeof loadRounds>[0], { players: [{ id: 'p1', name: 'Eli Brandt' }], to: null, round_type: null, every_kind: false, ...over });
  return { holed: found!.rounds.map((r) => r.id), totals: found!.totals.map((r) => r.id), practice: found!.practice, nine: found!.nine };
}

describe('the rounds Ask works a stat out from are the rounds Stats counts', () => {
  it.each([5, 10, 20])('the newest %i, rounds posted as a total taking their place', async (n) => {
    const stats = await onStats(filterFor('last10', n as 5 | 10 | 20), FLOOR);
    expect(await inAsk({ from: FLOOR, newest: n })).toMatchObject(stats);
    expect(stats.holed.length + stats.totals.length).toBe(n);
  });

  it('this season, and one kind of round in it', async () => {
    const stats = await onStats(filterFor('season'), SEASON);
    expect(await inAsk({ from: SEASON, newest: null })).toMatchObject(stats);
    expect(stats.totals).toEqual(['t1', 't2']);
    for (const kind of ['practice', 'qualifier', 'tournament'] as const) {
      expect(await inAsk({ from: SEASON, newest: null, round_type: kind })).toMatchObject(await onStats({ ...filterFor('season'), types: [kind] }, SEASON));
    }
  });

  it('says how many it left out for being practice or nine holes, so an empty window can say why', async () => {
    expect(await inAsk({ from: SEASON, newest: null })).toMatchObject({ practice: 2, nine: 1 });
    expect(await inAsk({ from: SEASON, newest: null, round_type: 'practice' })).toMatchObject({ practice: 0, nine: 0 });
  });
});
