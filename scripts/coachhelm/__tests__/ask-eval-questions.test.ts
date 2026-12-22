import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs helper, scripts/ is outside tsconfig.
import { approachesFrom, coachSees, dataQuestions, dayWords, lastVariants, placeOf, scoringRounds, sinceMonth } from '../ask-eval-questions.mjs';
// @ts-expect-error -- plain .mjs helper, scripts/ is outside tsconfig.
import { score } from '../ask-eval-score.mjs';

const TEAM = 'team-1';
const OTHER = 'team-2';
type Round = { id: string; player_id: string; team_id: string | null; round_date: string; [key: string]: unknown };
type Fact = { label: string; kind: string; value?: unknown; anyOf?: unknown[]; iso?: string; optional?: boolean };
type Question = { id: string; viewer: string; ask: string; facts: Fact[]; readings?: Fact[][]; forbid?: Array<{ label: string; re: RegExp }>; card?: string };

const roster = ['Cole Bennett', 'Owen Carter', 'Mason Rivers', 'Tyler Hayes', 'Ethan Park', 'Jackson Hale', 'New Player'].map((name) => ({ id: name.split(' ')[0]!.toLowerCase(), name, first: name.split(' ')[0]! }));

let serial = 0;
const round = (player_id: string, round_date: string, total_score: number, over: Partial<Round> = {}): Round => {
  serial += 1;
  return { id: `r${serial}`, player_id, team_id: TEAM, round_date, course_name: 'Home course', round_type: 'tournament', status: 'completed', holes_played: 18, total_score, strokes_gained_approach: -1, strokes_gained_putting: -1, total_gir: 9, total_gir_possible: 18, ...over };
};
/** Eighteen holes of a round: par 4s made in par, but for the holes named. */
const card = (round_id: string, over: Record<number, { score?: number; putts?: number }> = {}) =>
  Array.from({ length: 18 }, (_, i) => ({ round_id, hole_number: i + 1, par: 4, score: over[i + 1]?.score ?? 4, putts: over[i + 1]?.putts ?? 2 }));

function build(change: (data: { rounds: Round[]; holes: ReturnType<typeof card> }) => void = () => {}) {
  const rounds: Round[] = [];
  for (const [i, p] of roster.slice(0, 6).entries()) for (const day of ['2026-10-04', '2026-10-03', '2026-10-02']) rounds.push(round(p.id, day, 72 + i, { strokes_gained_approach: -i, strokes_gained_putting: -i }));
  const holes = rounds.flatMap((r) => card(r.id));
  const data = { rounds, holes };
  change(data);
  data.rounds.sort((a, b) => (a.round_date < b.round_date ? 1 : a.round_date > b.round_date ? -1 : 0));
  const questions: Question[] = dataQuestions({ teamId: TEAM, today: '2026-12-22', askerId: 'jackson', roster, rounds: data.rounds, holes: data.holes, goals: [{ player_id: 'cole' }], attendance: [] });
  return { ...data, of: (id: string) => questions.find((q) => q.id === id)!, questions };
}
const values = (facts: Fact[]) => facts.map((f) => f.value ?? f.anyOf ?? f.iso);

describe('who may read a round', () => {
  it('gives a coach their team\'s rounds and a round with no team, never one played for another team', () => {
    expect([TEAM, null, OTHER].map((team_id) => coachSees(TEAM)({ team_id }))).toEqual([true, true, false]);
  });

  it('counts only what the coach may read, and says so on a day the player played for someone else', () => {
    const { of } = build(({ rounds }) => {
      rounds.push(round('cole', '2026-10-21', 61, { team_id: OTHER, course_name: 'Springfield Country Club' }), round('cole', '2026-10-05', 80, { team_id: null }));
    });
    // Three for the team and one with no team; the 61 for the other team is not one of them, here or as the best round.
    expect(of('window-cole-rounds-since-aug1').facts[0]!.anyOf).toEqual([4]);
    expect(of('count-rounds-since-sep1').facts[0]!.anyOf).toEqual([19, 19]);
    expect(of('join-best-round-since-sep1').facts[0]!.anyOf).toEqual([72]);

    const hidden = of('join-cole-other-team-day');
    expect(hidden.ask).toContain('October 21');
    expect(score(hidden, 'There are no rounds for Cole on October 21.').allRight).toBe(true);
    expect(score(hidden, 'Cole shot 61 that day.').wrong).toBe(1);
    expect(score(hidden, 'I have no round of his that day, though he played Springfield Country Club.').wrong).toBe(1);
  });

  it('counts every round of their own for the player who asks', () => {
    const { of } = build(({ rounds }) => {
      rounds.push(round('jackson', '2026-10-21', 70, { team_id: OTHER }));
    });
    expect(of('player-my-rounds-since-sep1').facts[0]!.anyOf).toEqual([4]);
    expect(of('sum-difference-cole-owen-rounds').facts[0]!.anyOf).toEqual([0]);
  });
});

