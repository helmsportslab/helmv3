/**
 * Zones + Race derivations (docs/clubhouse/qualifier-leaderboard, SPEC §3 to §8): zones, cut lines, the gap under a card,
 * round dots, the fold, the three widgets, the insights and the race plot, all pure functions of the board `buildBoard` makes.
 */
import { describe, expect, it } from 'vitest';
import type { LiveLane } from '../../../../live/model';
import { buildBoard, type ChQEntrant, type ChQRound, type ChQStatus } from '../../model';
import {
  RACE_AXIS,
  bestImprovement,
  biggestClimb,
  cutLine,
  foldRounds,
  foldStats,
  gapToLine,
  initialsOf,
  insightsOf,
  lowRound,
  namesOf,
  oneDecimal,
  perRound,
  raceOf,
  roundDots,
  widgetsOf,
  wonBy,
  zonesOf,
} from '../derive';

const entrant = (playerId: string, name: string): ChQEntrant => ({ playerId, name, classYear: null });
const NAMES: Array<[string, string]> = [
  ['theo', 'Theo Marchetti'],
  ['eli', 'Eli Brandt'],
  ['ava', 'Ava Lindqvist'],
  ['jonah', 'Jonah Reyes'],
  ['mia', 'Mia Okafor'],
  ['sam', 'Sam Duarte'],
];
const FIELD = NAMES.map(([id, name]) => entrant(id, name));

let seq = 0;
/** A completed 18-hole round: `toPar` over a par-72 course. */
const round = (playerId: string, number: number, toPar: number): ChQRound => ({
  id: `r${seq++}`,
  playerId,
  number,
  total: 72 + toPar,
  toPar,
  date: `2026-09-${String(20 + number).padStart(2, '0')}`,
  course: 'Oak Hollow',
  holesPlayed: 18,
});

/** Squad 5, one pick: four places on score, five travel. Three rounds scheduled. */
const board = (rounds: ChQRound[], status: ChQStatus = 'in_progress', selectionState: 'open' | 'selected' = 'open', field = FIELD) =>
  buildBoard({ entrants: field, rounds, squad: 5, picks: 1, status, selectionState, selections: null, numRounds: 3 });

// Two rounds each for five players; Sam has not posted. Ranked: theo −3, eli −1, ava +1, jonah +3, mia +6.
const TWO_ROUNDS = [
  round('theo', 1, -1), round('theo', 2, -2),
  round('eli', 1, 1), round('eli', 2, -2),
  round('ava', 1, 0), round('ava', 2, 1),
  round('jonah', 1, 2), round('jonah', 2, 1),
  round('mia', 1, 4), round('mia', 2, 2),
];

describe('small helpers', () => {
  it('writes figures to one decimal and leaves whole numbers whole', () => {
    expect(oneDecimal(0.5)).toBe('0.5');
    expect(oneDecimal(1.5)).toBe('1.5');
    expect(oneDecimal(15)).toBe('15');
    expect(oneDecimal(-0.25)).toBe('0.3');
  });

  it('pace is to par over the rounds that count', () => {
    expect(perRound({ toPar: -3, played: 2 })).toBe(-1.5);
    expect(perRound({ toPar: 5, played: 3, counting: 2 })).toBe(2.5);
    expect(perRound({ toPar: null, played: 0 })).toBeNull();
  });

  it('names read as first names joined', () => {
    expect(namesOf([{ name: 'Jonah Reyes' }])).toBe('Jonah');
    expect(namesOf([{ name: 'Jonah Reyes' }, { name: 'Mia Okafor' }])).toBe('Jonah and Mia');
    expect(namesOf([{ name: 'A B' }, { name: 'C D' }, { name: 'E F' }])).toBe('A, C and E');
    expect(initialsOf('Theo Marchetti')).toBe('TM');
  });
});

