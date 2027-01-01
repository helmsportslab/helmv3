import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
const native = vi.hoisted(() => ({ app: false }));
vi.mock('../../../lib/in-app-files', async (orig) => ({ ...(await orig<object>()), useChInApp: () => native.app }));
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
/** The phone layout, until the function it returns is called. */
const asPhone = () => {
  const was = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: !q.includes('reduced-motion'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as never;
  return () => {
    window.matchMedia = was;
  };
};
const key = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  native.app = false;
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

  it('there is no Print in the iPhone app, and none on a phone', () => {
    native.app = true;
    const { unmount } = render(page(<RoundReview review={PREVIEW_REVIEW} />));
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
    expect(key('Share card')).toBeInTheDocument();
    unmount();
    native.app = false;
    const back = asPhone();
    render(page(<RoundReview review={PREVIEW_REVIEW} />));
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
    back();
  });

  it('holes without a recorded total can still be kept, as before', () => {
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW, score: null, toPar: null }} />));
    expect(key('Share card').disabled).toBe(false);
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
  it('and once more each time the sheet is opened again after that failed too', async () => {
    await open(true);
    const user = userEvent.setup();
    await user.click(document.querySelector<HTMLElement>('[data-ctl="CTL-P011-078"]')!);
    await user.click(key('More'));
    await user.click(await screen.findByRole('menuitem', { name: 'Change round type' }));
    expect(router.refresh).toHaveBeenCalledTimes(2);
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

describe('a round with holes nobody saved', () => {
  const gap = { ...PREVIEW_REVIEW, holes: PREVIEW_REVIEW.holes.filter((h) => h.n !== 3 && h.n < 16), score: null, toPar: null };

  it('draws them on the card but opens only the ones it has, so the card below never shows another hole', async () => {
    const user = userEvent.setup();
    render(page(<RoundReview review={gap} />));
    expect(screen.getByRole('columnheader', { name: '16' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Hole 16\b/ })).toBeNull();
    await user.click(key('Hole 15'));
    expect(screen.getByRole('heading', { level: 2, name: 'Hole 15' })).toBeInTheDocument();
  });

  it('the arrow key moves the focus to the hole it picks, past the one that is missing', async () => {
    const user = userEvent.setup();
    render(page(<RoundReview review={gap} />));
    await user.click(key('Hole 2'));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('heading', { level: 2, name: 'Hole 4' })).toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement).toBe(key('Hole 4')));
  });
});

describe('the swipe between holes on iPhone', () => {
  const swipe = (moves: Array<[number, number]>, ms = 400) => {
    const back = asPhone();
    render(page(<RoundReview review={PREVIEW_REVIEW} />));
    const stage = document.querySelector<HTMLElement>('.ch-rv-stage')!;
    Object.defineProperty(stage.querySelector('.ch-rv-stage__in')!, 'offsetWidth', { value: 360 });
    const at = (type: string, x: number, y: number) => {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
      Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' }, isPrimary: { value: true }, timeStamp: { value: type === 'pointerdown' ? 0 : ms } });
      fireEvent(stage, e);
    };
    at('pointerdown', 300, 300);
    for (const [x, y] of moves) at('pointermove', 300 + x, 300 + y);
    const [x, y] = moves.at(-1)!;
    const during = document.querySelector<HTMLElement>('.ch-rv-stage__in')!.style.transform;
    at('pointerup', 300 + x, 300 + y);
    back();
    return during;
  };
  const title = () => screen.getByRole('heading', { level: 2, name: /^Hole \d+$/ }).textContent;

  it('a slanted start still follows the finger and changes the hole', () => {
    swipe([[-22, 10], [-120, 14]], 200);
    expect(title()).toBe('Hole 3');
  });
  it('a mostly downward start is the page’s scroll: the card never moves', () => {
    expect(swipe([[-9, 12], [-120, 14]], 200)).toBe('');
    expect(title()).toBe('Hole 2');
  });
  it('a twitch is no swipe', () => {
    swipe([[-12, 0]], 20);
    expect(title()).toBe('Hole 2');
  });
  it('never leaves the card out of its place', () => {
    swipe([[-22, 10], [-30, 12]], 900);
    expect(document.querySelector<HTMLElement>('.ch-rv-stage__in')!.style.transform).toBe('');
  });
});

describe('what the page holds while the rest arrives, and when the total is missing', () => {
  it('the switch under the line stands, off, until the other rounds here are known', async () => {
    let arrive: (h: null) => void = () => {};
    const history = new Promise<null>((ok) => (arrive = ok));
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW, history: undefined }} history={history as never} />));
    expect(document.querySelector('.ch-rv-waitview')!.hasAttribute('inert')).toBe(true);
    arrive(null);
    await vi.waitFor(() => expect(document.querySelector('.ch-rv-waitview')).toBeNull());
  });

  it('a round with putts but no recorded total still shows them', () => {
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW, holes: [], score: null, toPar: null, front: { score: null, toPar: null }, back: { score: null, toPar: null }, putts: 31 }} />));
    expect(within(screen.getByRole('region', { name: 'Totals' })).getByText('31')).toBeInTheDocument();
  });

  const total = { ...PREVIEW_REVIEW, holes: [], front: { score: null, toPar: null }, back: { score: null, toPar: null }, putts: null, fairways: null, greens: null } as ChRoundReview;

  it('a round posted as a total shows the tees it has and no row of dashes', () => {
    render(page(<RoundReview review={total} />));
    const card = screen.getByRole('region', { name: 'Totals' });
    expect(card).toHaveTextContent(PREVIEW_REVIEW.tee!);
    expect(card.querySelector('dl')).toBeNull();
    cleanup();
    render(page(<RoundReview review={{ ...total, tee: null, teeFacts: null }} />));
    expect(screen.queryByRole('region', { name: 'Totals' })).toBeNull();
  });

  it('its recap says who wrote it, not a count of holes it never had', () => {
    render(page(<RoundReview review={{ ...total, recap: 'A steady day.' }} />));
    expect(screen.getByRole('region', { name: 'Round recap' })).toHaveTextContent('Written by CoachHelm');
    expect(screen.getByRole('region', { name: 'Round recap' })).not.toHaveTextContent('hole');
  });
});

