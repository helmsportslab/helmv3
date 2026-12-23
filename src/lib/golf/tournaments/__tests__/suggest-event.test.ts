import { describe, expect, it } from 'vitest';
import { planTourEvent, suggestTourEvent } from '../suggest-event';

const c = (player: string, date: string, over: Record<string, unknown> = {}) => ({ round_id: `${player}-${date}`, player_id: player, round_date: date, course_name: 'Pines', holes_played: 18, ...over });
const find = (rows: ReturnType<typeof c>[], tournaments: Array<{ start_date: string; end_date: string }> = []) => suggestTourEvent(rows, { since: '2026-08-01', tournaments });
const five = [c('a', '2026-10-05'), c('b', '2026-10-05'), c('c', '2026-10-05'), c('d', '2026-10-06'), c('e', '2026-10-06', { course_name: ' pines ' })];

describe('suggestTourEvent (RND-C36)', () => {
  it('five tournament rounds on Oct 5 and 6 with no links give one suggestion naming 5 players', () => {
    expect(find(five)).toMatchObject({ course: 'Pines', start: '2026-10-05', end: '2026-10-06', playerIds: ['a', 'b', 'c', 'd', 'e'] });
  });
  it('two players, a day between, another course or no course is no event', () => {
    expect(find(five.slice(0, 2))).toBeNull();
    expect(find([c('a', '2026-10-05'), c('b', '2026-10-05'), c('c', '2026-10-07')])).toBeNull();
    expect(find([c('a', '2026-10-05'), c('b', '2026-10-05'), c('c', '2026-10-05', { course_name: 'Oaks' })])).toBeNull();
    expect(find(['a', 'b', 'c'].map((p) => c(p, '2026-10-05', { course_name: null })))).toBeNull();
  });
  it('leaves last season, and dates that already hold a tournament, alone', () => {
    expect(find(['a', 'b', 'c'].map((p) => c(p, '2026-07-31')))).toBeNull();
    expect(find(five, [{ start_date: '2026-10-06', end_date: '2026-10-07' }])).toBeNull();
    expect(find(five, [{ start_date: '2026-10-07', end_date: '2026-10-08' }])).not.toBeNull();
  });
  it('asks about the newest group first', () => {
    expect(find([...five, ...['a', 'b', 'c'].map((p) => c(p, '2026-11-02', { course_name: 'Oaks' }))])?.course).toBe('Oaks');
  });
});

describe('planTourEvent', () => {
  it('a day with two cards for one player is two rounds, in the order they were started', () => {
    const rows = [c('a', '2026-10-05', { round_id: 'a2' }), c('a', '2026-10-05', { round_id: 'a1' }), c('b', '2026-10-05'), c('a', '2026-10-06')];
    const plan = planTourEvent(rows, new Map([['a1', '2026-10-05T18:00:00Z'], ['a2', '2026-10-05T13:00:00Z']]));
    expect(plan?.map((r) => [r.date, r.rounds.find((x) => x.playerId === 'a')?.roundId])).toEqual([['2026-10-05', 'a2'], ['2026-10-05', 'a1'], ['2026-10-06', 'a-2026-10-06']]);
  });
  it('more rounds than an event holds is no plan', () => {
    expect(planTourEvent(Array.from({ length: 7 }, (_, i) => c('a', `2026-10-0${i + 1}`)))).toBeNull();
  });
  it('nines and eighteens together are no event: a nine would count as a full card', () => {
    expect(planTourEvent([c('a', '2026-10-05'), c('b', '2026-10-05'), c('c', '2026-10-05', { holes_played: 9 })])).toBeNull();
    expect(planTourEvent([c('a', '2026-10-05', { holes_played: null }), c('b', '2026-10-05')])).not.toBeNull();
    expect(planTourEvent(['a', 'b', 'c'].map((p) => c(p, '2026-10-05', { holes_played: 9 })))).toHaveLength(1);
  });
});
