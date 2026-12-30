/**
 * The one qualifier order (owner, 2026-10-28: "the server decides qualifier tie order once, and both Clubhouse and
 * Fairway use it"). `rankStandings` places every scored player with rank, position and tie, by the board's rule:
 * a card a round short below every full card, then to par, strokes, more rounds, name.
 */
import { describe, expect, it } from 'vitest';
import { countedRoundIndexes, rankStandings, usualRoundHoles, type StandingKey } from '../ranking';

const k = (name: string, played: number, total: number, toPar: number): StandingKey => ({ name, played, total, toPar });
const place = (keys: StandingKey[]) =>
  rankStandings(keys, (x) => x).map((p) => [p.item.name, p.rank, p.position, p.tied, p.short]);

describe('rankStandings: ties', () => {
  it('equal to par and strokes share a position; the next one skips (1, T2, T2, 4)', () => {
    expect(place([k('d', 2, 150, 6), k('b', 2, 146, 2), k('c', 2, 146, 2), k('a', 2, 140, -4)])).toEqual([
      ['a', 1, 1, false, false],
      ['b', 2, 2, true, false],
      ['c', 3, 2, true, false],
      ['d', 4, 4, false, false],
    ]);
  });

  it('inside a tie the display order is the board rule’s last key (name), whatever the input order', () => {
    const keys = [k('Zoe', 2, 146, 2), k('Amy', 2, 146, 2), k('Max', 2, 146, 2)];
    for (const input of [keys, [...keys].reverse(), [keys[1]!, keys[2]!, keys[0]!]]) {
      expect(place(input).map((p) => p[0])).toEqual(['Amy', 'Max', 'Zoe']);
      expect(place(input).map((p) => p[2])).toEqual([1, 1, 1]);
    }
  });

  it('level on to par but not strokes is no tie: fewer strokes first', () => {
    expect(place([k('b', 2, 144, 0), k('a', 2, 142, 0)])).toEqual([
      ['a', 1, 1, false, false],
      ['b', 2, 2, false, false],
    ]);
  });

  it('equal totals but different to par are no tie: to par decides first', () => {
    expect(place([k('a', 1, 72, 1), k('b', 1, 72, 0)]).map((p) => p[0])).toEqual(['b', 'a']);
  });
});

describe('rankStandings: a card a round short (owner decision 10)', () => {
  it('ranks below every full card, whatever its to par', () => {
    expect(place([k('short', 1, 68, -4), k('full1', 2, 150, 6), k('full2', 2, 144, 0)])).toEqual([
      ['full2', 1, 1, false, false],
      ['full1', 2, 2, false, false],
      ['short', 3, 3, false, true],
    ]);
  });

  it('a full and a short card level on to par and strokes are in different groups: no shared position', () => {
    expect(place([k('short', 1, 148, 4), k('full', 2, 148, 4)])).toEqual([
      ['full', 1, 1, false, false],
      ['short', 2, 2, false, true],
    ]);
  });

  it('short cards rank among themselves by the same rule, ties included', () => {
    const rows = place([k('full', 3, 216, 0), k('s2a', 2, 146, 2), k('s1', 1, 70, -2), k('s2b', 2, 146, 2)]);
    expect(rows.map((r) => [r[0], r[2], r[3]])).toEqual([
      ['full', 1, false],
      ['s1', 2, false],
      ['s2a', 3, true],
      ['s2b', 3, true],
    ]);
  });

  it('does not mutate its input and handles an empty field', () => {
    const input = [k('b', 1, 74, 2), k('a', 1, 70, -2)];
    rankStandings(input, (x) => x);
    expect(input.map((x) => x.name)).toEqual(['b', 'a']);
    expect(rankStandings([], (x: StandingKey) => x)).toEqual([]);
  });
});

