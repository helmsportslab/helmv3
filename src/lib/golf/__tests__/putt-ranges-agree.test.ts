import { describe, expect, it } from 'vitest';

import { firstPuttRangeOf, puttLeaveRangeOf, puttMakeBandFor } from '@/lib/golf/putt-make';
import { puttBandFor } from '@/lib/golf/leak-map-buckets';
import {
  leaveBucketOf,
  LEAVE_BUCKET_LABEL,
  puttBandOf,
  PUTT_BAND_LABEL,
} from '@/lib/coachhelm/v3/generators/insight-angles/three-putt-chain';

/** One set of putting edges (CH-C58): a putt on an edge belongs to the shorter range everywhere. */
describe('a putt on an edge falls in the same range everywhere', () => {
  it('3 ft', () => {
    expect(puttMakeBandFor(3)).toBe('0_3');
    expect(puttBandFor(3)?.bucket_id).toBe('0_3');
    expect(LEAVE_BUCKET_LABEL[leaveBucketOf(3)]).toBe('inside 3 ft');
    expect(leaveBucketOf(3.1)).toBe('3_6');
  });

  it('10 ft', () => {
    expect(puttMakeBandFor(10)).toBe('5_10');
    expect(puttBandFor(10)?.bucket_id).toBe('5_10');
    expect(PUTT_BAND_LABEL[puttBandOf(10)]).toBe('inside 10 ft');
    expect(leaveBucketOf(10)).toBe('6_10');
    expect(puttBandOf(10.1)).toBe('10_20');
  });

  it('35 ft', () => {
    expect(puttMakeBandFor(35)).toBe('30_35');
    expect(PUTT_BAND_LABEL[puttBandOf(35)]).toBe('20–35 ft');
    expect(puttBandOf(35.1)).toBe('35_plus');
  });

  it('the chain uses the shared ranges and words', () => {
    for (const feet of [0.5, 3, 6, 10, 20, 35, 60]) {
      expect(puttBandOf(feet)).toBe(firstPuttRangeOf(feet).id);
      expect(leaveBucketOf(feet)).toBe(puttLeaveRangeOf(feet).id);
    }
  });
});
