import { describe, expect, it } from 'vitest';
import { dragOffset, TIMES_DRAG_PX } from '../use-thread-drag-times';

describe('drag for times', () => {
  it('is under the finger to the left as far as 58, then gives softly (MSG-C25)', () => {
    expect(dragOffset(-40, TIMES_DRAG_PX)).toBe(-40);
    expect(dragOffset(-TIMES_DRAG_PX, TIMES_DRAG_PX)).toBe(-TIMES_DRAG_PX);
    const past = dragOffset(-(TIMES_DRAG_PX + 40), TIMES_DRAG_PX);
    expect(past).toBeLessThan(-TIMES_DRAG_PX);
    expect(past).toBeGreaterThan(-(TIMES_DRAG_PX + 40));
  });
  it('does nothing to the right', () => {
    expect(dragOffset(40, TIMES_DRAG_PX)).toBe(0);
  });
});