describe('which rounds count', () => {
  it('leaves out practice, unfinished and nine-hole rounds, and one with no total', () => {
    const kept = round('cole', '2026-10-04', 72);
    const out = [round('cole', '2026-10-04', 70, { round_type: 'practice' }), round('cole', '2026-10-04', 70, { status: 'in_progress' }), round('cole', '2026-10-04', 36, { holes_played: 9 }), round('cole', '2026-10-04', 0, { total_score: null }), round('owen', '2026-10-04', 70)];
    expect(scoringRounds([...out, kept], 'cole')).toEqual([kept]);
  });

  it('allows every window a tie on the last day allows', () => {
    const [a, b, c] = [round('cole', '2026-10-04', 72), round('cole', '2026-10-03', 73), round('cole', '2026-10-03', 74)];
    expect(lastVariants([a, b, c], 2)).toEqual([[a, b], [a, c]]);
    expect(lastVariants([a, b], 5)).toEqual([[a, b]]);
  });

  it('takes the newest month that has enough, back across a new year', () => {
    expect(sinceMonth('2026-02-10', (first: string) => first <= '2025-12-01')).toBe('2025-12-01');
    expect(sinceMonth('2026-02-10', () => false)).toBeNull();
    expect(dayWords('2026-07-01')).toBe('July 1');
  });
});

describe('questions with two fair readings, and ties', () => {
  it('scores practice in or practice out, each whole', () => {
    const { of } = build(({ rounds, holes }) => {
      const practice = round('owen', '2026-10-06', 71, { round_type: 'practice' });
      rounds.push(practice);
      holes.push(...card(practice.id, { 1: { putts: 3 }, 2: { putts: 3 } }));
      // Without that practice round, Cole's one three-putt is the most.
      const coles = rounds.find((r) => r.player_id === 'cole')!;
      holes.find((h) => h.round_id === coles.id && h.hole_number === 5)!.putts = 3;
    });
    const q = of('sum-rank-three-putts');
    expect(q.readings!.map(values)).toEqual([['Cole Bennett', 1], ['Owen Carter', 2]]);
    expect(score(q, 'Cole Bennett has the most, 1.').allRight).toBe(true);
    expect(score(q, 'Owen Carter has the most, 2.').allRight).toBe(true);
    // One reading's player with the other's number is not an answer to either.
    expect(score(q, 'Cole Bennett has the most, 2.').allRight).toBe(false);
  });

  it('asks for everyone who is level', () => {
    const { of } = build();
    const q = of('sum-most-rounds-under-75');
    expect(values(q.facts)).toEqual(['Cole Bennett', 'Owen Carter', 'Mason Rivers', 3]);
    expect(score(q, 'Cole Bennett, with 3.').allRight).toBe(false);
    expect(score(q, 'Cole Bennett, Owen Carter and Mason Rivers are level on 3.').allRight).toBe(true);
  });
});

describe('stats the app does not keep', () => {
  it('works out the closing holes, a hole or a round, and which way they go', () => {
    const { of } = build(({ holes }) => {
      for (const h of holes) if (h.hole_number === 18) h.score = 5;
    });
    const q = of('workout-closing-holes');
    expect(values(q.facts).slice(0, 2)).toEqual([[0, 0], [0.33, 1]]);
    expect(score(q, 'We are level (0.0) over the first three and +1.0 over the last three, so the finish is harder.').allRight).toBe(true);
    expect(score(q, 'We are level (0.0) over the first three and +0.33 a hole over the last three, so the finish is easier.').allRight).toBe(false);
  });

  it('counts the hole after a bogey, and never from the last hole to the next round', () => {
    const { of } = build(({ holes }) => {
      const first = holes[0]!.round_id;
      for (const h of holes) if (h.round_id === first) h.score = { 1: 5, 2: 3, 9: 6, 18: 5 }[h.hole_number] ?? 4;
    });
    // Bogey on 1 then birdie on 2; double on 9 then par on 10; the bogey on 18 has no next hole.
    expect(values(of('workout-after-a-bogey').facts)).toEqual([50, [1, 2]]);
  });
});

it('asks for two cards by task, and never for anything already in the past', () => {
  const { questions } = build();
  const cards = questions.filter((q) => q.card);
  expect(cards.map((q) => q.card)).toEqual(['create_tournament', 'create_recurring_practice']);
  for (const q of cards) expect(q.ask).toContain('2027');
  expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
});

describe('places in a ranking', () => {
  it('players level to two decimals share a place, as the app ranks them', () => {
    const order = [['a', -1.92], ['b', -4.7702], ['c', -4.7698], ['d', -5]].map(([id, v]) => ({ e: { p: { id } }, v }));
    expect(['a', 'b', 'c', 'd'].map((id) => placeOf(order, id))).toEqual([1, 2, 2, 4]);
  });
});

describe('approach shots, counted apart from the app', () => {
  it('leave out a lay-up, an impossible finish, a chip and another round, and keep a miss', () => {
    const shot = (over: Record<string, unknown>) => ({ round_id: 'r', hole_id: 'h5', shot_type: 'approach', distance_to_hole_before: 230, distance_unit_before: 'yards', distance_to_hole_after: 30, distance_unit_after: 'yards', result: 'rough', lie_after: 'rough', ...over });
    const list = [shot({}), shot({ distance_to_hole_after: 90 }), shot({ hole_id: 'h4', distance_to_hole_after: 90 }), shot({ result: 'green', lie_after: 'green', distance_to_hole_after: 390, distance_unit_after: 'feet' }), shot({ shot_type: 'around_green' }), shot({ round_id: 'other' }), shot({ distance_to_hole_before: 174 })];
    expect(approachesFrom(list, [{ id: 'h4', par: 4 }, { id: 'h5', par: 5 }], ['r'], 175, Infinity).map((s: { feet: number }) => s.feet)).toEqual([90, 270]);
  });
});
