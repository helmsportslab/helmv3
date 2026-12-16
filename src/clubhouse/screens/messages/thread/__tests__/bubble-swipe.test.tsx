import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../../../../lib/haptics';
import { CH_REPLY_SWIPE_PX } from '../../../../lib/gesture-rules';
import { SWIPE_CLAIM_EVENT } from '../../../../lib/swipe-row';
import { HOLD_MS, useLongPress } from '../../overlays/bubble-actions';
import { REPLY_CUE_VAR } from '../bubble-swipe';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/haptic-prepare', () => ({ hapticPrepare: vi.fn() }));
let mode: 'full' | 'fade' | 'off' = 'full';
vi.mock('../../../../lib/reduced-motion', async (orig) => ({ ...(await orig<object>()), chMotionModeNow: () => mode }));

/** A pointer event as a finger sends it (jsdom has no PointerEvent). */
function finger(target: Element, type: string, x: number, y: number) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(ev, { pointerId: { value: 3 }, pointerType: { value: 'touch' }, isPrimary: { value: true } });
  act(() => {
    target.dispatchEvent(ev);
  });
}

function drag(target: Element, from: [number, number], to: [number, number], end: 'pointerup' | 'pointercancel' = 'pointerup') {
  finger(target, 'pointerdown', ...from);
  for (let i = 1; i <= 5; i++) finger(target, 'pointermove', from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5);
  finger(target, end, ...to);
}

function Bubble({ onFire, onSwipe }: { onFire: () => void; onSwipe: (d: 'left' | 'right') => void }) {
  const press = useLongPress(onFire, onSwipe);
  return (
    <div data-testid="stack" {...press}>
      <p data-testid="words">Hello</p>
    </div>
  );
}