describe('zonesOf', () => {
  it('live: inside the line, the coach picks as the bubble, and yet to post', () => {
    const b = board(TWO_ROUNDS);
    const z = zonesOf(b, 'in_progress', 'open');
    expect(z.map((x) => x.id)).toEqual(['inside', 'bubble', 'yet']);
    expect(z[0]!.rows.map((r) => r.playerId)).toEqual(['theo', 'eli', 'ava', 'jonah']);
    expect(z[0]!.caption).toBe('Top 4 on score');
    expect(z[1]!.rows.map((r) => r.playerId)).toEqual(['mia']);
    expect(z[1]!.caption).toBe('Travel cut, top 5');
    expect(z[2]!.rows.map((r) => r.playerId)).toEqual(['sam']);
    expect(z[2]!.caption).toBe('1 player');
  });

  it('closed: a pick the coach saved is counted and marked, and is not on the team yet', () => {
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 5, picks: 1, status: 'completed', selectionState: 'closed', selections: null, saved: [{ playerId: 'theo', type: 'top_score' }, { playerId: 'sam', type: 'coach_pick' }], numRounds: 2 });
    // A place on score needs no mark; the pick with no round in does.
    expect([...b.rows, ...b.unscored].filter((r) => r.saved).map((r) => r.playerId)).toEqual(['sam']);
    expect(zonesOf(b, 'completed', 'closed').find((z) => z.id === 'waiting')!.caption).toBe('1 of 1 pick made, not confirmed');
  });

  it('reopened: the places on score left from the last confirm are not picks, wherever those players stand now', () => {
    const was = ['theo', 'eli', 'ava', 'mia'].map((playerId) => ({ playerId, type: 'top_score' as const }));
    const reopened = (status: ChQStatus, rounds = TWO_ROUNDS) =>
      buildBoard({ entrants: FIELD, rounds, squad: 5, picks: 1, status, selectionState: 'closed', selections: null, saved: [...was, { playerId: 'sam', type: 'coach_pick' }], numRounds: 2 });
    const marked = (b: ReturnType<typeof reopened>) => [...b.rows, ...b.unscored].filter((r) => r.saved).map((r) => r.playerId);
    expect(marked(reopened('in_progress'))).toEqual(['sam']);
    // Mia was in on score when the squad was confirmed and is below the line now.
    const b = reopened('completed');
    expect(marked(b)).toEqual(['sam']);
    expect(zonesOf(b, 'completed', 'closed').find((z) => z.id === 'waiting')!.caption).toBe('1 of 1 pick made, not confirmed');
    // Level at the cut, a place is the coach's to give, so the one given is marked.
    const tie = reopened('completed', [...TWO_ROUNDS.filter((r) => r.playerId !== 'mia'), round('mia', 1, 1), round('mia', 2, 2)]);
    expect(tie.rows.filter((r) => r.state === 'tie').map((r) => r.playerId).sort()).toEqual(['jonah', 'mia']);
    expect(marked(tie).sort()).toEqual(['mia', 'sam']);
  });

  it('confirmed: a player placed with no round in is on the team, not among those who missed it', () => {
    const selections = [{ playerId: 'theo', type: 'top_score' as const, reasoning: null }, { playerId: 'sam', type: 'coach_pick' as const, reasoning: null }];
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 2, picks: 1, status: 'completed', selectionState: 'selected', selections, numRounds: 2 });
    expect(b.unscored.map((r) => [r.playerId, r.state])).toEqual([['sam', 'pick']]);
    const made = zonesOf(b, 'completed', 'selected').find((z) => z.rows.some((r) => r.playerId === 'theo'))!;
    expect(made.rows.map((r) => r.playerId)).toEqual(['theo', 'sam']);
  });

  it('a sixth scored player is outside the travel cut', () => {
    const z = zonesOf(board([...TWO_ROUNDS, round('sam', 1, 9)]), 'in_progress', 'open');
    expect(z.map((x) => x.id)).toEqual(['inside', 'bubble', 'outside']);
    expect(z[2]!.rows.map((r) => r.playerId)).toEqual(['sam']);
    expect(z[2]!.caption).toBe('1 player');
  });

  it('a zone with nobody in it is left out, and a squad with no picks has no bubble', () => {
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 4, picks: 0, status: 'in_progress', selectionState: 'open', selections: null, numRounds: 3 });
    expect(zonesOf(b, 'in_progress', 'open').map((x) => x.id)).toEqual(['inside', 'outside', 'yet']);
    expect(zonesOf(board([]), 'in_progress', 'open').map((x) => x.id)).toEqual(['yet']);
  });

  /** The same field once the coach confirmed: four on score, no pick. */
  const confirm = (ids: string[], type: 'top_score' | 'coach_pick' = 'top_score') => ids.map((playerId) => ({ playerId, type, reasoning: null }));

  it('completed and confirmed: made the team and missed, the unposted among the missed', () => {
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 5, picks: 1, status: 'completed', selectionState: 'selected', selections: confirm(['theo', 'eli', 'ava', 'jonah']), numRounds: 3 });
    const z = zonesOf(b, 'completed', 'selected');
    expect(z.map((x) => x.id)).toEqual(['made', 'missed']);
    expect(z[0]!.rows.map((r) => r.playerId)).toEqual(['theo', 'eli', 'ava', 'jonah']);
    expect(z[0]!.caption).toBe('4 of 5');
    expect(z[1]!.rows.map((r) => r.playerId)).toEqual(['mia', 'sam']);
    expect(z[1]!.caption).toBe('2 players');
  });

  it('completed, squad not confirmed: on score and waiting on the picks, never made or missed', () => {
    const z = zonesOf(board(TWO_ROUNDS, 'completed'), 'completed', 'open');
    expect(z.map((x) => [x.id, x.label, x.caption])).toEqual([
      ['score', 'On score', '4 of 4 places'],
      ['waiting', 'Waiting on your picks', '1 pick to make'],
    ]);
    expect(z[0]!.rows.map((r) => r.playerId)).toEqual(['theo', 'eli', 'ava', 'jonah']);
    expect(z[1]!.rows.map((r) => r.playerId)).toEqual(['mia', 'sam']);
  });

  it('completed, not confirmed, every place a pick: the whole field waits, the leader with it', () => {
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 4, picks: 4, status: 'completed', selectionState: 'closed', selections: null, numRounds: 3 });
    const z = zonesOf(b, 'completed', 'closed');
    expect(z.map((x) => [x.id, x.caption])).toEqual([['waiting', '4 picks to make']]);
    expect(z[0]!.rows[0]!.playerId).toBe('theo');
  });

  it('completed, not confirmed, no picks: the rest are below the line, since there is no pick to wait on', () => {
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 4, picks: 0, status: 'completed', selectionState: 'closed', selections: null, numRounds: 3 });
    expect(zonesOf(b, 'completed', 'closed').map((x) => [x.label, x.caption])).toEqual([
      ['On score', '4 of 4 places'],
      ['Below the line', '2 players'],
    ]);
  });
});

