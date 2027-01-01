import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RoundReviewSkeleton, RoundsSkeleton } from '../RoundsSkeleton';

/**
 * B9 (round-flow review, 2026-11-11; F-0060 for the library): the loading shapes are the loaded pages' shapes, in their
 * order. Since the approved design A (31 Dec 2026) both open on the green masthead, and the review's cards carry their titles.
 */
describe('Rounds skeletons mirror the loaded pages (B9)', () => {
  it('the library opens on the green masthead with its one New round, and holds the open round’s place only when there was one', () => {
    const idle = render(<RoundsSkeleton idle />).container;
    const head = idle.querySelector('main > .ch-rf')!;
    expect(head.querySelectorAll('.ch-rf__acts a').length).toBe(1);
    expect(head.querySelector('.ch-rf__panel')).toBeNull();
    // The cards about the season, in the loaded page's order, then the list (1 Jan 2027).
    expect([...idle.querySelectorAll('main > .ch-rf ~ *')].map((e) => e.className.split(' ')[0])).toEqual(['ch-rd-story', 'ch-rd-parts', 'ch-rd-list']);
    const open = render(<RoundsSkeleton idle={false} />).container;
    expect(open.querySelector('.ch-rf__panel')).not.toBeNull();
  });

  it('the review: the scorecard comes first, then what decided it, the hole and the strokes, and each is drawn once', () => {
    const { container } = render(<RoundReviewSkeleton />);
    const titles = [...container.querySelectorAll('.ch-rv-tile h2')].map((h) => h.textContent!.trim());
    expect(titles).toEqual(['Scorecard', 'What decided it', 'Hole', 'Strokes gained']);
    expect(container.querySelector('main')!.firstElementChild!.classList.contains('ch-rf')).toBe(true);
  });
});
