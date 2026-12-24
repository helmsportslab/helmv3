import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Option A's answer block (design "Stat answer"): one card with the figure and the bands it is made of. Green only by the
 * metric's own direction (never by a word list), the band furthest under its reference as the tag, a bar and a tick per band.
 */

vi.mock('../../../../../shell/light', () => ({ useLightPlace: () => ({ timeZone: 'UTC' }) }));

import { ASK_EV_SLOPE, ASK_EV_VERIFIED } from '../../../../../preview/fixtures-ask-thread';
import { StatBlock, statShapeOf } from '../StatBlock';

afterEach(cleanup);

describe('the stat block', () => {
  it('is the read of one figure and one bucketed series, and nothing else', () => {
    expect(statShapeOf(ASK_EV_VERIFIED)?.rows.map((r) => r.label)).toEqual(['0-3 ft', '3-6 ft', '6-10 ft']);
    expect(statShapeOf(ASK_EV_SLOPE)).toBeNull();
  });

  it('draws the figure, the Verified mark, the tag of the band that fell and a bar with its tick per band', () => {
    const shape = statShapeOf(ASK_EV_VERIFIED)!;
    const { container } = render(<StatBlock shape={shape} envelope={ASK_EV_VERIFIED} verified={{ id: 'team_putting', basis: 'Team Stats page' }} />);
    expect(container.querySelector('.ch-aka-stat__num')?.textContent).toContain('+0.31');
    expect(container.querySelector('.is-verified')?.textContent).toContain('Verified');
    expect(container.querySelector('.is-loss')?.textContent).toBe('3\u20136 ft \u22129%');
    expect(container.querySelectorAll('.ch-aka-stat__bars li')).toHaveLength(3);
    expect(container.querySelectorAll('.ch-aka-stat__ref')).toHaveLength(3);
    const tones = [...container.querySelectorAll('.ch-aka-stat__bars li')].map((li) => li.getAttribute('data-tone'));
    expect(tones).toEqual(['gain', 'loss', 'gain']);
  });

  it('opens the Team Stats page from a verified answer, and from no other', () => {
    const shape = statShapeOf(ASK_EV_VERIFIED)!;
    const on = render(<StatBlock shape={shape} envelope={ASK_EV_VERIFIED} verified={{ id: 'team_putting', basis: 'Team Stats page' }} />);
    expect(on.container.querySelector('a.ch-aka-stat__open')?.textContent).toBe('Open');
    cleanup();
    const off = render(<StatBlock shape={shape} envelope={ASK_EV_VERIFIED} verified={null} />);
    expect(off.container.querySelector('a.ch-aka-stat__open')).toBeNull();
  });

  it('is green for a gain and not otherwise, by the metric\u2019s direction', () => {
    const lost = { ...ASK_EV_VERIFIED, measurements: [{ ...ASK_EV_VERIFIED.measurements[0]!, value: -0.4 }] };
    const { container } = render(<StatBlock shape={statShapeOf(lost)!} envelope={lost} verified={null} />);
    expect(container.querySelector('.ch-aka-stat__num')?.getAttribute('data-tone')).toBe('loss');
    expect(container.querySelector('.ch-aka-stat__num')?.textContent).toContain('\u22120.40');
    expect(container.querySelector('.is-verified')).toBeNull();
  });
});
