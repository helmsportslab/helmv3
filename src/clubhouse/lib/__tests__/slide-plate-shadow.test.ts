import { describe, expect, it } from 'vitest';
import { plateClip, shadowReach } from '../slide-plate';

/** The glide clips the plate to its width; a flat clip also cut its shadow off until the glide ended. */
describe("the sliding plate's shadow", () => {
  const soft = 'rgb(220, 220, 210) 0px 0px 0px 1px, rgba(28, 25, 18, 0.07) 0px 1px 2px 0px, rgba(28, 25, 18, 0.14) 0px 6px 16px -6px';

  it('reads how far every layer reaches, and nothing for an inset one', () => {
    expect(shadowReach(soft)).toEqual({ top: 4, bottom: 16, left: 10 });
    expect(shadowReach('rgb(1, 2, 3) 0px 0px 0px 1px inset')).toEqual({ top: 0, bottom: 0, left: 0 });
    expect(shadowReach('color(srgb 0.1 0.2 0.3 / 0.5) 0px 1px 2px 0px')).toEqual({ top: 1, bottom: 3, left: 2 });
    expect(shadowReach('none')).toEqual({ top: 0, bottom: 0, left: 0 });
  });

  it('leaves a plate with no outer shadow clipped as before', () => {
    expect(plateClip({ cut: 12, width: 60, height: 28, round: '999px', shadow: 'none' })).toBe('inset(0px 12px 0px 0px round 999px)');
  });

  it('gives room above, below and on the leading side, and none past the trailing edge', () => {
    const clip = plateClip({ cut: 12, width: 90, height: 28, round: '999px', shadow: 'rgba(2, 18, 10, 0.4) 0px 1px 2px 0px' });
    expect(clip.startsWith('inset(-1px 12px -3px -2px round 16px ')).toBe(true);
    expect(clip.endsWith('/ 15px 15px 17px 17px)')).toBe(true);
  });
});
