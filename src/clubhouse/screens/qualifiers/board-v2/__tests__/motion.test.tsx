import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import { QualifierDetail } from '../../QualifierDetail';
import { RANK_CHIP_MS, rankMovers } from '../../rank-slide';
import { CH_QUALIFIER_BOARD as M } from '../../../../lib/motion';
import { cardTops, movesOf, newRounds, playMoves } from '../motion';
import { drawnOffset } from '../../../../lib/drawn-offset';
import { DETAIL_INDEX, previewDetail } from '../../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const REDUCE = '(prefers-reduced-motion: reduce)';
const real = window.matchMedia;
let reduce = false;

type Call = { el: Element; frames: Keyframe[]; opts: KeyframeAnimationOptions };
let calls: Call[] = [];
const ROW = 72;
const realRect = HTMLElement.prototype.getBoundingClientRect;
const proto = Element.prototype as Element & { animate?: unknown; getAnimations?: unknown };
const realAnimate = proto.animate;
const realGetAnimations = proto.getAnimations;

beforeEach(() => {
  reduce = false;
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE || (q === REDUCE && reduce) })) as typeof window.matchMedia;
  calls = [];
  proto.animate = function (this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
    calls.push({ el: this, frames, opts });
    return { cancel: () => {} } as unknown as Animation;
  };
  proto.getAnimations = () => [];
  // Layout for the FLIP: each card sits one row below the one before it, in the order drawn.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const all = [...document.querySelectorAll('[data-rank-id]')];
    const i = all.indexOf(this);
    return { top: i < 0 ? 0 : i * ROW, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };
});
afterEach(() => {
  window.matchMedia = real;
  HTMLElement.prototype.getBoundingClientRect = realRect;
  proto.animate = realAnimate;
  proto.getAnimations = realGetAnimations;
  cleanup();
});

