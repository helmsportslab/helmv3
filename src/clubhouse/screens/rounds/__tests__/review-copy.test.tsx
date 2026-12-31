// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/rounds/x' }));

import { RoundReview } from '../RoundReview';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_COACH } from '../../../preview/fixtures-round-review';

afterEach(cleanup);

const show = (review: typeof PREVIEW_REVIEW) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundReview review={review} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter((s) => s.trim()).length;

/** #2930: a zone reads title, figure, chart. No reading guide above the charts. */
describe('Round review copy (#2930)', () => {
  for (const [who, review] of [
    ['player', PREVIEW_REVIEW],
    ['coach', PREVIEW_REVIEW_COACH],
  ] as const) {
    it(`${who}: every line under a card’s title and chart note is at most one sentence and never says what is better`, () => {
      const { container } = show(review);
      const texts = [...container.querySelectorAll('.ch-rv-sub, .ch-znb > p')].map((e) => e.textContent ?? '');
      expect(texts.length).toBeGreaterThan(0);
      for (const t of texts) {
        expect(sentences(t), t).toBeLessThanOrEqual(1);
        expect(t, t).not.toMatch(/\bis better\b/i);
        // A note that tells the user to tap or reads its legend out is a reading guide.
        expect(t, t).not.toMatch(/\b(pick|tap|select) (a|one|the)\b|filled dot|hollow dot|is green|is gold|is neutral/i);
      }
    });

    it(`${who}: the strokes-gained baseline still shows, and greens in regulation is a term that opens its definition`, () => {
      const { container } = show(review);
      const defs = [...container.querySelectorAll('.ch-rv-sg .ch-rv-sub')].map((e) => e.textContent);
      expect(defs.some((d) => /Tour baseline|the baseline/.test(d ?? ''))).toBe(true);
      const term = [...container.querySelectorAll('button.ch-term')].find((b) => b.textContent === 'greens');
      expect(term).toBeTruthy();
    });
  }

  it('keys the fairway and green marks and the putt columns with a legend row, not a sentence', () => {
    const { container } = show(PREVIEW_REVIEW);
    const legend = container.querySelector('.ch-rzlegend')!;
    expect([...legend.querySelectorAll('span')].map((s) => s.textContent)).toEqual(['Hit', 'Missed', 'Doesn’t apply']);
    expect(container.querySelectorAll('.ch-rzsplit .ch-rzkey')).toHaveLength(3);
  });
});