describe('rankStandings: nine-hole cards (QUAL-C8)', () => {
  const nine = (name: string, total: number, toPar: number, played = 1, holes = 9): StandingKey => ({ ...k(name, played, total, toPar), holes });
  const order = (keys: StandingKey[], final: boolean) => rankStandings(keys, (x) => x, 'coach', final).map((p) => p.item.name);

  it('while play is on, pace is per 18 holes: +4 over nine ranks behind +9 over 36', () => {
    expect(order([nine('a', 40, 4), k('b', 2, 153, 9)], false)).toEqual(['b', 'a']);
  });

  it('two cards at the same pace per 18 are level, whatever their length', () => {
    expect(rankStandings([nine('a', 37, 1), k('b', 1, 74, 2)], (x) => x, 'coach', false).map((p) => p.position)).toEqual([1, 1]);
  });

  it('once final, a nine-hole card goes below the full ones', () => {
    expect(order([nine('a', 35, -1), k('b', 1, 74, 2), k('c', 1, 75, 3)], true)).toEqual(['b', 'c', 'a']);
  });

  it('a nine-hole round for everyone but one player pushes nobody down', () => {
    expect(order([nine('a', 36, 0), nine('b', 37, 1), k('c', 1, 84, 12)], true)).toEqual(['a', 'b', 'c']);
  });

  it('once final, a player who skipped a round stays below one who played nine holes in it', () => {
    const keys = [k('a', 1, 75, 3), nine('b', 113, 5, 2, 27), k('c', 2, 156, 12), k('d', 2, 158, 14)];
    expect(order(keys, true)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('a skipped round and a nine-hole one, level on to par and strokes, share no position', () => {
    const placed = rankStandings([k('a', 1, 113, 5), nine('b', 113, 5, 2, 27), k('c', 2, 156, 12), k('d', 2, 158, 14)], (x) => x, 'coach', true);
    expect(placed.map((p) => [p.item.name, p.position, p.tied])).toEqual([['c', 1, false], ['d', 2, false], ['b', 3, false], ['a', 4, false]]);
  });
});

describe('countedRoundIndexes: best N with a nine-hole round in (QUAL-C8)', () => {
  const full = (toPar: number) => ({ toPar, total: 72 + toPar, holes: 18 });
  const nine = (toPar: number) => ({ toPar, total: 36 + toPar, holes: 9 });

  it('counts the best full rounds when there are enough, however low the nine-hole one is', () => {
    expect(countedRoundIndexes([full(4), full(5), nine(3)], 2)).toEqual([0, 1]);
    expect(countedRoundIndexes([nine(-2), full(9), full(5), full(4)], 2)).toEqual([2, 3]);
  });

  it('uses a nine-hole round only to make up the number, the best one first', () => {
    expect(countedRoundIndexes([nine(3), full(12), nine(1)], 2)).toEqual([1, 2]);
  });

  it('compares short rounds of different lengths per 18 holes', () => {
    // +3 over nine is +6 a round; +4 over 14 is just over +5.
    expect(countedRoundIndexes([nine(3), { toPar: 4, total: 60, holes: 14 }, full(8)], 2)).toEqual([1, 2]);
  });

  it('in a nine-hole qualifier the nines count first, and an 18-hole round only makes up the number', () => {
    expect(countedRoundIndexes([nine(0), full(8), nine(0)], 2, 9)).toEqual([0, 2]);
    expect(countedRoundIndexes([nine(1), full(8)], 2, 9)).toEqual([0, 1]);
    expect(countedRoundIndexes([full(8), nine(4), full(2)], 2, 9)).toEqual([1, 2]);
  });

  it('the usual length is the one most rounds have, the longer on an even split, 18 with none', () => {
    expect(usualRoundHoles([9, 9, 18])).toBe(9);
    expect(usualRoundHoles([9, 18])).toBe(18);
    expect(usualRoundHoles([])).toBe(18);
  });

  it('an extra nine-hole round never costs a player their place', () => {
    const card = (name: string, rounds: Array<ReturnType<typeof full>>): StandingKey => {
      const kept = countedRoundIndexes(rounds, 2).map((i) => rounds[i]!);
      const sum = (f: 'toPar' | 'total' | 'holes') => kept.reduce((s, r) => s + r[f], 0);
      return { name, played: kept.length, toPar: sum('toPar'), total: sum('total'), holes: sum('holes') };
    };
    const field = [card('a', [full(4), full(5), nine(3)]), card('b', [full(10), full(10), full(10)]), card('c', [full(12), full(12), full(12)])];
    for (const final of [true, false]) expect(rankStandings(field, (x) => x, 'coach', final).map((p) => p.item.name)).toEqual(['a', 'b', 'c']);
    expect(field[0]).toMatchObject({ toPar: 9, holes: 36 });
  });
});