const wrap = (node: ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const writes = () => ({ create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(async () => ({ success: true })), setStatus: vi.fn(async () => ({ success: true })), courses: vi.fn(async () => []), tees: vi.fn(async () => []) });
const live = () => previewDetail(DETAIL_INDEX.live!, 'coach');
const after = () => previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', true);
const v2Calls = () => calls.filter((c) => c.el.closest('.ch-qfm') && (c.el.closest('.ch-qv2-board, .ch-qv2-head') || c.el.matches('[data-qv2-ring]')));

describe('movesOf and newRounds (MOTION.md, new round)', () => {
  it('a climber lifts, a faller slides, a newly scored card enters; still rows and sub-pixel moves hold', () => {
    const before = new Map([
      ['a', 0],
      ['b', 72],
      ['c', 144],
      ['d', 216],
    ]);
    const now = new Map([
      ['c', 0],
      ['a', 72],
      ['b', 144],
      ['d', 216.5],
      ['e', 288],
    ]);
    const moves = movesOf(before, now, new Map([['c', 2], ['d', -1], ['z', 3]]), new Set(['e']));
    expect(moves).toEqual([
      { id: 'c', dy: 144, kind: 'lift' },
      // The two it passed make room in step; d, moved half a pixel, holds still.
      { id: 'a', dy: -72, kind: 'slide' },
      { id: 'b', dy: -72, kind: 'slide' },
      { id: 'e', dy: 0, kind: 'enter' },
    ]);
    expect(movesOf(before, new Map([['a', 144]]), new Map([['a', -2]]), new Set())).toEqual([{ id: 'a', dy: -144, kind: 'slide' }]);
  });

  it('a second update half way: a moving card goes on from where it is drawn, a mover or not; one already on its way to the same place is left alone', () => {
    const before = new Map([['a', 0], ['b', 72], ['c', 144], ['d', 216]]);
    const now = new Map([['b', 0], ['a', 72], ['c', 216], ['d', 216]]);
    const drawn = new Map([['b', { y: 40, scale: 1.02 }], ['c', { y: -30, scale: 1 }], ['d', { y: 12, scale: 1 }]]);
    expect(movesOf(before, now, new Map([['b', 1]]), new Set(), drawn)).toEqual([
      { id: 'b', dy: 112, kind: 'lift', from: 1.02 },
      // a, passed for the first time, makes room; c goes on; d is on its way to the same place.
      { id: 'a', dy: -72, kind: 'slide' },
      { id: 'c', dy: -102, kind: 'slide', from: 1 },
    ]);
  });

  it('cardTops gives the layout place of a card in motion and its drawn offset apart; playMoves starts it at once, from there', () => {
    const root = document.createElement('div');
    root.innerHTML = '<li data-rank-id="a" style="transform: matrix(1.02, 0, 0, 1.02, 0, 40)"></li><li data-rank-id="b"></li>';
    document.body.append(root);
    const [a, b] = [...root.children];
    expect(drawnOffset(a!)).toEqual({ y: 40, scale: 1.02 });
    expect(drawnOffset(b!)).toEqual({ y: 0, scale: 1 });
    const { tops, drawn } = cardTops(root);
    expect(tops.get('a')).toBe(-40);
    expect([...drawn]).toEqual([['a', { y: 40, scale: 1.02 }]]);
    playMoves(root, [{ id: 'a', dy: 112, kind: 'lift', from: 1.02 }]);
    const first = calls.find((c) => c.el === a)!;
    expect(first.frames[0]!.transform).toBe('translateY(112px) scale(1.02)');
    expect(first.opts.delay).toBe(0);
    root.remove();
  });

  it('a new card rises straight into its place, never past it', () => {
    const root = document.createElement('div');
    root.innerHTML = '<li data-rank-id="a"></li>';
    document.body.append(root);
    playMoves(root, [{ id: 'a', dy: 0, kind: 'enter' }]);
    const ys = calls.find((c) => c.el === root.firstElementChild)!.frames.flatMap((f) => [...String(f.transform ?? '').matchAll(/translateY\((-?[\d.]+)px\)/g)].map((m) => Number(m[1])));
    expect(ys).toEqual([M.enterRisePx]);
    root.remove();
  });

  it('newRounds: the rounds filled now that were not before', () => {
    const before = new Map([['a', new Set([1])]]);
    const now = new Map([
      ['a', new Set([1, 2])],
      ['b', new Set([1])],
    ]);
    expect(newRounds(before, now)).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('playMoves: a lift scales at the lift point and fades the lift shadow in and out; a slide runs later, without lift', () => {
    const root = document.createElement('div');
    root.innerHTML = '<li data-rank-id="a"><span class="ch-qv2-lift"></span></li><li data-rank-id="b"><span class="ch-qv2-lift"></span></li>';
    document.body.append(root);
    playMoves(root, [
      { id: 'a', dy: 144, kind: 'lift' },
      { id: 'b', dy: -72, kind: 'slide' },
    ]);
    const a = calls.filter((c) => c.el === root.querySelector('[data-rank-id="a"]'));
    expect(a).toHaveLength(1);
    expect(a[0]!.frames[1]!.transform).toContain(`scale(${M.liftScale})`);
    // Over the cards it passes, the whole way.
    expect(a[0]!.frames.map((f) => f.zIndex)).toEqual([1, 1, 1]);
    expect(a[0]!.opts).toMatchObject({ duration: M.liftMs, delay: M.moveStartMs, fill: 'backwards' });
    expect(calls.filter((c) => c.el === root.querySelector('[data-rank-id="a"] .ch-qv2-lift')).map((c) => c.frames.map((f) => f.opacity))).toEqual([[0, 1, 0]]);
    const b = calls.filter((c) => c.el === root.querySelector('[data-rank-id="b"]'));
    expect(b[0]!.opts).toMatchObject({ duration: M.slideMs, delay: M.moveStartMs + M.slideLagMs });
    expect(String(b[0]!.frames[0]!.transform)).toBe('translateY(-72px)');
    expect(calls.filter((c) => c.el === root.querySelector('[data-rank-id="b"] .ch-qv2-lift'))).toHaveLength(0);
    root.remove();
  });
});

describe('board v2 first paint (owner, 2026-12-17: the board appears all at once)', () => {
  it('draws whole and final on the first frame: no animation runs on a board the client drew, and again on a second visit', () => {
    const first = wrap(<QualifierDetail data={live()} writes={writes()} live={false} boardV2 />);
    expect(v2Calls()).toHaveLength(0);
    expect(document.querySelectorAll('.ch-qv2-card').length).toBe(live().board!.rows.length);
    first.unmount();
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} boardV2 />);
    expect(v2Calls()).toHaveLength(0);
  });

  it('reduced motion: nothing runs, values and order are final', () => {
    reduce = true;
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} boardV2 />);
    expect(v2Calls()).toHaveLength(0);
    expect(document.querySelectorAll('.ch-qv2-card').length).toBe(live().board!.rows.length);
  });

  it('flag off: none of the board v2 motion runs', () => {
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} />);
    expect(calls.filter((c) => c.el.closest('.ch-qv2-board, .ch-qv2-head'))).toHaveLength(0);
  });
});