// Three on score, one pick: jonah and mia level (+1) for the third place on score, sam behind them.
const LEVEL = [round('theo', 1, -2), round('eli', 1, 0), round('jonah', 1, 1), round('mia', 1, 1), round('sam', 1, 4)];
const levelBoard = (status: ChQStatus, picks = 1) => buildBoard({ entrants: FIELD.filter((e) => e.playerId !== 'ava'), rounds: LEVEL, squad: 3 + picks, picks, status, selectionState: status === 'completed' ? 'closed' : 'open', selections: null, numRounds: 1 });

describe('level at the cut', () => {
  it('live: the two share one zone, neither inside nor on the bubble', () => {
    const z = zonesOf(levelBoard('in_progress'), 'in_progress', 'open');
    expect(z.map((x) => [x.id, x.label, x.caption, x.rows.map((r) => r.playerId)])).toEqual([
      ['inside', 'Inside the line', '2 of 3 on score', ['theo', 'eli']],
      ['tie', 'Tied at the line', '2 players for 1 spot', ['jonah', 'mia']],
      ['outside', 'Outside', '1 player', ['sam']],
    ]);
  });

  it('closed and not confirmed: the tie waits on the coach apart from the picks', () => {
    const z = zonesOf(levelBoard('completed'), 'completed', 'closed');
    expect(z.map((x) => [x.id, x.rows.map((r) => r.playerId)])).toEqual([
      ['score', ['theo', 'eli']],
      ['tie', ['jonah', 'mia']],
      ['waiting', ['sam']],
    ]);
  });

  it('a level card says Tied, never a gap of 0', () => {
    for (const status of ['in_progress', 'completed'] as const) {
      const b = levelBoard(status);
      expect(b.rows.filter((r) => r.state === 'tie').map((r) => gapToLine(r, b, status))).toEqual(['Tied', 'Tied']);
    }
  });

  it('the pace plot draws the two alike', () => {
    const b = levelBoard('in_progress');
    const zone = (id: string) => raceOf(b, new Set()).dots.find((x) => x.playerId === id)!.zone;
    expect(zone('jonah')).toBe(zone('mia'));
  });
});

