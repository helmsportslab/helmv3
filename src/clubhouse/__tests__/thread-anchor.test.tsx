import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEAR_END_PX, useThreadAnchor } from '../screens/messages/use-thread-anchor';

/** High-fidelity audit §6.6, T25: a new message never pulls a reader away from older messages. */

let el: HTMLDivElement;
function Thread({ convId, count, lastMine = false, typing = false }: { convId: string; count: number; lastMine?: boolean; typing?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { unseen, atEnd, toEnd } = useThreadAnchor(ref, { convId, count, lastMine, typing });
  return (
    <>
      {!atEnd && <span>away from the end</span>}
      <div
        ref={(n) => {
          ref.current = n;
          if (n) el = n;
        }}
      />
      {unseen > 0 && (
        <button type="button" onClick={toEnd}>
          {unseen} new
        </button>
      )}
    </>
  );
}

/** jsdom has no layout: give the thread a height and a position. */
function geometry(scrollHeight: number, top: number) {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight });
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: 400 });
  el.scrollTop = top;
  act(() => void el.dispatchEvent(new Event('scroll')));
}

describe('useThreadAnchor', () => {
  it('opens at the end, and follows new messages while the reader is there', () => {
    const view = render(<Thread convId="a" count={10} />);
    geometry(2000, 1600);
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 2100 });
    view.rerender(<Thread convId="a" count={11} />);
    expect(el.scrollTop).toBe(2100);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a reader scrolled up stays put; the arrivals are counted and the button takes them down', () => {
    const view = render(<Thread convId="a" count={10} />);
    geometry(2000, 300);
    view.rerender(<Thread convId="a" count={12} />);
    expect(el.scrollTop).toBe(300);
    expect(screen.getByRole('button').textContent).toBe('2 new');
    act(() => screen.getByRole('button').click());
    expect(el.scrollTop).toBe(2000);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('their own message takes them to the end even when scrolled up; typing dots never move a reader who is up', () => {
    const view = render(<Thread convId="a" count={10} />);
    geometry(2000, 300);
    view.rerender(<Thread convId="a" count={10} typing />);
    expect(el.scrollTop).toBe(300);
    view.rerender(<Thread convId="a" count={11} lastMine typing />);
    expect(el.scrollTop).toBe(2000);
  });

  it('marks the thread scrolled off its top, so its top edge fades under the header (wave 7 premium #19)', () => {
    render(<Thread convId="a" count={10} />);
    geometry(2000, 0);
    expect(el.classList.contains('is-scrolled')).toBe(false);
    geometry(2000, 300);
    expect(el.classList.contains('is-scrolled')).toBe(true);
    geometry(2000, 0);
    expect(el.classList.contains('is-scrolled')).toBe(false);
  });

  it('says when the reader is away from the end with nothing new, for Jump to latest (wave 5 #17)', () => {
    render(<Thread convId="a" count={10} />);
    expect(screen.queryByText('away from the end')).toBeNull();
    geometry(2000, 300);
    expect(screen.getByText('away from the end')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    geometry(2000, 1600 - NEAR_END_PX + 1);
    expect(screen.queryByText('away from the end')).toBeNull();
  });

  it('another conversation opens at its end, with nothing counted', () => {
    const view = render(<Thread convId="a" count={10} />);
    geometry(2000, 300);
    view.rerender(<Thread convId="a" count={11} />);
    expect(screen.getByRole('button')).toBeTruthy();
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 900 });
    view.rerender(<Thread convId="b" count={4} />);
    expect(el.scrollTop).toBe(900);
    expect(screen.queryByRole('button')).toBeNull();
    expect(NEAR_END_PX).toBeGreaterThan(0);
  });
});


describe('useThreadAnchor · layout changes', () => {
  afterEach(() => vi.unstubAllGlobals());
  const resizeHarness = () => {
    let resized!: () => void;
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized = callback; }
      observe() {}
      disconnect = disconnect;
    });
    return { resize: () => act(() => resized()), disconnect };
  };

  it('composer/quote/keyboard shrink and expansion keep the newest end visible', () => {
    const { resize, disconnect } = resizeHarness();
    const view = render(<Thread convId="a" count={10} />);
    geometry(2000, 1600);
    resize(); // The browser delivers the initial observed viewport before later resizing.
    geometry(2000, 1600);
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 220 });
    // Safari can emit its resize-induced scroll event before the observer.
    act(() => void el.dispatchEvent(new Event('scroll')));
    resize();
    expect(el.scrollTop).toBe(2000);
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 500 });
    resize();
    expect(el.scrollTop).toBe(2000);
    view.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('a photo and file that grow under a thread at its end leave it at the end, though the scroll event lands first', () => {
    const { resize } = resizeHarness();
    render(<Thread convId="a" count={10} />);
    geometry(2000, 1600);
    resize();
    expect(el.scrollTop).toBe(2000);
    geometry(2000, 1600); // A browser stops at the last full view; jsdom does not clamp.
    // The rows grow past the room held for them. The browser reports the thread's own scroll to the end before it reports
    // the resize, so this event already reads the taller list: the reader has not moved.
    geometry(2170, 1600);
    expect(screen.queryByText('away from the end')).toBeNull();
    resize();
    expect(el.scrollTop).toBe(2170);
  });

  it('a reader who scrolls up as the thread grows is let go, and is not pulled back when it settles', () => {
    const { resize } = resizeHarness();
    render(<Thread convId="a" count={10} />);
    geometry(2000, 1600);
    resize();
    geometry(2170, 1200);
    expect(screen.getByText('away from the end')).toBeTruthy();
    resize();
    expect(el.scrollTop).toBe(1200);
  });

  it('older-message readers keep their position across viewport and loaded-content resizing', () => {
    const { resize } = resizeHarness();
    render(<Thread convId="a" count={10} />);
    geometry(2000, 300);
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 220 });
    resize();
    expect(el.scrollTop).toBe(300);
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 2300 });
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 500 });
    resize();
    expect(el.scrollTop).toBe(300);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('P007 D1: a thread whose scroll is reset while it settles (a push during hydration) goes back to its end, until the reader touches it', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      render(<Thread convId="a" count={10} />);
      act(() => void vi.advanceTimersByTime(20));
      geometry(2000, 0);
      act(() => void el.dispatchEvent(new Event('scroll')));
      act(() => void vi.advanceTimersByTime(50));
      expect(el.scrollTop).toBe(2000);
      act(() => void el.dispatchEvent(new Event('wheel')));
      geometry(2000, 300);
      act(() => void el.dispatchEvent(new Event('scroll')));
      act(() => void vi.advanceTimersByTime(50));
      expect(el.scrollTop).toBe(300);
    } finally {
      vi.useRealTimers();
    }
  });

  it('P007 D1: the settle ends on its own, and runs no frame loop while it lasts', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    try {
      render(<Thread convId="a" count={10} />);
      act(() => void vi.advanceTimersByTime(300));
      expect(raf.mock.calls.length).toBeLessThanOrEqual(1);
      // The hold outlasts the push (1.6 s): WebKit can move the scroll as the slide ends.
      act(() => void vi.advanceTimersByTime(1400));
      geometry(2000, 300);
      act(() => void el.dispatchEvent(new Event('scroll')));
      act(() => void vi.advanceTimersByTime(50));
      expect(el.scrollTop).toBe(300);
    } finally {
      raf.mockRestore();
      vi.useRealTimers();
    }
  });
});
