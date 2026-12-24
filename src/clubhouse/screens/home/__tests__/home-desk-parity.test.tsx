import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RoundsTile } from '../RoundsTile';
import { PREVIEW_HOME } from '../../../preview/fixtures';
import { FormBars } from '../../../ui/FormLine';

afterEach(cleanup);

describe('coach Home desktop, design parity', () => {
  it('Recent rounds links to Team rounds from the card head', () => {
    render(<RoundsTile who="coach" rounds={PREVIEW_HOME.latestRounds.rounds} fail={false} />);
    expect(screen.getByRole('link', { name: 'Open team rounds' }).getAttribute('href')).toMatch(/rounds$/);
  });

  it('Recent rounds holds the newest score and its to-par together', () => {
    const [r] = PREVIEW_HOME.latestRounds.rounds;
    const { container } = render(<RoundsTile who="coach" rounds={[r!]} fail={false} />);
    const score = container.querySelector('.ch-h-rd.is-newest .ch-h-rd__score') as HTMLElement;
    expect(within(score).getByText(String(r!.score))).toBeTruthy();
    expect(score.querySelector('em')?.textContent).toBeTruthy();
  });
});

describe('form bars', () => {
  // The form strip is a dot per round on one score scale (stats and charts audit 2026-11-15, CH-03): the old bars ran from a 30%
  // floor across the min-max range, so 70, 75 and 80 drew as 100, 65 and 30, a five-stroke gap as a third of the strip.
  it('lower scores sit higher, equal strokes are equal distances, and every dot stays on the strip', () => {
    const { container } = render(<FormBars data={[70, 75, 80]} />);
    const ups = [...container.querySelectorAll('i')].map((n) => parseFloat((n as HTMLElement).style.bottom));
    for (const u of ups) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(100);
    }
    expect(ups[0]).toBeGreaterThan(ups[1]!);
    expect(ups[1]).toBeGreaterThan(ups[2]!);
    expect(ups[0]! - ups[1]!).toBeCloseTo(ups[1]! - ups[2]!, 5);
  });
});