describe('totals over different numbers of rounds', () => {
  // The audit's case: three places, theo +62 over three, eli +90 over three, ava level par over one.
  const three = (id: string, each: [number, number, number]) => each.map((n, i) => round(id, i + 1, n));
  const uneven = buildBoard({ entrants: FIELD.slice(0, 3), rounds: [...three('theo', [20, 21, 21]), ...three('eli', [30, 30, 30]), round('ava', 1, 0)], squad: 3, picks: 0, status: 'completed', selectionState: 'closed', selections: null, numRounds: 3 });

  it('gives no shot gap to a player measured against fewer rounds', () => {
    expect(uneven.rows.map((r) => [r.playerId, r.played])).toEqual([['theo', 3], ['eli', 3], ['ava', 1]]);
    expect(uneven.rows.map((r) => gapToLine(r, uneven, 'completed'))).toEqual([null, null, null]);
  });

  it('names the last place without a margin over a shorter card', () => {
    const b = buildBoard({ entrants: FIELD.slice(0, 3), rounds: [...three('theo', [20, 21, 21]), ...three('eli', [30, 30, 30]), round('ava', 1, 99)], squad: 2, picks: 0, status: 'completed', selectionState: 'closed', selections: null, numRounds: 3 });
    expect(cutLine(b, 'completed', 'closed')).toEqual([{ text: 'Eli', bold: true }, { text: ' holds the last spot' }]);
  });

  it('claims no winning margin, and does not call it a tie', () => {
    const b = buildBoard({ entrants: FIELD.slice(0, 2), rounds: [...three('theo', [0, 0, 0]), round('eli', 1, 5)], squad: 1, picks: 0, status: 'completed', selectionState: 'closed', selections: null, numRounds: 3 });
    expect(wonBy(b)).toBeNull();
    expect(widgetsOf(b, 'completed', [], 'q1', 0, 3)!.first).toEqual({ label: 'Won by', value: '—', sub: 'Unequal rounds' });
  });

  it('still measures two players whose best rounds count the same number', () => {
    const b = buildBoard({ entrants: FIELD.slice(0, 2), rounds: [...three('theo', [0, 0, 9]), round('eli', 1, 1), round('eli', 2, 2)], squad: 1, picks: 0, status: 'completed', selectionState: 'closed', selections: null, numRounds: 3, countBest: 2 });
    expect(wonBy(b)).toEqual({ name: 'Theo Marchetti', shots: 3 });
  });
});

