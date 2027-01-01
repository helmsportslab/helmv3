import { describe, expect, it } from 'vitest';
import { historyHoleIds, toReviewHistory, type ChHistoryRoundRow } from '../round-history-shape';
import type { ChPlayHole } from '../stats-extra';

let seq = 0;
const row = (total: number, over: Partial<ChHistoryRoundRow> = {}): ChHistoryRoundRow => ({
  id: `r${String(seq++).padStart(3, '0')}`,
  course_id: null,
  course_name: 'Finley GC',
  tees_played: 'Blue',
  tee_id: null,
  round_date: '2026-09-15',
  holes_played: 18,
  total_score: total,
  front_nine: Math.floor(total / 2),
  back_nine: Math.ceil(total / 2),
  total_putts: 30,
  ...over,
});
/** Eighteen par 4s summing to `total`: the extra strokes on the first holes. */
const card = (total: number): ChPlayHole[] => {
  const extra = total - 72;
  return Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, score: 4 + (i < Math.abs(extra) ? Math.sign(extra) : 0), putts: 2, gir: true, fairway: true }));
};

describe('toReviewHistory (P-7 stage 3)', () => {
  it('names the course, counts its rounds and says where the round stands', () => {
    const round = row(70, { round_date: '2026-10-01' });
    const others = [row(74, { round_date: '2026-09-01' }), row(76, { round_date: '2026-08-20' }), row(72, { course_name: 'Marsh', round_date: '2026-08-10' })];
    const holes = new Map(others.map((r) => [r.id, card(r.total_score!)] as const));
    const h = toReviewHistory({ round, list: [round, ...others], holes, seasonStart: '2026-08-01' });
    expect(h.course).toMatchObject({ name: 'Finley GC', rounds: 3 });
    expect(h.records.map((m) => m.label)).toEqual(['Career low', 'Best at Finley GC']);
    // Two earlier plays of every hole here.
    expect(h.hereBefore[1]).toEqual({ avg: 1, n: 2 });
    // Two other full rounds here: under the floor of three for the average ghost; the best from the same tees is 74.
    expect(h.ghosts.average).toBeNull();
    expect(h.ghosts.best).toMatchObject({ score: 74, date: '2026-09-01' });
    expect(h.usual).toEqual({ bounce: null, ppg: null, closing: null, big: null });
  });

  it('the usual strokes gained is made from rounds measured from their shots, and is absent under the floor', () => {
    const round = row(72, { round_date: '2026-10-01' });
    const others = Array.from({ length: 8 }, (_, i) => row(74, { round_date: `2026-09-0${i + 1}`, strokes_gained_total: i < 5 ? -1 : 9 }));
    const holes = new Map(others.map((r) => [r.id, card(74)] as const));
    const usual = (measured?: ReadonlySet<string>) => toReviewHistory({ round, list: others, holes, measured, seasonStart: '2026-08-01' }).figures;
    expect(usual(new Set(others.slice(0, 5).map((r) => r.id)))?.sg.total).toBe(-1);
    expect(usual(new Set())?.sg.total).toBeNull();
    // Only the strokes gained: the score still counts every round.
    expect(usual(new Set())?.rounds).toBe(8);
  });

  it('DF-C-12: practice rounds neither set nor block a record chip', () => {
    const round = row(72, { round_date: '2026-10-01', round_type: 'tournament' });
    const practice = row(68, { round_date: '2026-09-20', round_type: 'practice', course_name: 'Marsh' });
    const others = [row(74, { round_date: '2026-09-01', round_type: 'tournament', course_name: 'Marsh' }), row(76, { round_date: '2026-08-20', round_type: null, course_name: 'Marsh' }), row(75, { round_date: '2026-08-15', round_type: 'qualifier', course_name: 'Marsh' })];
    const list = [round, practice, ...others];
    // The 68 in practice is no one's low: the 72 is the low of the rounds that count.
    expect(toReviewHistory({ round, list, holes: new Map(), seasonStart: '2026-08-01' }).records.map((m) => m.label)).toContain('Career low');
    // A practice round under review gets no chips, however low.
    expect(toReviewHistory({ round: practice, list, holes: new Map(), seasonStart: '2026-08-01' }).records).toEqual([]);
  });

  it('builds the usual from five earlier full rounds, never from a later one', () => {
    const round = row(72, { round_date: '2026-10-01' });
    const earlier = Array.from({ length: 5 }, (_, i) => row(74, { round_date: `2026-09-0${i + 1}`, course_name: 'Marsh' }));
    const later = row(80, { round_date: '2026-10-05', course_name: 'Marsh' });
    const holes = new Map([...earlier, later].map((r) => [r.id, card(r.total_score!)] as const));
    const h = toReviewHistory({ round, list: [later, ...earlier], holes, seasonStart: '2026-08-01' });
    expect(h.usual?.big).toBe('Usually 0.0 a round · 5 rounds');
    expect(h.usual?.ppg).toBe('Usually 2.00 · 5 rounds');
    expect(historyHoleIds(round, [later, ...earlier])).not.toContain(later.id);
  });

  it('RND-C26: rounds of one day go by round number, then by when they were started, never by id', () => {
    const day = '2026-09-10';
    // Round 2's id sorts first: ids alone put it before round 1.
    const two = row(70, { id: 'a', round_date: day, qualifier_round_number: 2, round_type: 'qualifier' });
    const one = row(74, { id: 'z', round_date: day, qualifier_round_number: 1, round_type: 'qualifier' });
    const best = (round: ChHistoryRoundRow, other: ChHistoryRoundRow) => toReviewHistory({ round, list: [round, other], holes: new Map([[other.id, card(other.total_score!)]]), seasonStart: '2026-08-01' }).ghosts.best;
    expect(best(two, one)).toMatchObject({ score: 74, earlier: true });
    expect(best(one, two)).toMatchObject({ score: 70, earlier: false });
    const am = row(74, { id: 'z', round_date: day, created_at: '2026-09-10T12:00:00Z' });
    const pm = row(70, { id: 'a', round_date: day, created_at: '2026-09-10T18:00:00Z' });
    expect(best(pm, am)).toMatchObject({ earlier: true });
  });

  it('RND-C26: the usual reads the rounds that count; with too few, all of them, and says practice is in it', () => {
    const round = row(72, { round_date: '2026-10-01', round_type: 'tournament' });
    const some = (n: number, type: string, month: string) => Array.from({ length: n }, (_, i) => row(74, { round_date: `2026-${month}-0${i + 1}`, course_name: 'Marsh', round_type: type }));
    const usual = (list: ChHistoryRoundRow[]) => toReviewHistory({ round, list, holes: new Map(list.map((r) => [r.id, card(74)] as const)), seasonStart: '2026-08-01' }).usual?.ppg;
    expect(usual([...some(5, 'tournament', '08'), ...some(5, 'practice', '09')])).toBe('Usually 2.00 · 5 rounds');
    expect(usual([...some(2, 'tournament', '08'), ...some(4, 'practice', '09')])).toBe('Usually 2.00 · 6 rounds, practice included');
    expect(historyHoleIds(round, [...some(2, 'tournament', '08'), ...some(4, 'practice', '09')])).toHaveLength(6);
  });

  it('a nine-hole round keeps only the per-round big-numbers usual, no ghosts and no here-before', () => {
    const round = row(36, { holes_played: 9, round_date: '2026-10-01' });
    const earlier = Array.from({ length: 5 }, (_, i) => row(74, { round_date: `2026-09-0${i + 1}` }));
    const holes = new Map(earlier.map((r) => [r.id, card(r.total_score!)] as const));
    const h = toReviewHistory({ round, list: [round, ...earlier], holes, seasonStart: '2026-08-01' });
    expect(h.usual).toEqual({ bounce: null, ppg: null, closing: null, big: 'Usually 0.0 a round · 5 rounds' });
    expect(h.ghosts).toEqual({ average: null, best: null });
    expect(h.hereBefore).toEqual({});
  });

});
