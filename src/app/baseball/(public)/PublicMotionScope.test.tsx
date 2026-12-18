/**
 * PublicMotionScope.tsx tests — deliberately NOT mocking framer-motion (unlike
 * Reveal.test.tsx / HoverReveal.test.tsx), because the bug this file guards
 * against IS framer-motion's real `m`-without-`LazyMotion` behavior, and a
 * `vi.mock('motion/react', ...)` Proxy would render everything visible
 * regardless, masking the exact regression a mock would hide.
 *
 * Both assertions exercise the REAL Masthead atom + REAL framer-motion:
 *  1. Without any LazyMotion ancestor, its `inkSettles` hidden variant
 *     (`opacity: 0`) never transitions — the name stays invisible forever.
 *     This reproduces the bug that shipped on `team/[id]`, `player/[id]`
 *     (via PlayerProfileClient) before this fix.
 *  2. Wrapped in `<PublicMotionScope>`, the same atom's opacity measurably
 *     moves off its hidden value once the async `loadFeatures` bundle
 *     resolves and the entrance transition starts — proving the fix actually
 *     re-enables the animation feature, not just that the component renders
 *     text into the DOM (which a hidden opacity never removes, so a plain
 *     `getByText` / `toBeInTheDocument` assertion would pass in both the
 *     broken and fixed cases and catch nothing).
 *
 * The assertions read the inline opacity as a number, not jest-dom's
 * `toBeVisible()`. Motion 15 mounts a hidden variant at `opacity: 0.001`
 * (painted, but nobody can see it) where Motion 14 wrote `0`, and
 * `toBeVisible()` only treats exactly `0` as hidden: it would call the stuck
 * name visible and pass the fix cases before anything had moved.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Masthead } from '@/components/baseball/living-annual/Masthead';
import { PublicMotionScope } from './PublicMotionScope';
import PublicLayout from './layout';

/** The most a hidden variant shows: 0 on Motion 14, 0.001 on Motion 15. */
const HIDDEN_AT_MOST = 0.001;
/** The inline opacity Motion wrote; none at all means nothing is holding the element back. */
const opacityOf = (el: HTMLElement) => (el.style.opacity === '' ? 1 : Number(el.style.opacity));

describe('PublicMotionScope', () => {
  it('regression: an `m`-based Living Annual atom with no LazyMotion ancestor stays frozen invisible', () => {
    render(<Masthead given="Ghost" surname="Player" />);
    const surname = screen.getByText('Player');
    // Real (unmocked) framer-motion: `initial="hidden"` is applied as an
    // inline style synchronously on mount even with no LazyMotion ancestor —
    // it just never animates to `visible` without one, so the name sits at
    // its hidden opacity, which no visitor can see.
    expect(opacityOf(surname)).toBeLessThanOrEqual(HIDDEN_AT_MOST);
  });

  it('fix: the same atom becomes visible once wrapped in PublicMotionScope', async () => {
    render(
      <PublicMotionScope>
        <Masthead given="Real" surname="Recruit" />
      </PublicMotionScope>,
    );
    const surname = screen.getByText('Recruit');
    await waitFor(() => expect(opacityOf(surname)).toBeGreaterThan(HIDDEN_AT_MOST));
  });

  it('the (public) route layout mounts PublicMotionScope around its children', async () => {
    render(<PublicLayout>{<Masthead given="Layout" surname="Check" />}</PublicLayout>);
    const surname = screen.getByText('Check');
    await waitFor(() => expect(opacityOf(surname)).toBeGreaterThan(HIDDEN_AT_MOST));
  });
});
