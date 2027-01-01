import { describe, expect, it } from 'vitest';
import { ledgerDetail, type DetailHoles, type DetailRound } from '../stats-ledger-detail';

const players = [
  { id: 'a', name: 'Ana Ruiz' },
  { id: 'b', name: 'Bo Lind' },
];
const round = (id: string, o: Partial<DetailRound> = {}): DetailRound => ({ id, player_id: 'a', course_id: null, course_name: 'Pine CC', holes_played: 18, round_type: 'tournament', score_to_par: 4, ...o });
const holes = (o: Partial<DetailHoles> = {}): DetailHoles => ({ eagles: 0, birdies: 2, pars: 10, bogeys: 5, double_bogeys: 1, triple_plus: 0, three_putts: 1, total_putts: 31, penalty_strokes: 0, ...o });
const run = (rounds: DetailRound[], rows: Record<string, DetailHoles>) => ledgerDetail({ rounds, holesOf: (id) => rows[id], players });

describe('ledgerDetail', () => {
  it('claims nothing without rounds', () => {
    expect(run([], {})).toEqual({});
  });

  it('sets each kind of round against par per 18, a nine-hole round as half, and leaves out a round with no to-par', () => {
    const d = run([round('1', { score_to_par: 6 }), round('2', { score_to_par: 1, holes_played: 9 }), round('3', { round_type: 'qualifying', score_to_par: 2 }), round('4', { score_to_par: null })], {});
    expect(d.kinds).toEqual([
      { kind: 'tournament', toPar: 7 / 1.5, rounds: 1.5 },
      { kind: 'qualifier', toPar: 2, rounds: 1 },
    ]);
  });

  it('one course under two spellings is one course; the three played most, and a course needs two rounds', () => {
    const d = run([round('1'), round('2', { course_name: 'pine cc', score_to_par: 8 }), round('3', { course_name: 'Oak GC' })], {});
    expect(d.courses).toEqual([{ name: 'Pine CC', toPar: 6, rounds: 2 }]);
  });

  it('groups a course as its filter does, by the name it goes by, so a row and the page it opens hold the same rounds', () => {
    const lib = { course_id: 'lib', course_library_name: 'UNC Finley GC', course_name: 'Finley' };
    const d = run([round('1', lib), round('2', lib), round('3', { course_name: 'Finley' }), round('4', { course_name: 'UNC Finley GC', score_to_par: 7 })], {});
    expect(d.courses).toEqual([{ name: 'UNC Finley GC', toPar: 5, rounds: 3 }]);
  });

  it('counts holes by result only from rounds with every count, whatever their length', () => {
    const d = run([round('1'), round('2'), round('3')], { 1: holes(), 2: holes({ eagles: 1, birdies: 1, triple_plus: 1, bogeys: 4 }), 3: holes({ pars: null }) });
    expect(d.mix).toEqual({ counts: { eagle: 1, birdie: 3, par: 20, bogey: 9, double: 3 }, triple: 1, rounds: 2 });
  });

  it('strokes to save: each a round, and the player with the most once they have three rounds; nobody at none', () => {
    const rs = ['1', '2', '3'].map((id) => round(id)).concat(['4', '5'].map((id) => round(id, { player_id: 'b' })));
    const rows = { 1: holes({ three_putts: 2 }), 2: holes({ three_putts: 3 }), 3: holes({ three_putts: 1 }), 4: holes({ three_putts: 9 }), 5: holes({ three_putts: 0, total_putts: 0 }) };
    const d = run(rs, rows);
    expect(d.saves?.map((s) => s.key)).toEqual(['threePutts', 'doubles', 'penalties']);
    // Round 5 has no putts recorded, so its zero is not a round without a three-putt.
    expect(d.saves![0]).toEqual({ key: 'threePutts', perRound: 15 / 4, rounds: 4, most: { playerId: 'a', name: 'Ana Ruiz', perRound: 2 } });
    expect(d.saves![2]).toEqual({ key: 'penalties', perRound: 0, rounds: 5, most: null });
  });
});
