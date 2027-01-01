import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChInsight } from '../../../data/coachhelm-shape';
import { gapOf, gapWords, pairGap } from '../gap-marks';
import { GapScale, labelPlaces } from '../GapScale';

afterEach(cleanup);

const read = (over: Partial<ChInsight>) => ({ value: '1.1', compare: { own: 1.1, team: 0.7, tour: 0.3, higherBetter: false, unit: '' }, evidence: { bars: null, gauge: null }, ...over }) as unknown as ChInsight;
const BARS = [
  { label: 'Downhill', pct: 58, weak: true },
  { label: 'Level', pct: 81, weak: false },
];

describe('the figures a read puts on the scale', () => {
  it('draws the player, the team and the Tour that are on file, and nothing for one that isn’t', () => {
    expect(gapOf(read({}), 'You').marks.map((m) => [m.label, m.figure])).toEqual([
      ['You', '1.1'],
      ['Team', '0.7'],
      ['Tour', '0.3'],
    ]);
    expect(gapOf(read({ compare: { own: 1.1, team: null, tour: null, higherBetter: false, unit: '' } }), 'You').marks).toHaveLength(1);
  });

  it('a team figure from the standing rows carries its window; the read’s own does not', () => {
    const none = read({ compare: { own: 1.1, team: null, tour: 0.3, higherBetter: false, unit: '' } });
    expect(gapOf(none, 'Eli', 0.9, 'all time').marks[1]).toMatchObject({ label: 'Team', sub: 'all time', figure: '0.9' });
    expect(gapOf(read({}), 'Eli', 0.9, 'all time').marks[1]).toMatchObject({ sub: null, figure: '0.7' });
  });

  it('a gap between two of the player’s own rates stands as those two rates, never as a rate of its own', () => {
    const gap = gapOf(read({ value: '23 pts', compare: { own: 23, team: null, tour: null, higherBetter: false, unit: '%' }, evidence: { bars: BARS, gauge: null } as never }), 'You');
    expect(gap.marks.map((m) => `${m.label} ${m.figure}`)).toEqual(['Downhill 58%', 'Level 81%']);
    expect(gap.higherBetter).toBe(true);
    expect(pairGap([BARS[0]!])).toBeNull();
    expect(pairGap([...BARS, { label: 'Uphill', pct: 70, weak: false }])).toBeNull();
  });

  it('says how far is left and how far ahead, and leaves out a figure level as printed', () => {
    const team = { source: 'team_pool', label: 'Team pool', value: 0.7 };
    const tour = { source: 'tour', label: 'LPGA Tour', value: 0.3 };
    expect(gapWords({ value: 1.1, display: '1.1' }, [team, tour], false)).toEqual({ toClose: '0.4 to the team, 0.8 to the LPGA Tour', ahead: null });
    expect(gapWords({ value: 0.5, display: '0.5' }, [team, tour], false)).toEqual({ toClose: '0.2 to the LPGA Tour', ahead: '0.2 on the team' });
    expect(gapWords({ value: 43, display: '43%' }, [{ ...tour, value: 54 }], true)).toEqual({ toClose: '11 pts to the LPGA Tour', ahead: null });
    expect(gapWords({ value: 0.71, display: '0.7' }, [team], false)).toEqual({ toClose: null, ahead: null });
  });
});

describe('GapScale', () => {
  it('keeps two labels that would touch apart and inside the card, in their own order', () => {
    for (const at of [[50, 52], [52, 50], [0, 2], [99, 100], [100, 97]]) {
      const [a, b] = labelPlaces(at) as [number, number];
      expect(Math.abs(a - b)).toBeGreaterThanOrEqual(24);
      expect(a < b).toBe(at[0]! <= at[1]!);
      for (const x of [a, b]) {
        expect(x).toBeGreaterThanOrEqual(11);
        expect(x).toBeLessThanOrEqual(89);
      }
    }
    expect(labelPlaces([20, 70])).toEqual([20, 70]);
  });

  it('reads as words and figures; the line is a picture', () => {
    const { container } = render(<GapScale {...gapOf(read({}), 'You')} />);
    expect([...container.querySelectorAll('.ch-gap__m')].map((m) => m.textContent)).toEqual(['1.1You', '0.7Team', '0.3Tour']);
    expect(container.querySelector('.ch-gap__l')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('with nobody to compare with it is the figure alone, with no line', () => {
    const { container } = render(<GapScale marks={[{ id: 'you', label: 'You', value: 3, figure: '3' }]} higherBetter />);
    expect(container.querySelector('.ch-gap__l')).toBeNull();
    expect(container.textContent).toBe('3You');
  });
});
