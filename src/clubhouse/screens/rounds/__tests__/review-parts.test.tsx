import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'motion/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/** The round detail page's own parts (Rounds redesign, Part 3): its keys, its failed pages, a back nine, and the shots' rows. */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/app/golf/actions/round-type', () => ({ updateRoundType: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/rounds/x', useSearchParams: () => new URLSearchParams() }));

import type { ChReviewShot, ChReviewTypeEdit, ChRoundReview } from '../../../data/round-review-shape';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_COACH, PREVIEW_REVIEW_NO_HOLES, PREVIEW_REVIEW_TOTAL_ONLY } from '../../../preview/fixtures-round-review';
import { ToastProvider } from '../../../ui/Toast';
import { shotRows } from '../HoleCard';
import { ReviewLoadFailed } from '../ReviewLoadFailed';
import { RoundReview } from '../RoundReview';

const page = (node: ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);
const edit = (readFailed = false): ChReviewTypeEdit => ({ viewer: 'player', current: { type: 'practice', qualifierId: null, roundNumber: null }, options: { readFailed, qualifiers: [] } });
const key = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('the masthead’s keys', () => {
  it('Print prints this page, and Share card opens the picture', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(page(<RoundReview review={PREVIEW_REVIEW} />));
    await user.click(key('Print'));
    expect(print).toHaveBeenCalledTimes(1);
    await user.click(key('Share card'));
    expect(await screen.findByRole('switch', { name: 'Strokes gained' })).toBeInTheDocument();
    print.mockRestore();
  });

  it.each([
    ['the holes didn’t load', PREVIEW_REVIEW_NO_HOLES],
    ['there is no score', { ...PREVIEW_REVIEW, score: null, toPar: null, holes: [] }],
  ] as Array<[string, ChRoundReview]>)('stand in place, off, when %s: half a card is not the round’s card', (_, review) => {
    render(page(<RoundReview review={review} />));
    expect(key('Print').disabled).toBe(true);
    expect(key('Share card').disabled).toBe(true);
  });

  it('a round posted as a total can still be kept', () => {
    render(page(<RoundReview review={PREVIEW_REVIEW_TOTAL_ONLY} />));
    expect(key('Share card').disabled).toBe(false);
  });

  it('More holds Print, Share card and Change round type, for whoever may change it', async () => {
    const user = userEvent.setup();
    render(page(<RoundReview review={PREVIEW_REVIEW} typeEdit={edit()} />));
    await user.click(key('More'));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Print', 'Share card', 'Change round type']);
  });
});

describe('W36: a qualifier list that failed to load', () => {
  const open = async (readFailed: boolean) => {
    const user = userEvent.setup();
    render(<StrictMode>{page(<RoundReview review={PREVIEW_REVIEW} typeEdit={edit(readFailed)} />)}</StrictMode>);
    await user.click(key('More'));
    await user.click(await screen.findByRole('menuitem', { name: 'Change round type' }));
  };
  it('is asked for once more when the sheet opens', async () => {
    expect(router.refresh).not.toHaveBeenCalled();
    await open(true);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
  it('one that loaded is not asked for again', async () => {
    await open(false);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe('a back nine reads 10 to 18 everywhere on the page', () => {
  it('the hole’s card, the holes over par and the scorecard say 11 for the round’s second hole', () => {
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW, holes: PREVIEW_REVIEW.holes.slice(0, 9), holesPlayed: 9, nineStart: 10 }} />));
    // Hole 2 of the round is the first over par.
    expect(screen.getByRole('heading', { level: 2, name: 'Hole 11' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Holes over par' })).getAllByRole('button')[0]!.getAttribute('aria-label')).toMatch(/^Hole 11, /);
    expect(screen.getByRole('button', { name: 'Hole 18' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hole 2' })).toBeNull();
  });
});

describe('what a page says about its round when a part is missing', () => {
  it('two failed reads share one Try again, and each still says what is missing', async () => {
    const user = userEvent.setup();
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW_NO_HOLES, teeError: true }} />));
    expect(document.querySelector('[data-ch-code="CH-11204"]')).not.toBeNull();
    expect(document.querySelector('[data-ch-code="CH-11216"]')).not.toBeNull();
    const again = screen.getAllByRole('button', { name: /Try again/ });
    expect(again).toHaveLength(1);
    await user.click(again[0]!);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('the page that didn’t load keeps a title and a way back (I-19)', () => {
    render(page(<ReviewLoadFailed />));
    expect(screen.getByRole('heading', { level: 1, name: 'Round' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Back to / })).toBeInTheDocument();
  });
});

describe('React keys', () => {
  it('no two parts of the page share one, on a round whose hole can be corrected', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW, correctable: true }} typeEdit={edit()} />));
    render(page(<RoundReview review={PREVIEW_REVIEW_COACH} />));
    expect(errors.mock.calls.filter((c) => /same key|unique "key"/.test(String(c[0])))).toEqual([]);
    errors.mockRestore();
  });
});

describe('shotRows', () => {
  const shot = (over: Partial<ChReviewShot>): ChReviewShot => ({ ...PREVIEW_REVIEW.holes[1]!.shots[0]!, miss: null, read: null, penalty: false, ...over });
  const putt = (n: number, from: string) => shot({ n, kind: 'Putt', club: null, lie: 'green', from, to: null });

  it('folds the putts that finish the hole into one row, with each length', () => {
    const rows = shotRows([shot({ n: 1 }), putt(2, '24 ft'), putt(3, '3 ft')]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ mark: '2', words: '2 putts', more: '24 ft, then 3 ft', left: null });
  });

  it('a putt that is not among the last stays its own row, so no stroke is hidden', () => {
    const rows = shotRows([putt(1, '40 ft'), shot({ n: 2, kind: 'Chip' }), putt(3, '2 ft')]);
    expect(rows.map((r) => r.mark)).toEqual(['1', '2', '3']);
  });

  it('a penalty is a stroke added, not a shot', () => {
    expect(shotRows([shot({ n: 1 }), shot({ n: 2, kind: 'Penalty', penalty: true })])[1]).toMatchObject({ mark: '+1', words: 'Penalty stroke', penalty: true });
  });

  it('a hole with no shots has no rows', () => expect(shotRows([])).toEqual([]));
});
