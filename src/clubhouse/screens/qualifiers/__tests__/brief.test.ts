/** What the list says beyond its top rows, and how each round played (brief.ts): figures off the board, and what a player may be told. */
import { describe, expect, it } from 'vitest';
import { againstField, briefOf, formShort, hardestText, owingText, resultText, roundSpreads, squadPlaces, type ChQBrief } from '../brief';
import { buildBoard, type ChQRound, type ChQSelectionState, type ChQStatus } from '../model';

const FIELD = [
  ['theo', 'Theo Marchetti'],
  ['eli', 'Eli Brandt'],
  ['ava', 'Ava Lindqvist'],
  ['sam', 'Sam Duarte'],
].map(([playerId, name]) => ({ playerId: playerId!, name: name!, classYear: null }));
const round = (playerId: string, number: number, toPar: number, holesPlayed = 18): ChQRound => ({ id: `${playerId}-${number}`, playerId, number, total: 72 + toPar, toPar, date: '2026-09-21', course: 'Oak Hollow', holesPlayed });
const ROUNDS = [round('theo', 1, 2), round('theo', 2, -2), round('eli', 1, 1), round('eli', 2, 0), round('ava', 1, 6), round('ava', 2, 3)];
const board = (rounds = ROUNDS, status: ChQStatus = 'in_progress', selectionState: ChQSelectionState = 'open') =>
  buildBoard({ entrants: FIELD, rounds, squad: 3, picks: 1, status, selectionState, selections: null, numRounds: 3 });
const coach = { status: 'in_progress' as ChQStatus, selectionState: 'open' as ChQSelectionState, numRounds: 3, coach: true };

describe('briefOf, for a coach', () => {
  const b = briefOf(board(), coach);
  it('names who holds the last spot on score, and by how much a round', () => {
    expect(b.line?.map((s) => s.text).join('')).toBe('Score line · Eli holds the last spot by 4 a round');
  });
  it('gives the same margin as a figure, a round while play is on and in shots once closed', () => {
    expect(b.edge).toEqual({ holder: 'Eli Brandt', chaser: 'Ava Lindqvist', gap: '4', unit: 'shots a round' });
    expect(briefOf(board(ROUNDS, 'completed'), { ...coach, status: 'completed' }).edge).toMatchObject({ gap: '8', unit: 'shots' });
    expect(briefOf(board(ROUNDS, 'completed', 'selected'), { ...coach, status: 'completed', selectionState: 'selected' }).edge).toBeNull();
  });
  it('says who has a place on score, and leaves players level at the last one out of it', () => {
    expect(b.holding.map((p) => p.name)).toEqual(['Theo Marchetti', 'Eli Brandt']);
    expect(b.level).toBeNull();
    const tie = briefOf(board([round('theo', 1, 0), round('eli', 1, 2), round('ava', 1, 2)]), coach);
    expect(tie.holding.map((p) => p.name)).toEqual(['Theo Marchetti']);
    expect(tie.level).toEqual({ names: 'Ava and Eli', spots: 1 });
    expect(tie.edge).toBeNull();
  });
  it('lists who still owes rounds, most first', () => {
    expect(b.owing.map((o) => [o.name, o.rounds])).toEqual([['Sam Duarte', 3], ['Theo Marchetti', 1], ['Eli Brandt', 1], ['Ava Lindqvist', 1]]);
    expect(owingText(b.owing)).toBe('Sam 3, Theo 1, Eli 1 and 1 more');
  });
  it('gives the low round with its card', () => {
    expect(b.low).toEqual({ strokes: 70, toPar: -2, round: 2, name: 'Theo Marchetti', roundId: 'theo-2' });
  });
  it('leaves a nine-hole card out of the low round', () => {
    expect(briefOf(board([...ROUNDS, round('sam', 1, -4, 9)]), coach).low?.roundId).toBe('theo-2');
  });
  it('says the result only once it is closed', () => {
    expect(b.result).toBeNull();
    const done = briefOf(board(ROUNDS, 'completed'), { ...coach, status: 'completed' });
    expect(done.result).toMatchObject({ winners: 'Theo Marchetti', toPar: 0, margin: 1 });
    expect(resultText(done.result!)).toBe('Won by 1 shot');
    expect(done.owing).toEqual([]);
  });
  it('gives the squad only from the confirmed places', () => {
    expect(b.squad).toBeNull();
    expect(briefOf(board(), { ...coach, selectionState: 'selected', squadIds: ['sam', 'theo'] }).squad?.map((p) => p.name)).toEqual(['Theo Marchetti', 'Sam Duarte']);
  });
  it('has nothing to draw before the first round', () => {
    expect(briefOf(board([]), coach)).toMatchObject({ race: null, line: null, low: null, climb: null, ranked: 0 });
  });
});

describe('briefOf, for a player', () => {
  const as = (viewerId: string) => briefOf(board(), { ...coach, coach: false, viewerId });
  it('never says whose card a teammate’s low round is', () => {
    expect(as('ava').low).toEqual({ strokes: 70, toPar: -2, round: 2 });
  });
  it('opens the low round when it is theirs', () => {
    expect(as('theo').low).toMatchObject({ isYou: true, roundId: 'theo-2' });
  });
  it('does not name who owes rounds', () => {
    expect(as('ava').owing).toEqual([]);
  });
  it('says where they are against the line', () => {
    expect(as('ava').mine).toMatch(/^Outside by 8 strokes\. Eli holds the last place above it/);
  });
});

