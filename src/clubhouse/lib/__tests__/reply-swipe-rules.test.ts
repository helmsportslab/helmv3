import { describe, expect, it } from 'vitest';
import { CH_REPLY_SWIPE_DRIFT_PX, CH_REPLY_SWIPE_PX, replySwipeArmed, replySwipeOffset, replySwipeReveal } from '../gesture-rules';
import { rubberBand } from '../sheet-drag';

describe('swipe to reply: the pure rules', () => {
  it('follows the finger 1:1 to the mark, then gives like a rubber band', () => {
    expect(replySwipeOffset(0, rubberBand)).toBe(0);
    expect(replySwipeOffset(30, rubberBand)).toBe(30);
    expect(replySwipeOffset(CH_REPLY_SWIPE_PX, rubberBand)).toBe(CH_REPLY_SWIPE_PX);
    const past = replySwipeOffset(CH_REPLY_SWIPE_PX + 100, rubberBand);
    expect(past).toBeGreaterThan(CH_REPLY_SWIPE_PX);
    expect(past).toBeLessThan(CH_REPLY_SWIPE_PX + 100);
  });

  it('stays in its row on a drag left, which moves the whole thread (MSG-C25)', () => {
    expect(replySwipeOffset(-40, rubberBand)).toBe(0);
    expect(replySwipeOffset(-(CH_REPLY_SWIPE_PX + 100), rubberBand)).toBe(0);
  });

  it('arms the reply to the right past the mark, the times to the left, and nothing short of it', () => {
    expect(replySwipeArmed(CH_REPLY_SWIPE_PX - 1)).toBeNull();
    expect(replySwipeArmed(CH_REPLY_SWIPE_PX)).toBe('reply');
    expect(replySwipeArmed(200)).toBe('reply');
    expect(replySwipeArmed(-(CH_REPLY_SWIPE_PX - 1))).toBeNull();
    expect(replySwipeArmed(-CH_REPLY_SWIPE_PX)).toBe('time');
  });

  it('a drag that drifted up or down past the slack arms nothing (it was the scroll)', () => {
    expect(replySwipeArmed(120, CH_REPLY_SWIPE_DRIFT_PX)).toBe('reply');
    expect(replySwipeArmed(120, CH_REPLY_SWIPE_DRIFT_PX + 1)).toBeNull();
    expect(replySwipeArmed(-120, -(CH_REPLY_SWIPE_DRIFT_PX + 1))).toBeNull();
  });

  it('fades the reply icon in with a rightward drag only, full at the mark', () => {
    expect(replySwipeReveal(-40)).toBe(0);
    expect(replySwipeReveal(0)).toBe(0);
    expect(replySwipeReveal(CH_REPLY_SWIPE_PX / 2)).toBe(0.5);
    expect(replySwipeReveal(CH_REPLY_SWIPE_PX)).toBe(1);
    expect(replySwipeReveal(400)).toBe(1);
  });
});