describe('cutLine and gapToLine', () => {
  const confirmedBoard = () =>
    buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 5, picks: 1, status: 'completed', selectionState: 'selected', numRounds: 3, selections: ['theo', 'eli', 'ava', 'jonah'].map((playerId) => ({ playerId, type: 'score' })) as never });

  it('live: names who holds the last spot on score and by how much a round', () => {
    const b = board(TWO_ROUNDS);
    // The last place on score is jonah (+3 over two rounds, 1.5 a round); mia is next at +6 over two (3.0 a round): 1.5 apart.
    expect(cutLine(b, 'in_progress', 'open')).toEqual([{ text: 'Score line · ' }, { text: 'Jonah', bold: true }, { text: ' holds the last spot by 1.5 a round' }]);
  });

  it('closed and not confirmed: the last place is held, not made', () => {
    const b = board(TWO_ROUNDS, 'completed');
    expect(cutLine(b, 'completed', 'closed')).toEqual([{ text: 'Jonah', bold: true }, { text: ' holds the last spot by 3 shots' }]);
  });

  it('closed and not confirmed: two level players hold the last place together', () => {
    const rounds = [round('theo', 1, 0), round('eli', 1, 0), round('ava', 1, 1), round('jonah', 1, 1), round('mia', 1, 4)];
    const b = buildBoard({ entrants: FIELD.slice(0, 5), rounds, squad: 4, picks: 0, status: 'completed', selectionState: 'closed', selections: null, numRounds: 1 });
    expect(cutLine(b, 'completed', 'closed')).toEqual([{ text: 'Ava and Jonah', bold: true }, { text: ' hold the last spot by 3 shots' }]);
  });

  it('confirmed: no line, since the names say who is in, whatever the status', () => {
    const b = confirmedBoard();
    expect(cutLine(b, 'completed', 'selected')).toBeNull();
    expect(cutLine(b, 'in_progress', 'selected')).toBeNull();
    expect(zonesOf(b, 'in_progress', 'selected').map((z) => z.label)).toEqual(['Made the team', 'Not selected']);
  });

  it('confirmed but the squad did not load: one plain list, nobody told they made it or not', () => {
    const b = buildBoard({ entrants: FIELD, rounds: TWO_ROUNDS, squad: 4, picks: 0, status: 'completed', selectionState: 'selected', selections: null, numRounds: 3 });
    expect(zonesOf(b, 'completed', 'selected').map((z) => z.label)).toEqual(['Standings']);
  });

  it('level at the cut says Tied at the line; no row below the line has no line', () => {
    const tied = board([round('theo', 1, 0), round('eli', 1, 0), round('ava', 1, 0), round('jonah', 1, 1), round('mia', 1, 1), round('sam', 1, 1)]);
    expect(cutLine(tied, 'in_progress', 'open')).toEqual([{ text: 'Tied at the line' }]);
    const small = board([round('theo', 1, 0), round('eli', 1, 1)], 'in_progress', 'open', FIELD.slice(0, 2));
    expect(cutLine(small, 'in_progress', 'open')).toBeNull();
  });

  it('the gap under a card: inside and back, in a round while live and in shots when over', () => {
    const live = board(TWO_ROUNDS);
    expect(gapToLine(live.rows[3]!, live, 'in_progress')).toBe('1.5 inside');
    expect(gapToLine(live.rows[4]!, live, 'in_progress')).toBe('1.5 back');
    const done = board(TWO_ROUNDS, 'completed');
    expect(gapToLine(done.rows[4]!, done, 'completed')).toBe('3 shots back');
    expect(gapToLine(done.rows[0]!, done, 'completed')).toBe('6 shots inside');
    expect(gapToLine(done.rows[3]!, done, 'completed')).toBeNull();
  });
});