describe('roundSpreads', () => {
  it('gives each round’s low, average and high, with the followed player marked', () => {
    const s = roundSpreads(board(), 3, { coach: true, playerId: 'eli' });
    expect(s).toEqual([
      { number: 1, cards: 3, course: 'Oak Hollow', low: 1, high: 6, avg: 3, lowName: 'Eli Brandt', lowId: 'eli-1', mark: { toPar: 1, id: 'eli-1' } },
      { number: 2, cards: 3, course: 'Oak Hollow', low: -2, high: 3, avg: 1 / 3, lowName: 'Theo Marchetti', lowId: 'theo-2', mark: { toPar: 0, id: 'eli-2' } },
    ]);
    expect(hardestText(s)).toBe('Round 1 played hardest, 2.7 a player over round 2.');
  });
  it('carries no name or card of the low round to a player', () => {
    const [first] = roundSpreads(board(), 3, { coach: false, playerId: 'ava' });
    expect(first).not.toHaveProperty('lowName');
    expect(first).not.toHaveProperty('lowId');
  });
  it('draws no spread for one card, and ignores nine-hole cards', () => {
    expect(roundSpreads(board([round('theo', 1, 2), round('eli', 1, 0, 9)]), 3, { coach: true, playerId: null })).toEqual([]);
  });
});

describe('squadPlaces', () => {
  const made = (...names: string[]) => ({ brief: { squad: names.map((n) => ({ playerId: n, name: n })) } as ChQBrief });
  it('counts squads made over the confirmed qualifiers', () => {
    expect(squadPlaces([made('Theo', 'Eli'), made('Theo'), { brief: null }])).toEqual({ of: 2, players: [{ playerId: 'Theo', name: 'Theo', made: 2 }, { playerId: 'Eli', name: 'Eli', made: 1 }] });
  });
});

it('says recent form in one short line, and nothing with no rounds', () => {
  expect(formShort({ last: [74, 71, 78], avg: 74.6 })).toBe('Last 3: 74, 71, 78 · season average 74.6');
  expect(formShort({ last: [], avg: null })).toBeNull();
});

describe('againstField', () => {
  const of = (playerId: string, rounds = ROUNDS) => againstField(roundSpreads(board(rounds), 3, { coach: false, playerId }));
  it('averages the gap to the field over the rounds the player has in', () => {
    // Round 1: +2, +1, +6 (3.0). Round 2: −2, E, +3 (0.33).
    expect(of('theo')).toEqual({ gap: -1.7, rounds: 2 });
    expect(of('ava')).toEqual({ gap: 2.8, rounds: 2 });
  });
  it('has nothing to say with no card of theirs', () => {
    expect(of('sam')).toBeNull();
  });
});

describe('what the board does not count, and who has left', () => {
  const entered = (playerId: string, number: number, toPar: number): ChQRound => ({ ...round(playerId, number, toPar), id: `entered:q1:${playerId}:${number}`, holesPlayed: null, corrected: { from: null } });
  it('a round the coach entered keeps its figure and has no card to open', () => {
    const b = board([...ROUNDS, entered('sam', 1, -6)]);
    const low = briefOf(b, coach).low!;
    expect(low).toMatchObject({ toPar: -6, name: 'Sam Duarte' });
    expect(low.roundId).toBeUndefined();
    const first = roundSpreads(b, 3, { coach: true, playerId: 'sam' })[0]!;
    expect(first).toMatchObject({ low: -6, lowName: 'Sam Duarte', mark: { toPar: -6 } });
    expect(first.lowId).toBeUndefined();
    expect(first.mark!.id).toBeUndefined();
  });
  it('a second card in the same round is neither the low round nor in the spread', () => {
    const b = board([...ROUNDS, { ...round('ava', 1, -9), id: 'ava-again' }]);
    expect(briefOf(b, coach).low?.roundId).toBe('theo-2');
    expect(roundSpreads(b, 3, { coach: true, playerId: null })[0]).toMatchObject({ cards: 3, low: 1 });
  });
  it('a round with no stored number is drawn in the place it counts in', () => {
    const b = board([round('theo', 1, 2), round('eli', 1, 1), round('eli', 2, 0), { ...round('theo', 1, -3), id: 'theo-loose', numbered: false }]);
    expect(briefOf(b, coach).low).toMatchObject({ roundId: 'theo-loose', round: 2 });
    expect(roundSpreads(b, 3, { coach: true, playerId: null }).map((s) => [s.number, s.cards, s.low])).toEqual([[1, 2, 1], [2, 2, -3]]);
  });
  it('a confirmed squad keeps a player who has since left the team', () => {
    const b = buildBoard({ entrants: FIELD.map((e) => (e.playerId === 'eli' ? { ...e, out: 'left' as const } : e)), rounds: ROUNDS, squad: 3, picks: 1, status: 'completed', selectionState: 'selected', selections: null, numRounds: 3 });
    expect(briefOf(b, { ...coach, status: 'completed', selectionState: 'selected', squadIds: ['theo', 'eli'] }).squad?.map((p) => p.name)).toEqual(['Theo Marchetti', 'Eli Brandt']);
  });
  it('says nobody is holding a place once the squad is confirmed', () => {
    expect(briefOf(board(ROUNDS, 'in_progress', 'selected'), { ...coach, selectionState: 'selected' })).toMatchObject({ holding: [], level: null });
  });
});

it('recent form leaves out rounds the row already shows', () => {
  expect(formShort({ last: [73, 71, 70], avg: 71.8 }, [70, 71, 73])).toBe('season average 71.8');
  expect(formShort({ last: [74, 71, 70], avg: 71.8 }, [70, 71, 73])).toContain('Last 3: 74, 71, 70');
});
