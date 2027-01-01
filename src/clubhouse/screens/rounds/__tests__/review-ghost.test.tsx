// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChReviewHole } from '../../../data/round-review-shape';
import { bestHereWord } from '../RoundReview';
import { ScoreFlow } from '../RoundZones';

afterEach(cleanup);

const holes: ChReviewHole[] = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, yards: null, score: i === 13 ? 6 : 4, putts: null, fairway: null, gir: null, penalties: 0, shots: [] }));

describe('the review arc’s ghost (P-7 4.5.2)', () => {
  it('draws another round under this one and says it in the slider', () => {
    const cum = Array.from({ length: 18 }, (_, i) => (i >= 13 ? 1 : 0));
    const { container, getByRole } = render(<ScoreFlow holes={holes} outScore={36} outToPar={0} inScore={38} inToPar={2} selected={14} ghost={{ cum, spoken: 'best here' }} />);
    expect(container.querySelector('.ch-rzghost path')!.getAttribute('d')).toContain('L');
    expect(container.querySelector('.ch-rzghost')!.getAttribute('class')).not.toContain('is-off');
    expect(container.querySelector('.ch-rzghost text')).toBeNull();
    expect(getByRole('slider').getAttribute('aria-valuetext')).toBe('Hole 14, par 4, made 6, plus 2 through 14, best here plus 1 through 14');
  });

  it('speaks an average to one decimal', () => {
    const cum = Array.from({ length: 18 }, () => 4 / 3);
    const { getByRole } = render(<ScoreFlow holes={holes} outScore={36} outToPar={0} inScore={38} inToPar={2} selected={14} ghost={{ cum, spoken: 'average here' }} />);
    expect(getByRole('slider').getAttribute('aria-valuetext')).toBe('Hole 14, par 4, made 6, plus 2 through 14, average here plus 1.3 through 14');
  });
});

// RND-C26: the best drawn leaves this round out, so a round that beat or tied it never reads against a best that isn't.
describe('what the best here is to this round', () => {
  it('is the previous best, an equal, or the best', () => {
    expect(bestHereWord({ score: 81, earlier: true }, 78)).toBe('Previous best');
    expect(bestHereWord({ score: 81, earlier: false }, 78)).toBe('Next best here');
    expect(bestHereWord({ score: 78, earlier: true }, 78)).toBe('Equals best here');
    expect(bestHereWord({ score: 74, earlier: true }, 78)).toBe('Best here');
    expect(bestHereWord({ score: 74, earlier: true }, null)).toBe('Best here');
  });
});
