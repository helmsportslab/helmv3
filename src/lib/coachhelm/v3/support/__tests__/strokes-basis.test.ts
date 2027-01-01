import { describe, expect, it } from 'vitest';
import { strokesBasis } from '../strokes-basis';

describe('what a read’s strokes are measured against', () => {
  it.each([
    ['pga_baseline', 'PGA Tour make % avg', 'tour'],
    ['pga_baseline', 'LPGA Tour make % avg', 'lpga'],
    ['team_avg', "Teammates' median (8 players)", 'teammates'],
    ['your_baseline', 'Your left misses (same measure)', 'own'],
    ['absolute_target', 'No downhill penalty', 'target'],
  ])('%s, %s: %s', (comparison_source, comparison_label, basis) => {
    expect(strokesBasis({ comparison_source, comparison_label })).toBe(basis);
  });

  it('says nothing when the read names no comparison it can stand on', () => {
    expect(strokesBasis({ comparison_source: 'd1_avg' })).toBeNull();
    expect(strokesBasis({})).toBeNull();
    expect(strokesBasis(null)).toBeNull();
  });
});
