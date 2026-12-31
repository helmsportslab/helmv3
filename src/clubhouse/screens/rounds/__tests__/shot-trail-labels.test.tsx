// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PREVIEW_REVIEW_COACH } from '../../../preview/fixtures-round-review';
import { trail } from '../round-insights';
import { ShotTrail } from '../RoundZones';

afterEach(cleanup);

const holes = PREVIEW_REVIEW_COACH.holes.filter((h) => trail(h));
const hole = holes.find((h) => h.shots.length > 2 && (h.putts ?? 0) > 0)!;

/** The hole's drawing (design A, 31 Dec 2026): marks only, so no words can sit on the line. The list under it has them. */
describe('the hole’s drawing', () => {
  it('has no words on it, and says each shot and the putts', () => {
    const { container, getByRole } = render(<ShotTrail hole={hole} />);
    expect(container.textContent).toBe('');
    const t = trail(hole)!;
    const label = getByRole('img').getAttribute('aria-label')!;
    expect(label).toMatch(new RegExp(`^Hole ${hole.n} shots along the hole: `));
    for (const s of t.steps) expect(label).toContain(s.kind);
    expect(label).toContain(`then ${t.putts} putt`);
  });

  it('draws an arc a shot, and a mark where each short of the hole finished', () => {
    const { container } = render(<ShotTrail hole={hole} />);
    const full = trail(hole)!.steps.filter((s) => !s.penalty);
    expect(container.querySelectorAll('.ch-rzh__arcs path')).toHaveLength(full.length);
    expect(container.querySelectorAll('.ch-rzh__at')).toHaveLength(full.filter((s) => s.to < 1).length);
  });

  it('draws no fairway on a par 3', () => {
    const three = holes.find((h) => h.par === 3)!;
    expect(render(<ShotTrail hole={three} />).container.querySelector('.ch-rzh__fw')).toBeNull();
    cleanup();
    expect(render(<ShotTrail hole={hole} />).container.querySelector('.ch-rzh__fw')).not.toBeNull();
  });
});
