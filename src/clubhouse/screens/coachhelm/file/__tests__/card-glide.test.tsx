import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewPlayerFile } from '../../../../preview/fixtures-coachhelm-player-file';
import { ToastProvider } from '../../../../ui/Toast';
import { PlayerFile } from '../PlayerFile';

/**
 * CH-C27: switching the player file between Coach view and the player's view brings a card in or takes one away. The
 * cards under it used to jump in one frame. jsdom lays nothing out, so each card is given a place here: 100px a card, in order.
 */

type Played = { el: HTMLElement; frames: Keyframe[]; cancelled: boolean; done: () => void };
let played: Played[] = [];
const ROOM = 100;

const cards = () => [...document.querySelectorAll<HTMLElement>('.dfile > .wrap-collapse, .ch-hf-flow > *')];
/** The height each card starts at: a card lifted out of the layout takes no room. */
const topOf = (el: Element) => {
  const at = cards().filter((c) => c === el || c.style.position !== 'absolute').indexOf(el as HTMLElement);
  return at < 0 ? 0 : at * ROOM;
};

const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);

const open = (lens: 'coach' | 'player') =>
  render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} initialLens={lens} />, { wrapper: Wrap });
const show = (lens: 'coach' | 'player') => fireEvent.click(document.querySelector(`[data-ch-lens="${lens}"]`)!);
/** What is still moving a card: its last slide that nothing stopped. */
const moving = (el: Element) => played.filter((p) => p.el === el && !p.cancelled).at(-1);
const slideFrom = (el: Element) => Number(/translateY\((-?[\d.]+)px\)/.exec(String(moving(el)?.frames[0]?.transform ?? ''))?.[1] ?? 0);

beforeEach(() => {
  played = [];
  Element.prototype.animate = function (this: HTMLElement, frames: Keyframe[]) {
    let done = () => {};
    const finished = new Promise<void>((r) => (done = r));
    const p: Played = { el: this, frames, cancelled: false, done };
    played.push(p);
    return { cancel: () => (p.cancelled = true), finished } as unknown as Animation;
  } as unknown as Element['animate'];
  Element.prototype.getAnimations = function (this: HTMLElement) {
    return played.filter((p) => p.el === this && !p.cancelled).map((p) => ({ cancel: () => (p.cancelled = true) }) as unknown as Animation);
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = topOf(this);
    return { top, bottom: top + ROOM, left: 0, right: 300, width: 300, height: ROOM, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return topOf(this);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the player file: cards move with one that comes or goes (CH-C27)', () => {
  it('a card that stays starts from where it stood and ends in its new place, so halfway it sits between the two', () => {
    open('coach');
    const before = new Map(cards().map((c) => [c, topOf(c)]));
    show('player');
    const stayed = cards().filter((c) => before.has(c) && !c.hasAttribute('data-leaving') && topOf(c) !== before.get(c));
    expect(stayed.length).toBeGreaterThan(1);
    for (const c of stayed) {
      expect(slideFrom(c)).toBe(before.get(c)! - topOf(c));
      expect(moving(c)!.frames.at(-1)!.transform).toBe('none');
    }
  });

  it('nothing but transform and opacity moves, and each card has one slide at a time', () => {
    open('coach');
    show('player');
    for (const c of cards()) {
      const live = played.filter((p) => p.el === c && !p.cancelled);
      expect(live.length).toBeLessThan(2);
      for (const f of live.flatMap((p) => p.frames)) expect(Object.keys(f).sort()).toEqual(['opacity', 'transform']);
    }
  });

  it('a leaving card gives up its room at once, fades where it stood, then is gone', async () => {
    open('coach');
    const plan = [...document.querySelectorAll<HTMLElement>('.ch-hf-flow > .wrap-collapse')][0]!;
    const stood = topOf(plan);
    show('player');
    expect(plan.style.position).toBe('absolute');
    expect(plan.style.top).toBe(`${stood}px`);
    expect(plan.getAttribute('aria-hidden')).toBe('true');
    expect(plan.hasAttribute('inert')).toBe(true);
    expect(moving(plan)!.frames.map((f) => f.opacity)).toEqual([1, 0]);
    act(() => moving(plan)!.done());
    await waitFor(() => expect(document.body.contains(plan)).toBe(false));
  });

  it('switched back mid-way, the card returns to the layout', () => {
    open('coach');
    const plan = [...document.querySelectorAll<HTMLElement>('.ch-hf-flow > .wrap-collapse')][0]!;
    show('player');
    show('coach');
    expect(document.body.contains(plan)).toBe(true);
    expect(plan.style.position).toBe('');
    expect(plan.hasAttribute('data-leaving')).toBe(false);
  });

  it('the first look at the file, and choosing the view already shown, move nothing', () => {
    open('coach');
    show('coach');
    expect(cards().filter(moving)).toEqual([]);
    expect(screen.queryByText(/Previewing/)).toBeNull();
  });
});
