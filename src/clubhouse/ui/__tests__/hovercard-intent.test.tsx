import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../__tests__/dialog-polyfill';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));

import { CH_DUR, CH_EASE, CH_EASE_SHEET } from '../../lib/motion';
import { chHoverCardMotion, PEEK_HOVER_MS, PeekTarget } from '../Peek';

/**
 * The desk's hover peek (motion audit 2026-12-03, Lane 5): it shows after hover intent, a 300 to 400ms rest of a fine
 * pointer, fading and rising 4px over the quick beat; it hides over the press beat; it never answers a coarse pointer.
 */

beforeAll(() => {
  if (typeof window.PointerEvent === 'undefined') {
    class FakePointer extends MouseEvent {
      pointerType: string;
      isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'mouse';
        this.isPrimary = init.isPrimary ?? true;
      }
    }
    (window as unknown as { PointerEvent: typeof FakePointer }).PointerEvent = FakePointer;
  }
});

function desk(fine: boolean) {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: fine && query === '(hover: hover) and (pointer: fine)', media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const target = () => {
  render(
    <PeekTarget label="Theo" card={() => <p>Theo card</p>}>
      <a href="#t">Theo</a>
    </PeekTarget>,
  );
  return screen.getByText('Theo', { selector: 'a' });
};

describe('hover intent', () => {
  it('waits a rest of 300 to 400ms', () => {
    expect(PEEK_HOVER_MS).toBeGreaterThanOrEqual(300);
    expect(PEEK_HOVER_MS).toBeLessThanOrEqual(400);
  });

  it('a pointer still travelling over the name opens nothing; once it rests, the card shows', () => {
    desk(true);
    const name = target();
    fireEvent.pointerEnter(name, { pointerType: 'mouse', clientX: 0, clientY: 10 });
    for (let x = 20; x <= 100; x += 20) {
      act(() => vi.advanceTimersByTime(PEEK_HOVER_MS - 100));
      fireEvent.pointerMove(name, { pointerType: 'mouse', clientX: x, clientY: 10 });
    }
    expect(screen.queryByText('Theo card')).toBeNull();
    act(() => vi.advanceTimersByTime(PEEK_HOVER_MS + 10));
    expect(screen.getByText('Theo card')).toBeTruthy();
  });

  it('a hand’s few pixels of drift is still a rest', () => {
    desk(true);
    const name = target();
    fireEvent.pointerEnter(name, { pointerType: 'mouse', clientX: 40, clientY: 10 });
    act(() => vi.advanceTimersByTime(PEEK_HOVER_MS - 50));
    fireEvent.pointerMove(name, { pointerType: 'mouse', clientX: 42, clientY: 11 });
    act(() => vi.advanceTimersByTime(60));
    expect(screen.getByText('Theo card')).toBeTruthy();
  });

  it('only a pointer that can hover and aim: (hover: hover) and (pointer: fine)', () => {
    desk(false);
    const name = target();
    fireEvent.pointerEnter(name, { pointerType: 'mouse', clientX: 40, clientY: 10 });
    act(() => vi.advanceTimersByTime(PEEK_HOVER_MS * 3));
    expect(screen.queryByText('Theo card')).toBeNull();
  });
});

describe('chHoverCardMotion', () => {
  it('fades in rising 4px over the quick beat on the iOS curve, with no scale', () => {
    const m = chHoverCardMotion(false);
    expect(m.initial).toEqual({ opacity: 0, transform: 'translateY(4px)' });
    expect(m.animate).toMatchObject({ opacity: 1, transform: 'translateY(0px)', transition: { duration: CH_DUR.quick, ease: [...CH_EASE_SHEET] } });
    expect(CH_DUR.quick).toBe(0.3);
  });

  it('hides over the press beat on ease-out, fading where it stands', () => {
    const exit = chHoverCardMotion(false).exit as unknown as { opacity: number; transform?: string; transition: { duration: number; ease: number[] } };
    expect(exit.opacity).toBe(0);
    expect(exit.transform).toBeUndefined();
    expect(exit.transition).toEqual({ duration: CH_DUR.press, ease: [...CH_EASE] });
    expect(CH_DUR.press).toBe(0.18);
  });

  it('under Reduce Motion only fades', () => {
    const m = chHoverCardMotion(true);
    for (const state of [m.initial, m.animate, m.exit]) expect(Object.keys(state).filter((k) => k !== 'transition')).toEqual(['opacity']);
  });
});