describe('board v2 new round while open (MOTION.md, steps 3 to 7)', () => {
  const settle = () => new Promise((r) => setTimeout(r, 350));

  it('a re-read that moved the board: climbers lift from their old slot, fallers slide, the new round dots pop and the cards flash; the ring fills from where it was', async () => {
    const view = wrap(<QualifierDetail data={live()} writes={writes()} live={false} boardV2 />);
    const was = [...document.querySelectorAll<HTMLElement>('[data-rank-id]')].map((el) => el.dataset.rankId!);
    // Past useRankSlide's scroll-quiet window.
    await act(settle);
    calls = [];
    const next = after();
    view.rerender(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <QualifierDetail data={next} writes={writes()} live={false} boardV2 />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    const now = [...document.querySelectorAll<HTMLElement>('[data-rank-id]')].map((el) => el.dataset.rankId!);
    expect(now).not.toEqual(was);
    const moves = calls.filter((c) => c.el.matches('[data-rank-id]'));
    // Every card whose place changed is on its way: none jumps under a climber.
    expect(moves).toHaveLength(now.filter((id, i) => was.indexOf(id) !== i).length);
    const movers = rankMovers(was, now);
    for (const m of moves) {
      const id = (m.el as HTMLElement).dataset.rankId!;
      const dy = (was.indexOf(id) - now.indexOf(id)) * ROW;
      expect(String(m.frames[0]!.transform)).toBe(`translateY(${dy}px)`);
      // A climber lifts (it scales at the lift point); a faller, or a card that makes room, is a plain slide.
      expect(m.frames.length).toBe((movers.get(id) ?? 0) > 0 ? 3 : 2);
    }
    // Ava, Eli and Jonah posted round 3: each card's third dot pops and its tint flashes once.
    const pops = calls.filter((c) => c.el.matches('.ch-qv2-dots i[data-n="3"]'));
    const flashes = calls.filter((c) => c.el.matches('.ch-qv2-wash'));
    expect(pops).toHaveLength(3);
    expect(flashes).toHaveLength(3);
    expect(flashes[0]!.opts).toMatchObject({ duration: M.flashMs, delay: M.popStartMs });
    const ring = calls.filter((c) => c.el.matches('[data-qv2-ring]'));
    expect(ring).toHaveLength(1);
    expect(ring[0]!.frames.map((f) => f.strokeDashoffset)).toHaveLength(2);
    expect(ring[0]!.frames[0]!.strokeDashoffset).not.toBe(ring[0]!.frames[1]!.strokeDashoffset);
  });

  it('reduced motion: nothing moves, but the moved cards keep their rank chip and then a quiet chip for the visit', async () => {
    reduce = true;
    const view = wrap(<QualifierDetail data={live()} writes={writes()} live={false} boardV2 />);
    await act(settle);
    view.rerender(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <QualifierDetail data={after()} writes={writes()} live={false} boardV2 />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    expect(v2Calls()).toHaveLength(0);
    const chips = document.querySelectorAll('.ch-qv2-board .ch-qf-rankchip');
    expect(chips.length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.ch-qv2-qchip')).toHaveLength(0);
    await act(() => new Promise((r) => setTimeout(r, RANK_CHIP_MS + 100)));
    expect(document.querySelectorAll('.ch-qv2-board .ch-qf-rankchip')).toHaveLength(0);
    expect(document.querySelectorAll('.ch-qv2-qchip')).toHaveLength(chips.length);
  });
});
