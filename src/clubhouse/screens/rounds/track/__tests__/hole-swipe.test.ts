import { describe, expect, it } from 'vitest';
import { holeCanJump, holeSwipeTargets, holeSwipeTurnTo } from '../hole-swipe';

const fresh = (n: number) => Array.from({ length: n }, () => null as number | null);

describe('hole swipe targets (play order, only where the strip lets a tap go)', () => {
  it('on the first hole of a fresh round: no hole before, and the next only once it is the frontier', () => {
    expect(holeSwipeTargets(0, fresh(18), 1)).toEqual({ prev: null, next: null });
    const s = fresh(18);
    s[0] = 4;
    expect(holeSwipeTargets(0, s, 1)).toEqual({ prev: null, next: 1 });
  });

  it('mid-round: back to the hole before, forward only to a scored hole or the next to play', () => {
    const s = fresh(18);
    s[0] = 4;
    s[1] = 5;
    s[2] = 3;
    // Back on hole 2 (index 1) after scoring through 3: both sides go.
    expect(holeSwipeTargets(1, s, 1)).toEqual({ prev: 0, next: 2 });
    // On the frontier (index 3): back goes, the unplayed hole after it does not.
    expect(holeSwipeTargets(3, s, 1)).toEqual({ prev: 2, next: null });
  });

  it('a shotgun start walks in play order and wraps past the card’s last hole', () => {
    const s = fresh(18);
    s[5] = 4; // start on hole 6
    for (let i = 6; i < 18; i++) s[i] = 4;
    // On hole 18 (index 17), the next played is hole 1 (index 0), the frontier; hole 6's start has no hole before it.
    expect(holeSwipeTargets(17, s, 6)).toEqual({ prev: 16, next: 0 });
    expect(holeSwipeTargets(5, s, 6).prev).toBeNull();
  });

  it('the last hole played has no next, and nothing reaches the hole on screen or off the card', () => {
    const s = Array.from({ length: 9 }, () => 4 as number | null);
    expect(holeSwipeTargets(8, s, 1)).toEqual({ prev: 7, next: null });
    expect(holeCanJump(3, 3, s, 1)).toBe(false);
    expect(holeCanJump(-1, 3, s, 1)).toBe(false);
    expect(holeCanJump(9, 3, s, 1)).toBe(false);
    expect(holeSwipeTargets(0, [], 1)).toEqual({ prev: null, next: null });
  });
});

describe('where a landed hole swipe goes (holeSwipeTurnTo)', () => {
  it('goes to the neighbour the way it was swiped', () => {
    expect(holeSwipeTurnTo(1, { prev: 2, next: 4 }, { saving: false })).toBe(4);
    expect(holeSwipeTurnTo(-1, { prev: 2, next: 4 }, { saving: false })).toBe(2);
    expect(holeSwipeTurnTo(1, { prev: 2, next: null }, { saving: false })).toBeNull();
  });

  it('springs home while a holed hole saves, as the Back to hole action is off then', () => {
    expect(holeSwipeTurnTo(1, { prev: 2, next: 4 }, { saving: true })).toBeNull();
    expect(holeSwipeTurnTo(-1, { prev: 2, next: 4 }, { saving: true })).toBeNull();
  });
});