describe('round dots and the fold', () => {
  it('a dot a scheduled round: filled, the one on the course now live, the rest open', () => {
    const b = board([round('theo', 1, -1), round('theo', 2, -2)]);
    const row = b.rows[0]!;
    expect(roundDots(row, 3, 3)).toEqual(['filled', 'filled', 'live']);
    expect(roundDots(row, 3, null)).toEqual(['filled', 'filled', 'open']);
    expect(roundDots(row, 4, 2)).toEqual(['filled', 'filled', 'open', 'open']);
  });

  it('the fold has a row a scheduled round with the played ones carrying their round', () => {
    const b = board([round('theo', 1, -1)]);
    const rows = foldRounds(b.rows[0]!, 3, 2);
    expect(rows.map((r) => r.state)).toEqual(['played', 'live', 'open']);
    expect(rows[0]!.round?.total).toBe(71);
    expect(rows[1]!.round).toBeNull();
  });

  it('total, average and pace', () => {
    const b = board(TWO_ROUNDS);
    expect(foldStats(b.rows[0]!)).toEqual({ total: 141, average: 70.5, pace: -1.5 });
    expect(foldStats({ total: null, avg: null, toPar: null, played: 0 })).toEqual({ total: null, average: null, pace: null });
  });
});

describe('widgets', () => {
  const lane = (playerId: string, name: string, heardAt: string): LiveLane =>
    ({ roundId: `l-${playerId}`, playerId, name, initials: initialsOf(name), roundType: 'qualifier', qualifierId: 'q1', qualifierRound: 3, phase: 'on_course', heardAt, thru: 12, toPar: -1 }) as LiveLane;
  const NOW = Date.parse('2026-09-24T16:00:00Z');

  it('are hidden until two players have a completed round', () => {
    expect(widgetsOf(board([round('theo', 1, -1)]), 'in_progress', [], 'q1', NOW, 3)).toBeNull();
    expect(widgetsOf(board([]), 'in_progress', [], 'q1', NOW, 3)).toBeNull();
  });

  it('live: on course, low round, biggest climb', () => {
    const rounds = [...TWO_ROUNDS, round('theo', 3, 0), round('eli', 3, -4)];
    const b = board(rounds);
    const w = widgetsOf(b, 'in_progress', [lane('jonah', 'Jonah Reyes', '2026-09-24T15:58:00Z'), lane('mia', 'Mia Okafor', '2026-09-24T15:59:00Z')], 'q1', NOW, 3)!;
    expect(w.kind).toBe('live');
    expect(w.first).toEqual({ label: 'On course', value: '2', sub: 'Jonah, Mia' });
    expect(w.second).toEqual({ label: 'Low round', value: '68', sub: 'Eli · R3' });
    expect(w.third.label).toBe('Biggest climb');
  });

  it('a lane that has not reported in ten minutes is not on the course', () => {
    const b = board(TWO_ROUNDS);
    const w = widgetsOf(b, 'in_progress', [lane('jonah', 'Jonah Reyes', '2026-09-24T15:00:00Z')], 'q1', NOW, 3)!;
    expect(w.first).toEqual({ label: 'On course', value: '0', sub: 'Nobody out now' });
  });

  it('concluded: won by, low round, improved', () => {
    const b = board(TWO_ROUNDS, 'completed');
    const w = widgetsOf(b, 'completed', [], 'q1', NOW, 3)!;
    expect(w.kind).toBe('concluded');
    expect(w.first).toEqual({ label: 'Won by', value: '2', sub: 'shots · Theo' });
    expect(w.second).toEqual({ label: 'Low round', value: '70', sub: 'Theo · R2' });
    expect(w.third).toEqual({ label: 'Improved', value: '−3', sub: 'Eli · R1 to R2' });
  });

  it('the pieces: low round ties go to the lower strokes then the earlier round; a winner needs a margin', () => {
    const b = board([round('theo', 1, -2), round('theo', 2, 0), round('eli', 1, -2), round('eli', 2, 1)]);
    expect(lowRound(b, 3)).toEqual({ name: 'Theo Marchetti', strokes: 70, toPar: -2, round: 1 });
    expect(wonBy(b)).toEqual({ name: 'Theo Marchetti', shots: 1 });
    expect(wonBy(board([round('theo', 1, 0), round('eli', 1, 0)]))).toBeNull();
    expect(bestImprovement(board([round('theo', 1, 3)]), 3)).toBeNull();
  });

  it('a second card in a slot the board already filled is no low round and no drop', () => {
    const spare = { ...round('theo', 1, -9), date: '2026-10-01' };
    const b = board([round('theo', 1, 2), round('theo', 2, 3), spare, round('eli', 1, 1)]);
    expect(lowRound(b, 3)).toEqual({ name: 'Eli Brandt', strokes: 73, toPar: 1, round: 1 });
    expect(bestImprovement(b, 3)).toBeNull();
  });

  it('a 9-hole round is no low round and no drop', () => {
    const nine = { ...round('theo', 1, -9), holesPlayed: 9 };
    expect(lowRound(board([nine, round('eli', 1, 1)]), 3)).toEqual({ name: 'Eli Brandt', strokes: 73, toPar: 1, round: 1 });
  });

  it('the biggest climb is the most places gained, none when nobody moved up', () => {
    expect(biggestClimb(board(TWO_ROUNDS))).not.toBeNull();
    expect(biggestClimb(board([round('theo', 1, 0), round('eli', 1, 1)]))).toBeNull();
  });
});

