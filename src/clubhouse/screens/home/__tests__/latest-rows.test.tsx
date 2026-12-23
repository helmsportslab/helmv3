import { describe, expect, it } from 'vitest';
import type { ChLatestRound } from '../../../data/home';
import { teesLabel } from '../../../data/home';
import { latestRows } from '../model';

const round = (id: string, playerId: string, score: number, toPar: number | null, date: string, course: string | null = 'Springfield CC', kind: ChLatestRound['kind'] = 'tournament'): ChLatestRound => ({
  id,
  playerId,
  playerName: playerId === 'cole' ? 'Cole Bennett' : 'Mason Diaz',
  meta: [course, date].filter(Boolean).join(' · '),
  date,
  course,
  kind,
  day: date === '2026-10-21' ? 'Wed, Oct 21' : date === '2026-10-20' ? 'Tue, Oct 20' : 'Sat, Oct 3',
  score,
  toPar,
  holes: null,
  gir: null,
  putts: null,
  sg: null,
});

describe('latestRows (W4: one event, one row)', () => {
  it('folds one player’s rounds of one event into a row over the total, oldest first', () => {
    // The owner's preview: three rows of Cole Bennett, Springfield CC, Wed 21 Oct, that read the same.
    const rows = latestRows([round('r3', 'cole', 73, 1, '2026-10-21'), round('r2', 'cole', 77, 5, '2026-10-21'), round('r1', 'cole', 74, 2, '2026-10-20')], 4);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ meta: 'Springfield CC · Tue, Oct 20–Wed, Oct 21 · Rounds 74, 77, 73', score: 224, toPar: 8, scores: [74, 77, 73] });
  });

  it('keeps other players, other courses and a round weeks apart as their own rows', () => {
    const rows = latestRows(
      [
        round('a', 'cole', 73, 1, '2026-10-21'),
        round('b', 'mason', 72, 0, '2026-10-21'),
        round('c', 'cole', 75, 3, '2026-10-21', 'Pine Hollow'),
        round('d', 'cole', 76, 4, '2026-10-03'),
        round('e', 'mason', 74, 2, '2026-10-20'),
      ],
      4,
    );
    expect(rows.map((r) => r.key)).toEqual(['a', 'b+e', 'c', 'd']);
    expect(rows[1]).toMatchObject({ score: 146, toPar: 2 });
  });

  it('never folds practice rounds, even at one course on consecutive days', () => {
    const rows = latestRows([round('p2', 'cole', 77, 5, '2026-10-21', 'Springfield CC', 'practice'), round('p1', 'cole', 74, 2, '2026-10-20', 'Springfield CC', 'practice')], 4);
    expect(rows.map((r) => r.key)).toEqual(['p2', 'p1']);
    expect(rows.every((r) => r.scores === null)).toBe(true);
  });

  it('does not fold a practice round into the tournament beside it, nor a round with no type', () => {
    const rows = latestRows([round('t2', 'cole', 73, 1, '2026-10-21'), round('p', 'cole', 70, -2, '2026-10-20', 'Springfield CC', 'practice'), { ...round('u', 'cole', 71, -1, '2026-10-20'), kind: undefined }], 4);
    expect(rows.map((r) => r.key)).toEqual(['t2', 'p', 'u']);
  });

  it('a folded row with an unknown to-par has no total to-par', () => {
    const [row] = latestRows([round('x', 'cole', 73, null, '2026-10-21'), round('y', 'cole', 74, 2, '2026-10-21')], 4);
    expect(row).toMatchObject({ score: 147, toPar: null });
  });
});

describe('tee names (W4)', () => {
  it('does not say tees twice', () => {
    expect(teesLabel('Jeff Roope Invite Tees')).toBe('Jeff Roope Invite Tees');
    expect(teesLabel('Blue')).toBe('Blue tees');
    expect(teesLabel('  ')).toBeNull();
    expect(teesLabel(null)).toBeNull();
  });
});
