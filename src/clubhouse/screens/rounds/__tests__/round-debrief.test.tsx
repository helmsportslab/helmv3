import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CoachHelm chs-30 on the round review: with a debrief (the player's own round) it stands where the recap stood, its lines in
 * order, with Why? to the read on the player's Deep dive; without one (a coach's view) the review draws its recap.
 */

const mocks = vi.hoisted(() => ({ generateRoundRecap: vi.fn() }));
vi.mock('@/app/golf/actions/round-recap', () => ({ generateRoundRecap: (...args: unknown[]) => mocks.generateRoundRecap(...args) }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/rounds/x' }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('../../../shell/phone-chrome', () => ({ PhoneTop: () => null, usePhoneTabsHidden: () => {}, usePhoneImmersive: () => {} }));

import type { ChRoundReview } from '../../../data/round-review-shape';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_DEBRIEF, PREVIEW_REVIEW_DEBRIEF_THIN } from '../../../preview/fixtures-round-review';
import { RoundReview } from '../RoundReview';
import { ToastProvider } from '../../../ui/Toast';
import '../../../__tests__/dialog-polyfill';
import { unsignedTones } from '../../../__tests__/_tone-sign';

const showNode = (node: React.ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        {node}
      </ToastProvider>
    </LazyMotion>,
  );
const show = (r: ChRoundReview) => showNode(<RoundReview review={r} />);

beforeEach(() => mocks.generateRoundRecap.mockReset().mockResolvedValue({ recap: 'Written now.' }));

describe('CoachHelm 30-second debrief (chs-30)', () => {
  it('stands where the recap stood: moved, the read and what the round did to it, the facts, the next step, Why?', () => {
    show(PREVIEW_REVIEW_DEBRIEF);
    const box = screen.getByRole('region', { name: 'Round debrief' });
    const terms = within(box)
      .getAllByRole('term')
      .map((t) => t.textContent);
    expect(terms).toEqual(['Moved', 'Your read', 'The round', 'Next']);
    // Visual pass 2026-10-28: the moved figure says which way in a word (H13).
    expect(box).toHaveTextContent('15 of 18 greens, better than usual. Your average over your last 12 rounds: 53% of greens (83% today).');
    expect(box).toHaveTextContent('Par 5 scoring Par 5s today: 6.0 a hole, against 5.6 in the read. This round moves it the wrong way; one round does not decide it.');
    expect(box).toHaveTextContent('No doubles or worse; a three-putt on hole 2.');
    expect(box).toHaveTextContent('Wedge ladder · 15 min');
    expect(within(box).getByRole('link', { name: 'Why?' })).toHaveAttribute('href', '/golf/dashboard/coachhelm?view=deep-dive&insight=preview-read-par5');
    expect(screen.queryByRole('region', { name: 'Round recap' })).toBeNull();
    // The player's notes stay beside it.
    expect(screen.getByText(PREVIEW_REVIEW.notes as string)).toBeInTheDocument();
  });

  it('drops every line it has no data for, and Why? with no read', () => {
    show(PREVIEW_REVIEW_DEBRIEF_THIN);
    const box = screen.getByRole('region', { name: 'Round debrief' });
    expect(within(box).getAllByRole('term').map((t) => t.textContent)).toEqual(['The round']);
    expect(within(box).queryByRole('link', { name: 'Why?' })).toBeNull();
  });

  it('asks for no recap while the debrief stands in its place', () => {
    show({ ...PREVIEW_REVIEW_DEBRIEF, recap: null, recapPending: true });
    expect(mocks.generateRoundRecap).not.toHaveBeenCalled();
  });

  describe('RND-C28: the debrief arrives after the review', () => {
    const pendingReview = { ...PREVIEW_REVIEW, recap: null, recapPending: true };
    const later = (debrief: PromiseLike<unknown>) => showNode(<RoundReview review={pendingReview} debrief={debrief as never} />);

    it('a debrief that never finishes leaves the score and the card on screen, and asks for no recap', () => {
      later(new Promise(() => {}));
      expect(document.querySelector('.ch-rv-hero__s b')!.textContent).toBe('74');
      expect(screen.getByTestId('debrief-pending')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Round debrief' })).toBeNull();
      expect(mocks.generateRoundRecap).not.toHaveBeenCalled();
    });

    it('takes the waiting place when it lands, still with no recap asked for', async () => {
      later(Promise.resolve(PREVIEW_REVIEW_DEBRIEF.debrief));
      expect(await screen.findByRole('region', { name: 'Round debrief' })).toBeInTheDocument();
      expect(screen.queryByTestId('debrief-pending')).toBeNull();
      expect(mocks.generateRoundRecap).not.toHaveBeenCalled();
    });

    it.each([['nothing to say', () => Promise.resolve(null)], ['a stream cut off', () => Promise.reject(new Error('cut'))]])('with %s the recap is asked for then, once', async (_name, debrief) => {
      later(debrief());
      await waitFor(() => expect(mocks.generateRoundRecap).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId('debrief-pending')).toBeNull();
    });
  });

  it('without a debrief (flag off, a coach, nothing to say) the review keeps its recap as before', () => {
    show(PREVIEW_REVIEW);
    expect(screen.queryByRole('region', { name: 'Round debrief' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Round recap' })).toHaveTextContent('Written by CoachHelm');
  });
});

describe('the debrief’s toned figures (row 48, CONS-20)', () => {
  it('the moved number is painted with the gain and loss tones, never the old good and bad words', () => {
    show(PREVIEW_REVIEW_DEBRIEF);
    const box = screen.getByRole('region', { name: 'Round debrief' });
    expect(box.querySelector('.is-good, .is-bad')).toBeNull();
    // Visual pass 2026-10-28: the moved figure carries the word that says which way (H13), inside the toned figure.
    expect(box.querySelector('b.ch-num.is-gain')?.textContent).toBe('15 of 18 greens, better than usual.');
  });

  it('a toned figure in the review carries a sign or a word; the debrief’s moved number now says which way: may only fall', () => {
    show(PREVIEW_REVIEW_DEBRIEF);
    const box = screen.getByRole('region', { name: 'Round debrief' });
    // Fell to none on 2026-10-28 (visual pass): "15 of 18 greens, better than usual."
    expect(unsignedTones(box)).toEqual([]);
  });
});
