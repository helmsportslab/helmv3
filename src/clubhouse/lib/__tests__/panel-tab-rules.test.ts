import { describe, expect, it } from 'vitest';
import { CH_PANEL_DETENT_GAP_PX, panelDetentLands, panelStops, tabSwipeLands } from '../gesture-rules';
import { panelDetentOf } from '../panel-drag';

describe('a panel over a live view: its detents (course view shot list)', () => {
  it('has raised, middle and folded when the panel is tall enough', () => {
    // 524 px panel, 102 px peek, 874 px view: middle shows 32% of the view (280 px).
    expect(panelStops({ size: 524, peek: 102, viewHeight: 874 })).toEqual([0, 244, 422]);
  });

  it('drops the middle detent when it would crowd either side', () => {
    // A short list: the middle would sit within 96 px of raised.
    expect(panelStops({ size: 300, peek: 102, viewHeight: 874 })).toEqual([0, 198]);
    const [, medium, folded] = panelStops({ size: 524, peek: 102, viewHeight: 874 });
    expect(medium! >= CH_PANEL_DETENT_GAP_PX && folded! - medium! >= CH_PANEL_DETENT_GAP_PX).toBe(true);
  });

  it('has only one stop when nothing is folded away', () => {
    expect(panelStops({ size: 80, peek: 102, viewHeight: 874 })).toEqual([0]);
  });
});

describe('the detent a stop is', () => {
  it('names raised, middle and folded', () => {
    expect(panelDetentOf(0, [0, 244, 422])).toBe('expanded');
    expect(panelDetentOf(244, [0, 244, 422])).toBe('medium');
    expect(panelDetentOf(422, [0, 244, 422])).toBe('collapsed');
    expect(panelDetentOf(198, [0, 198])).toBe('collapsed');
  });
});

describe('a panel let go', () => {
  const stops = [0, 244, 422];

  it('lands on the nearest detent when let go slowly', () => {
    expect(panelDetentLands({ offset: 100, stops, speed: 0, from: 422 })).toBe(0);
    expect(panelDetentLands({ offset: 200, stops, speed: 0.1, from: 422 })).toBe(244);
    expect(panelDetentLands({ offset: 380, stops, speed: -0.1, from: 244 })).toBe(422);
  });

  it('a flick goes on to the next detent the way it was thrown', () => {
    // Flicked up from folded, just past the middle: on to raised.
    expect(panelDetentLands({ offset: 230, stops, speed: -0.8, from: 422 })).toBe(0);
    // Flicked up from folded, short of the middle: the middle.
    expect(panelDetentLands({ offset: 380, stops, speed: -0.8, from: 422 })).toBe(244);
    // Flicked down from raised: the middle; from the middle: folded.
    expect(panelDetentLands({ offset: 40, stops, speed: 0.9, from: 0 })).toBe(244);
    expect(panelDetentLands({ offset: 260, stops, speed: 0.9, from: 244 })).toBe(422);
  });

  it('a flick past the ends stays at the end; jitter is never a flick', () => {
    expect(panelDetentLands({ offset: -20, stops, speed: -1.2, from: 0 })).toBe(0);
    expect(panelDetentLands({ offset: 440, stops, speed: 1.2, from: 422 })).toBe(422);
    expect(panelDetentLands({ offset: 425, stops, speed: -2, from: 422 })).toBe(422);
  });
});

describe('a tab swipe let go', () => {
  const both = { canPrev: true, canNext: true, width: 402 };

  it('turns past 40% of the width, either way', () => {
    expect(tabSwipeLands({ ...both, dx: -170, speed: 0 })).toBe(1);
    expect(tabSwipeLands({ ...both, dx: 170, speed: 0 })).toBe(-1);
    expect(tabSwipeLands({ ...both, dx: -150, speed: 0 })).toBe(0);
  });

  it('turns on a flick once it has moved, never on jitter', () => {
    expect(tabSwipeLands({ ...both, dx: -40, speed: -0.6 })).toBe(1);
    expect(tabSwipeLands({ ...both, dx: 40, speed: 0.6 })).toBe(-1);
    expect(tabSwipeLands({ ...both, dx: -8, speed: -2 })).toBe(0);
  });

  it('stays when thrown back, or toward a side with no tab', () => {
    expect(tabSwipeLands({ ...both, dx: -250, speed: 0.6 })).toBe(0);
    expect(tabSwipeLands({ ...both, canNext: false, dx: -250, speed: -1 })).toBe(0);
    expect(tabSwipeLands({ ...both, canPrev: false, dx: 250, speed: 1 })).toBe(0);
    expect(tabSwipeLands({ ...both, dx: 0, speed: 1 })).toBe(0);
  });
});
