import { describe, expect, it } from 'vitest';
import type { ShotRecord } from '@/lib/types/golf';
import { keepSavedBreaks } from '../saved-breaks';

/** RND-C18: a posted putt's saved break goes with that putt, not with whatever it is changed into. */
const putt = (over: Partial<ShotRecord> = {}): ShotRecord => ({
  shotNumber: 3, shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 20, distanceUnitBefore: 'feet', result: 'green',
  distanceToHoleAfter: 2, distanceUnitAfter: 'feet', shotDistance: 18, isPenalty: false, puttBreak: 'left_to_right', puttEstimatedBreakInches: 14, ...over,
});

describe('keepSavedBreaks', () => {
  it('keeps it on the same putt, wherever a penalty moved it and however it now finishes', () => {
    expect(keepSavedBreaks([putt()], [putt({ shotNumber: 4, distanceToHoleAfter: 4, puttMissTags: ['short'] })])[0]!.puttEstimatedBreakInches).toBe(14);
  });

  it('keeps a putt judged to be straight, which is a saved 0', () => {
    const flat = putt({ puttBreak: 'straight', puttEstimatedBreakInches: 0 });
    expect(keepSavedBreaks([flat], [flat])[0]!.puttEstimatedBreakInches).toBe(0);
  });

  it.each<[string, Partial<ShotRecord>]>([
    ['starts somewhere else', { distanceToHoleBefore: 9 }],
    ['breaks another way', { puttBreak: 'straight' }],
    ['is not a putt any more', { shotType: 'around_green' }],
  ])('drops it from a putt that %s, and nothing else', (_why, over) => {
    const { puttEstimatedBreakInches: _old, ...rest } = putt(over);
    expect(keepSavedBreaks([putt()], [putt(over)])).toEqual([rest]);
  });
});
