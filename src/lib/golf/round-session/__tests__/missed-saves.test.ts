import { describe, expect, it } from 'vitest';
import { createMissedSaveCounter, readMissedSaves } from '../missed-saves';

describe('missed saves (RND-C12)', () => {
  it('counts the saves, the time since the first and the most holes that waited, then starts again', () => {
    const counter = createMissedSaveCounter();
    expect(counter.report(0)).toBeUndefined();
    counter.missed(0, 1_000);
    counter.missed(2, 21_000);
    counter.missed(1, 41_000);
    expect(counter.report(61_000)).toEqual({ saves: 3, gapSeconds: 60, holesWaited: 2 });
    counter.landed();
    expect(counter.report(62_000)).toBeUndefined();
  });

  it('lets only plain counts into the log', () => {
    expect(readMissedSaves({ saves: 3, gapSeconds: 60, holesWaited: 2, note: 'x' })).toEqual({ saves: 3, gapSeconds: 60, holesWaited: 2 });
    expect(readMissedSaves({ saves: 1e9, gapSeconds: 1e12, holesWaited: 99 })).toEqual({ saves: 10_000, gapSeconds: 604_800, holesWaited: 18 });
    for (const bad of [undefined, null, 'x', {}, { saves: 0, gapSeconds: 0, holesWaited: 0 }, { saves: 'a', gapSeconds: 1, holesWaited: 1 }, { saves: 1.5, gapSeconds: 1, holesWaited: 1 }]) {
      expect(readMissedSaves(bad)).toBeNull();
    }
  });
});
