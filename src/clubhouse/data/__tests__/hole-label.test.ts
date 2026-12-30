import { describe, expect, it } from 'vitest';
import { holeLabel } from '../hole-label';

const ALL = Array.from({ length: 18 }, (_, i) => i + 1);

describe('holeLabel', () => {
  it('prints 1 to 18 as they are saved', () => {
    expect(ALL.map((n) => holeLabel(n))).toEqual(ALL);
  });

  it('prints a nine that started on 10 as 10 to 18', () => {
    expect(ALL.slice(0, 9).map((n) => holeLabel(n, 10))).toEqual(ALL.slice(9));
  });

  it('never prints a hole above 18', () => {
    expect(ALL.slice(9).map((n) => holeLabel(n, 10))).toEqual(ALL.slice(9));
  });
});
