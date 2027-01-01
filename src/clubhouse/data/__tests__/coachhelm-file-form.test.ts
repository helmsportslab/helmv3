import { describe, expect, it } from 'vitest';
import { FORM_MIN, toChFileForm } from '../coachhelm-file-form';
import type { ChRound } from '../season';

const round = (i: number, score: number, over: Partial<ChRound> = {}) =>
  ({ id: `r${i}`, player_id: 'p1', round_date: `2026-09-${String(i + 1).padStart(2, '0')}`, course_name: 'Hilltop', total_score: score, score_to_par: score - 72, holes_played: 18, status: 'completed', round_type: 'tournament', ...over }) as unknown as ChRound;
const rounds = (scores: number[]) => scores.map((s, i) => round(i, s));

describe('the last rounds as scores', () => {
  it('runs oldest to newest, and the best is the lowest against par, the newer on a tie', () => {
    const form = toChFileForm(rounds([75, 71, 78, 71, 74]), 'coach', 'UTC')!;
    expect(form.rounds.map((r) => r.score)).toEqual([75, 71, 78, 71, 74]);
    expect(form.best?.id).toBe('r3');
    expect(form.rounds[4]).toMatchObject({ printed: '+2', date: 'Sep 5' });
    expect(form.average).toBe('73.8');
  });

  it('draws nothing under three rounds, and never repeats the newest as the best', () => {
    expect(toChFileForm(rounds([75, 71]), 'coach', 'UTC')).toBeNull();
    expect(rounds([75, 71]).length).toBeLessThan(FORM_MIN);
    expect(toChFileForm(rounds([75, 74, 70]), 'coach', 'UTC')!.best).toBeNull();
  });

  it('compares the last five with the five before only at ten rounds, and says a change only past its noise', () => {
    expect(toChFileForm(rounds([75, 74, 73, 76, 75, 74, 73, 72, 75]), 'coach', 'UTC')!.halves).toBeNull();
    const flat = toChFileForm(rounds([75, 79, 71, 78, 74, 76, 72, 79, 70, 77]), 'coach', 'UTC')!;
    expect(flat.halves?.word).toBe('No clear change');
    const better = toChFileForm(rounds([82, 82, 83, 82, 82, 72, 72, 71, 72, 72]), 'coach', 'UTC')!;
    expect(better.halves).toEqual({ before: '82.2', last: '71.8', word: 'Scoring better' });
  });

  it('keeps to the last ten', () => {
    expect(toChFileForm(rounds([90, 75, 74, 73, 76, 75, 74, 73, 72, 75, 74]), 'coach', 'UTC')!.rounds).toHaveLength(10);
  });
});
