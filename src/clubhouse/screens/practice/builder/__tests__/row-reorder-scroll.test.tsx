import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));

import { useRowReorder } from '../useRowReorder';

/** PRAC-C27: a list longer than the screen. Ten 100px rows in a 400px box that scrolls. */
const ROW = 100;
const BOX = 400;
const ids = Array.from({ length: 10 }, (_, i) => `r${i}`);

function List({ onMove }: { onMove: (id: string, to: number) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const r = useRowReorder({ listRef, onMove });
  return (
    <div data-testid="box" style={{ overflowY: 'auto' }}>
      <div ref={listRef}>
        {ids.map((id, i) => (
          <div key={id} data-row-id={id}>
            <button {...r.bind(id, i, 'grip')}>{id}</button>
          </div>
        ))}
      </div>
    </div>
  );
}

const at = (type: string, y: number) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 0, clientY: y, button: 0 });
  Object.defineProperties(e, { pointerId: { value: 1 } });
  return e;
};
let box: HTMLElement;
const setup = () => {
  const onMove = vi.fn();
  render(<List onMove={onMove} />);
  box = screen.getByTestId('box');
  let top = 0;
  Object.defineProperty(box, 'scrollTop', { get: () => top, set: (v: number) => (top = Math.max(0, Math.min(ids.length * ROW - BOX, v))) });
  return onMove;
};
const frames = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('dragging a row past the edge of the screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const i = ids.indexOf((this as HTMLElement).dataset.rowId ?? '');
      const [top, height] = i < 0 ? [0, BOX] : [i * ROW - box.scrollTop, ROW];
      return { top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => null };
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('scrolls while the pointer is held near the bottom, and lands past the first screen', () => {
    const onMove = setup();
    fireEvent(screen.getByRole('button', { name: 'r1' }), at('pointerdown', 150));
    act(() => void window.dispatchEvent(at('pointermove', 380)));
    frames(300);
    expect(box.scrollTop).toBeGreaterThan(50);
    const row = document.querySelector<HTMLElement>('[data-row-id="r1"]')!;
    // Still under the pointer: 230px of finger, and as far again as the list moved.
    expect(parseFloat(row.style.translate.split(' ')[1]!)).toBeCloseTo(230 + box.scrollTop, 0);
    frames(3000);
    act(() => void window.dispatchEvent(at('pointerup', 380)));
    expect(onMove).toHaveBeenCalledWith('r1', 9);
  });

  it('stops when the pointer leaves the edge, at the end of the list, and when the row is let go', () => {
    setup();
    fireEvent(screen.getByRole('button', { name: 'r1' }), at('pointerdown', 150));
    act(() => void window.dispatchEvent(at('pointermove', 380)));
    frames(200);
    act(() => void window.dispatchEvent(at('pointermove', 200)));
    const held = box.scrollTop;
    frames(500);
    expect(box.scrollTop).toBe(held);
    act(() => void window.dispatchEvent(at('pointermove', 390)));
    act(() => void window.dispatchEvent(at('pointerup', 390)));
    const dropped = box.scrollTop;
    frames(500);
    expect(box.scrollTop).toBe(dropped);
  });

  it('scrolls back up, and a row picked up near the edge waits for the finger to move', () => {
    const onMove = setup();
    box.scrollTop = 600;
    fireEvent(screen.getByRole('button', { name: 'r9' }), at('pointerdown', 395));
    act(() => void window.dispatchEvent(at('pointermove', 391)));
    frames(300);
    expect(box.scrollTop).toBe(600);
    act(() => void window.dispatchEvent(at('pointermove', 10)));
    frames(3000);
    expect(box.scrollTop).toBe(0);
    act(() => void window.dispatchEvent(at('pointerup', 10)));
    expect(onMove).toHaveBeenCalledWith('r9', 0);
  });
});