beforeEach(() => {
  mode = 'full';
  vi.mocked(haptic).mockClear();
  vi.useFakeTimers();
  (HTMLElement.prototype as unknown as { animate: () => void }).animate = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('swipe to reply on a message bubble', () => {
  it('replies when dragged right past the mark, with one threshold tick as it arms and the icon full', () => {
    const onSwipe = vi.fn();
    const onFire = vi.fn();
    const { getByTestId } = render(<Bubble onFire={onFire} onSwipe={onSwipe} />);
    const stack = getByTestId('stack');
    const claims = vi.fn();
    stack.addEventListener(SWIPE_CLAIM_EVENT, claims);
    finger(getByTestId('words'), 'pointerdown', 100, 300);
    for (const x of [115, 140, 170, 190]) finger(getByTestId('words'), 'pointermove', x, 302);
    expect(claims).toHaveBeenCalledTimes(1);
    expect(stack.style.getPropertyValue(REPLY_CUE_VAR)).toBe('1');
    expect(stack.style.translate).not.toBe('');
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('threshold');
    finger(getByTestId('words'), 'pointerup', 190, 302);
    expect(onSwipe).toHaveBeenCalledWith('right');
    expect(haptic).toHaveBeenCalledTimes(1);
    // Home, and the hold the swipe claimed never fires.
    expect(stack.style.translate).toBe('');
    expect(stack.style.getPropertyValue(REPLY_CUE_VAR)).toBe('');
    vi.advanceTimersByTime(1000);
    expect(onFire).not.toHaveBeenCalled();
  });

  it('a short drag springs home and replies to nothing, with no tick', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={onSwipe} />);
    drag(getByTestId('words'), [100, 300], [100 + CH_REPLY_SWIPE_PX - 15, 300]);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
    expect(getByTestId('stack').style.translate).toBe('');
  });

  it('a cancelled touch (the browser took it) replies to nothing, even armed', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={onSwipe} />);
    drag(getByTestId('words'), [100, 300], [220, 300], 'pointercancel');
    expect(onSwipe).not.toHaveBeenCalled();
    expect(getByTestId('stack').style.translate).toBe('');
  });

  it('leaves a vertical move to the scroll, a diagonal drift too, and the left edge to Back', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={onSwipe} />);
    drag(getByTestId('words'), [100, 300], [130, 450]);
    drag(getByTestId('words'), [100, 300], [220, 360]);
    expect(getByTestId('stack').style.translate).toBe('');
    drag(getByTestId('words'), [10, 300], [200, 300]);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
  });

  it('still shows the times on a swipe left, with its selection tick on release', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={onSwipe} />);
    drag(getByTestId('words'), [300, 300], [200, 300]);
    expect(onSwipe).toHaveBeenCalledWith('left');
    expect(haptic).toHaveBeenCalledWith('select');
  });

  it('under Reduce Motion nothing travels, but the icon arms and the swipe still replies', () => {
    mode = 'fade';
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={onSwipe} />);
    finger(getByTestId('words'), 'pointerdown', 100, 300);
    for (const x of [115, 140, 170, 190]) finger(getByTestId('words'), 'pointermove', x, 300);
    expect(getByTestId('stack').style.translate).toBe('');
    expect(getByTestId('stack').style.getPropertyValue(REPLY_CUE_VAR)).toBe('1');
    finger(getByTestId('words'), 'pointerup', 190, 300);
    expect(onSwipe).toHaveBeenCalledWith('right');
    expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
  });

  it('swallows the click a swipe ends on, so it never counts toward double-tap Like', () => {
    const onClick = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={() => {}} />);
    document.addEventListener('click', onClick);
    drag(getByTestId('words'), [100, 300], [200, 300]);
    act(() => {
      getByTestId('words').click();
    });
    expect(onClick).not.toHaveBeenCalled();
    act(() => {
      getByTestId('words').click();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
    document.removeEventListener('click', onClick);
  });

  it('a hold that opened the actions owns the finger: dragging on and letting go never replies', () => {
    const onSwipe = vi.fn();
    const onFire = vi.fn();
    const { getByTestId } = render(<Bubble onFire={onFire} onSwipe={onSwipe} />);
    finger(getByTestId('words'), 'pointerdown', 100, 300);
    act(() => {
      vi.advanceTimersByTime(HOLD_MS + 10);
    });
    expect(onFire).toHaveBeenCalledTimes(1);
    for (const x of [120, 140, 160, 180]) finger(getByTestId('words'), 'pointermove', x, 300);
    finger(getByTestId('words'), 'pointerup', 180, 300);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(getByTestId('stack').style.translate).toBe('');
    // A drag left after a hold does not show the times either.
    finger(getByTestId('words'), 'pointerdown', 300, 300);
    act(() => {
      vi.advanceTimersByTime(HOLD_MS + 10);
    });
    for (const x of [280, 260, 230, 200]) finger(getByTestId('words'), 'pointermove', x, 300);
    finger(getByTestId('words'), 'pointerup', 200, 300);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('a swipe whose click never came does not eat the next tap', () => {
    const onClick = vi.fn();
    const { getByTestId } = render(<Bubble onFire={() => {}} onSwipe={() => {}} />);
    document.addEventListener('click', onClick);
    drag(getByTestId('words'), [100, 300], [200, 300]);
    // No click after the pan (iOS sends none); the next press lands and taps.
    finger(getByTestId('words'), 'pointerdown', 150, 300);
    finger(getByTestId('words'), 'pointerup', 150, 300);
    act(() => {
      getByTestId('words').click();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
    document.removeEventListener('click', onClick);
  });

  it('unmounting mid-drag leaves nothing behind: no reply, no hold, no error', () => {
    const onSwipe = vi.fn();
    const onFire = vi.fn();
    const { getByTestId, unmount } = render(<Bubble onFire={onFire} onSwipe={onSwipe} />);
    finger(getByTestId('words'), 'pointerdown', 100, 300);
    finger(getByTestId('words'), 'pointermove', 200, 300);
    unmount();
    vi.advanceTimersByTime(1000);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(onFire).not.toHaveBeenCalled();
  });
});
