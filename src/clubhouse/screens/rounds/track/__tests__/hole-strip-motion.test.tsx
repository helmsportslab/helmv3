/**
 * MO-2 (owner pick, 2026-12-03): holing out, the score settles into the hole's cell (its mark scales 0.8 to 1 over the
 * release beat on the iOS curve) and the lit plate slides on to the next hole in play order over the base beat on the
 * iOS curve. A wrap in play order or a tap back fades the plate in where it lands instead of sweeping it backwards.
 * Reduce Motion: the plate fades and the score fades in, nothing slides or scales. First paint moves nothing.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundHole } from '@/lib/types/golf';
import { TrackStrip } from '../parts';

type Played = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let played: Played[] = [];
let origAnimate: typeof HTMLElement.prototype.animate | undefined;
let reduce = false;
const IOS = 'cubic-bezier(0.29, 0.51, 0.03, 1)';

beforeEach(() => {
  played = [];
  reduce = false;
  origAnimate = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    played.push({ el: this, keyframes, options });
    return { currentTime: 0, playState: 'running', cancel: vi.fn(), finished: new Promise(() => {}) } as unknown as Animation;
  } as never;
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList,
  );
  // Each chip stands 44 px after the one before it in the strip.
  const chipIndex = (el: HTMLElement) => (el.classList.contains('ch-rt-strip__h') ? [...el.parentElement!.children].indexOf(el) : 0);
  for (const [prop, read] of [
    ['offsetLeft', (el: HTMLElement) => chipIndex(el) * 44],
    ['offsetTop', () => 0],
    ['offsetWidth', () => 44],
    ['offsetHeight', () => 44],
  ] as const) {
    Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return read(this); } });
  }
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  HTMLElement.prototype.animate = origAnimate!;
});

const holes = (scored: number, total = 18): RoundHole[] => Array.from({ length: total }, (_, i) => ({ number: i + 1, par: 4, yardage: 400, score: i < scored ? 4 : null }));
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));
const plateMoves = () => played.filter((p) => p.el.classList.contains('ch-rt-strip__plate'));
const markMoves = () => played.filter((p) => p.el.classList.contains('ch-score'));

const { pop } = vi.hoisted(() => ({ pop: vi.fn() }));
vi.mock('motion/react', async (original) => ({ ...(await original<typeof import('motion/react')>()), animate: pop }));

describe('holing out on the strip', () => {
  it('first paint moves nothing, a resumed round included', async () => {
    render(<TrackStrip holes={holes(10)} current={10} onJump={() => {}} />);
    await settle();
    expect(played).toEqual([]);
  });

  it('the plate slides one hole on over the base beat on the iOS curve, transform and clip only', async () => {
    const { rerender } = render(<TrackStrip holes={holes(10)} current={10} onJump={() => {}} />);
    await settle();
    rerender(<TrackStrip holes={holes(11)} current={11} onJump={() => {}} />);
    const [move] = plateMoves();
    expect(move).toBeDefined();
    expect(move!.options.duration).toBe(300);
    expect(move!.options.easing).toBe(IOS);
    expect(move!.keyframes[0]!.transform).toBe('translate(-44px, 0px)');
    expect(move!.keyframes.at(-1)!.transform).toBe('none');
    expect(move!.keyframes.flatMap((k) => Object.keys(k)).every((p) => p === 'transform' || p === 'clipPath')).toBe(true);
    // The plate is in the new current chip, inside the scroller, and hidden from assistive tech.
    const plate = document.querySelectorAll('.ch-rt-strip__plate');
    expect(plate).toHaveLength(1);
    expect(plate[0]!.parentElement!.getAttribute('aria-label')).toBe('Hole 12, current');
    expect(plate[0]!.getAttribute('aria-hidden')).toBe('true');
  });

  it('a saved score rolls its digit up over the standard beat, then its ring or square fades in (RD-011)', async () => {
    const { rerender } = render(<TrackStrip holes={holes(10)} current={10} onJump={() => {}} />);
    await settle();
    rerender(<TrackStrip holes={holes(11)} current={11} onJump={() => {}} />);
    const figure = played.find((p) => p.el.classList.contains('ch-rt-strip__n'))!;
    expect(figure.el.textContent).toBe('4');
    expect(figure.keyframes).toEqual([{ transform: 'translateY(100%)' }, { transform: 'none' }]);
    expect(figure.options).toMatchObject({ duration: 525, easing: IOS });
    const marks = markMoves();
    expect(marks).toHaveLength(1);
    expect(marks[0]!.keyframes).toEqual([{ offset: 0, backgroundColor: 'transparent', boxShadow: 'none' }]);
    expect(marks[0]!.options).toMatchObject({ delay: 525, duration: 300, easing: IOS, fill: 'backwards' });
  });

  it('a birdie pops on the celebrate spring, the one mark that overshoots (RD-011)', async () => {
    const { rerender } = render(<TrackStrip holes={holes(10)} current={10} onJump={() => {}} />);
    await settle();
    const under = holes(11).map((h, i) => (i === 10 ? { ...h, score: h.par - 1 } : h));
    rerender(<TrackStrip holes={under} current={11} onJump={() => {}} />);
    expect(pop).toHaveBeenCalledTimes(1);
    expect(pop.mock.calls[0]![2]).toEqual({ type: 'spring', duration: 0.5, bounce: 0.3 });
  });

  it('a wrap in play order (18 to 1 on a shotgun start) fades the plate in where it lands, never sweeping back', async () => {
    const start = 6;
    const card = (n: number) => holes(18).map((h, i) => ({ ...h, score: i >= start - 1 ? h.score : i < n ? 4 : null }));
    const { rerender } = render(<TrackStrip holes={card(0)} current={17} startHole={start} onJump={() => {}} />);
    await settle();
    rerender(<TrackStrip holes={card(0)} current={0} startHole={start} onJump={() => {}} />);
    const [move] = plateMoves();
    expect(move!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(move!.options.duration).toBe(180);
  });

  it('a tap back to an earlier hole fades too', async () => {
    const { rerender } = render(<TrackStrip holes={holes(10)} current={10} onJump={() => {}} />);
    await settle();
    rerender(<TrackStrip holes={holes(10)} current={3} onJump={() => {}} />);
    const [move] = plateMoves();
    expect(move!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });

  it('Reduce Motion: the plate fades and the score fades in over the quick beat; nothing slides or scales', async () => {
    reduce = true;
    const { rerender } = render(<TrackStrip holes={holes(10)} current={10} onJump={() => {}} />);
    await settle();
    rerender(<TrackStrip holes={holes(11)} current={11} onJump={() => {}} />);
    expect(plateMoves()[0]!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(markMoves()[0]!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(markMoves()[0]!.options.duration).toBe(180);
  });
});