describe('a finger on the hole card', () => {
  const finger = () => {
    const back = asPhone();
    render(page(<RoundReview review={PREVIEW_REVIEW} />));
    const stage = document.querySelector<HTMLElement>('.ch-rv-stage')!;
    const card = stage.querySelector<HTMLElement>('.ch-rv-stage__in')!;
    Object.defineProperty(card, 'offsetWidth', { value: 360 });
    const at = (type: 'down' | 'move' | 'up', x: number, t: number) => {
      const e = new MouseEvent(`pointer${type}`, { bubbles: true, cancelable: true, clientX: x, clientY: 300 });
      Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' }, isPrimary: { value: true }, timeStamp: { value: t } });
      fireEvent(stage, e);
    };
    return { at, card, back };
  };
  const title = () => screen.getByRole('heading', { level: 2, name: /^Hole \d+$/ }).textContent;

  it('a slow pull with a flick at its end turns the hole', () => {
    const { at, back } = finger();
    at('down', 300, 1);
    at('move', 285, 500);
    at('move', 280, 960);
    at('move', 250, 1000);
    at('up', 240, 1010);
    back();
    expect(title()).toBe('Hole 3');
  });

  it('a hole pushed back the way it came stays, however far it had gone', () => {
    const { at, back } = finger();
    at('down', 340, 1);
    at('move', 200, 300);
    at('move', 130, 600);
    at('move', 160, 640);
    at('up', 170, 650);
    back();
    expect(title()).toBe('Hole 2');
  });

  it('touching a hole on its way back stops it there, and letting go sends it on', () => {
    const run = { playState: 'running', cancel: vi.fn() } as unknown as Animation;
    const animate = vi.fn(() => run);
    vi.stubGlobal('DOMMatrixReadOnly', class { m41: number; m42 = 0; constructor(t: string) { this.m41 = Number(/translateX\((-?[\d.]+)px/.exec(t)?.[1] ?? 0); } });
    const { at, card, back } = finger();
    card.animate = animate;
    at('down', 300, 1);
    at('move', 260, 400);
    at('up', 260, 900);
    expect(animate).toHaveBeenLastCalledWith([{ transform: 'translateX(-40px)' }, { transform: 'none' }], expect.anything());
    card.style.transform = 'translateX(-18px)'; // where the spring has got to
    at('down', 200, 950);
    expect(run.cancel).toHaveBeenCalled();
    expect(card.style.transform).toBe('translateX(-18px)');
    at('up', 200, 1000);
    expect(animate).toHaveBeenLastCalledWith([{ transform: 'translateX(-18px)' }, { transform: 'none' }], expect.anything());
    back();
    vi.unstubAllGlobals();
  });
});

describe('an iPad turned on its side, or a window made narrower', () => {
  /** A window whose width can change after the page is drawn. */
  const turning = () => {
    const was = window.matchMedia;
    let phone = false;
    const heard = new Set<() => void>();
    window.matchMedia = ((q: string) => ({ get matches() { return phone; }, media: q, addEventListener: (_: string, f: () => void) => heard.add(f), removeEventListener: (_: string, f: () => void) => heard.delete(f) })) as never;
    return {
      turn: () => act(() => { phone = !phone; heard.forEach((f) => f()); }),
      back: () => { window.matchMedia = was; },
    };
  };

  it('keeps a coach’s half-written note, and keeps it when a correction is asked for meanwhile', async () => {
    const { turn, back } = turning();
    const user = userEvent.setup();
    const { rerender } = render(page(<RoundReview review={PREVIEW_REVIEW_COACH} />));
    await user.click(document.querySelector<HTMLElement>('[data-ctl="CTL-P011-236"], [data-ctl="CTL-P011-012"]')!);
    const box = screen.getByRole<HTMLTextAreaElement>('textbox');
    await user.clear(box);
    await user.type(box, 'Half a thought');
    turn();
    expect(document.querySelector('.ch-rv.is-phone')).not.toBeNull();
    expect(screen.getByRole('textbox')).toBe(box);
    turn();
    rerender(page(<RoundReview review={{ ...PREVIEW_REVIEW_COACH, corrections: [{ id: 'c1', holeNumber: 7, status: 'waiting', scoreBefore: 5, scoreAfter: 6 }] as ChRoundReview['corrections'] }} />));
    expect(screen.getByRole('textbox')).toBe(box);
    expect(box.value).toBe('Half a thought');
    back();
  });

  it('keeps the player’s hole card, and so the correction open from it', () => {
    const { turn, back } = turning();
    render(page(<RoundReview review={{ ...PREVIEW_REVIEW, correctable: true }} typeEdit={edit()} />));
    const card = document.getElementById('ch-rz-card');
    const correct = document.querySelector('[data-ctl="CTL-P011-209"]');
    expect(correct).not.toBeNull();
    turn();
    expect(document.getElementById('ch-rz-card')).toBe(card);
    expect(document.querySelector('[data-ctl="CTL-P011-209"]')).toBe(correct);
    turn();
    expect(document.getElementById('ch-rz-card')).toBe(card);
    back();
  });
});
