// F-27 (audit 2026-11-19): the Team board's content-in moves only in answer to a person's choice. A station that changes with
// no one touching anything (restored as the page hydrates, a refresh) is drawn in place: under Reduce Motion that was a
// fade nobody asked for, and with motion on a rise on first paint.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { useContentIn, useRowFlip } from '../team-motion';

const animate = vi.fn();
let orig: typeof HTMLElement.prototype.animate;
beforeEach(() => {
  orig = HTMLElement.prototype.animate;
  animate.mockClear();
  (HTMLElement.prototype as unknown as { animate: typeof animate }).animate = animate;
});
afterEach(() => {
  HTMLElement.prototype.animate = orig;
  vi.useRealTimers();
});

function Card({ k }: { k: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useContentIn(ref, k, '.ch');
  return (
    <div ref={ref}>
      <div className="ch">{k}</div>
    </div>
  );
}

describe('useContentIn', () => {
  it('draws a change nobody asked for in place', () => {
    const { rerender } = render(<Card k="approach" />);
    rerender(<Card k="putting" />);
    expect(animate).not.toHaveBeenCalled();
  });

  it('rises in when the change answers a tap', () => {
    const { rerender } = render(<Card k="approach" />);
    fireEvent.pointerDown(window);
    rerender(<Card k="putting" />);
    expect(animate).toHaveBeenCalledTimes(1);
  });
});

/** Rows with a place in their list (`offsetTop`) and a place on the screen that the page's scroll moves. */
function Rows({ order }: { order: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useRowFlip(ref, order.join());
  return (
    <div ref={ref}>
      {order.map((id) => (
        <button key={id} type="button" className="br" data-p={id}>
          {id}
        </button>
      ))}
    </div>
  );
}

describe('CH-C39 useRowFlip', () => {
  const ROW = 50;
  let scrolled = 0;
  const indexOf = (el: HTMLElement) => [...(el.parentElement?.children ?? [])].indexOf(el);
  beforeEach(() => {
    scrolled = 0;
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return indexOf(this) * ROW;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: indexOf(this) * ROW - scrolled } as DOMRect;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('after a scroll, a row that kept its place doesn’t move', () => {
    const { rerender } = render(<Rows order={['a', 'b', 'c']} />);
    scrolled = 400;
    fireEvent.pointerDown(window);
    rerender(<Rows order={['a', 'c', 'b']} />);
    // a kept its place; only b and c traded.
    expect(animate).toHaveBeenCalledTimes(2);
    const moves = animate.mock.calls.map(([frames]) => JSON.stringify(frames)).join();
    expect(moves).toContain(`${ROW}px`);
    expect(moves).not.toContain('400');
    expect(moves).not.toContain('450');
  });
});
