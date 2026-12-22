/** An approach read is approaches: a chip from beside the green or a penalty row is not a shot "from 150 and in" (22 Dec 2026). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { CoachChatContext } from '../context';
import { getShotPattern, type ShotRow } from '../shot-reads';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T16:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const ctx = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Finley University', timezone: 'America/New_York', roster: [{ id: 'p-1', name: 'Jonah Okafor' }] } as unknown as CoachChatContext;
const shot = (id: string, shot_type: string | null, yards: number, leftFeet: number, more: Partial<ShotRow> = {}): ShotRow => ({
  id, round_id: 'r-1', hole_id: null, shot_type, miss_direction: null, distance_to_hole_before: yards, distance_unit_before: 'yards', distance_to_hole_after: leftFeet, distance_unit_after: 'feet',
  lie_before: 'fairway', lie_after: 'green', club_type: 'non_driver', is_penalty: false, putt_distance_feet: null, putt_made: null, ...more,
});
const SHOTS = [
  shot('a1', 'approach', 120, 40), shot('a2', 'approach', 60, 12), shot('a3', null, 90, 30),
  shot('c1', 'around_green', 10, 3), shot('c2', 'around_green', 25, 9),
  shot('x1', 'penalty', 125, 375, { is_penalty: true }), shot('p1', 'putting', 4, 1, { putt_distance_feet: 12 }),
];
function sb() {
  const answer = { data: [{ id: 'r-1', round_date: '2026-07-04', course_name: 'Hilltop', player_id: 'p-1' }, { id: 'r-2', round_date: '2026-09-26', course_name: 'Hilltop', player_id: 'p-1' }], error: null };
  const rounds: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => ok(answer) };
  for (const k of ['select', 'eq', 'gte', 'order', 'limit', 'in']) rounds[k] = () => rounds;
  const shots: Record<string, unknown> = { range: (from: number, to: number) => Promise.resolve({ data: SHOTS.slice(from, to + 1), error: null }) };
  for (const k of ['select', 'in', 'order']) shots[k] = () => shots;
  return { from: (t: string) => (t === 'golf_rounds' ? rounds : shots) } as never;
}
const figures = (env: Awaited<ReturnType<typeof getShotPattern>>) => Object.fromEntries(env.measurements.map((m) => [m.metric_id, m.value]));

describe('get_shots: what counts as a shot at the green', () => {
  it('from 150 and in is the approaches, never the chips, the penalty row or a putt', async () => {
    const env = await getShotPattern(sb(), ctx, { player_id: 'p-1', from_yards: 0, to_yards: 150, since_days: 60, last_rounds: 10 });
    expect(figures(env)).toEqual({ shots_logged: 3, shots_inside_15ft: 1, shots_inside_25ft: 1 });
    expect(env.summary).toBe('Jonah Okafor: 3 shots, chips left out, last 2 rounds.');
  });

  it('a range that ends inside 50 yards is asking about the short game, so chips count', async () => {
    const env = await getShotPattern(sb(), ctx, { player_id: 'p-1', to_yards: 30, since_days: 60, last_rounds: 10 });
    expect(figures(env)).toEqual({ shots_logged: 2, shots_inside_15ft: 2, shots_inside_25ft: 2 });
  });

  it('rounds chosen by number start at the oldest of them, not sixty days ago; a window of days keeps its own start', async () => {
    const byRounds = await getShotPattern(sb(), ctx, { player_id: 'p-1', since_days: 60, last_rounds: 10 });
    expect((byRounds.detail as { since: string }).since).toBe('2026-07-04');
    const byDays = await getShotPattern(sb(), ctx, { player_id: 'p-1', since_days: 60 });
    expect((byDays.detail as { since: string }).since).toBe('2026-10-23');
    expect(byDays.summary).toBe('Jonah Okafor: 3 shots, chips left out, last 60 days.');
  });
});