describe('insightsOf', () => {
  const NOW = Date.parse('2026-09-24T16:00:00Z');

  it('the first round in is one sentence', () => {
    const b = board([round('theo', 1, 1)]);
    expect(insightsOf(b, 'in_progress', 3, [], 'q1', NOW)).toEqual([
      { kind: 'info', segments: [{ text: 'Theo Marchetti', bold: true }, { text: ' posted the first round, a 73.' }] },
    ]);
  });

  it('a concluded board leads with the winner and the margin', () => {
    const b = board(TWO_ROUNDS, 'completed');
    const first = insightsOf(b, 'completed', 3, [], 'q1', NOW)[0]!;
    expect(first.kind).toBe('done');
    expect(first.segments.map((s) => s.text).join('')).toBe('Theo Marchetti won by 2 shots.');
  });

  it('climbs and drops name the player and the places', () => {
    const b = board([...TWO_ROUNDS, round('theo', 3, 5), round('eli', 3, -3)]);
    const kinds = insightsOf(b, 'in_progress', 3, [], 'q1', NOW).map((i) => i.kind);
    expect(kinds).toContain('climb');
    expect(kinds).toContain('drop');
  });

  it('says nothing when there is nothing to say', () => {
    expect(insightsOf(board([]), 'in_progress', 3, [], 'q1', NOW)).toEqual([]);
  });
});

describe('raceOf', () => {
  it('puts each scored player on the axis in average to par a round, with the lines', () => {
    const b = board(TWO_ROUNDS);
    const race = raceOf(b, new Set(['jonah']));
    expect(race.axis).toEqual(RACE_AXIS);
    expect(race.dots.map((d) => [d.playerId, d.x, d.zone, d.live])).toEqual([
      ['theo', -1.5, 'inside', false],
      ['eli', -0.5, 'inside', false],
      ['ava', 0.5, 'inside', false],
      ['jonah', 1.5, 'inside', true],
      ['mia', 3, 'bubble', false],
    ]);
    expect(race.scoreLine).toBe(1.5);
    expect(race.travelCut).toBe(3);
  });

  it('keeps a dot on the axis and has no travel cut when every place is on score', () => {
    const b = buildBoard({ entrants: FIELD, rounds: [round('theo', 1, -9), round('eli', 1, 15)], squad: 2, picks: 0, status: 'in_progress', selectionState: 'open', selections: null, numRounds: 3 });
    const race = raceOf(b, new Set());
    expect(race.dots.map((d) => d.x)).toEqual([-2, 8]);
    expect(race.travelCut).toBeNull();
  });
});
