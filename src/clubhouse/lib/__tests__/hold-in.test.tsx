import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../haptics', () => ({ haptic: vi.fn() }));

import { haptic } from '../haptics';
import { CH_HOLD_IN_DELAY_MS, CH_HOLD_IN_SCALE, CH_LONG_PRESS_MS, holdIn } from '../hold-in';
import { CTX_HOLD_MS, useContextMenu } from '../../ui/ContextMenu';
import { PEEK_HOLD_MS, PeekTarget } from '../../ui/Peek';

/**
 * B7 and L4 (motion audit 2026-12-03): one long press, 450 ms, for a row's context menu and a peek alike; the row sinks
 * from 1 to .975 between 150 ms and the threshold on ease-out, comes back over release on the iOS curve, and the
 * threshold ticks the light `press` (a threshold crossing in the haptic map), never a selection tick.
 */

type Call = [Keyframe[], KeyframeAnimationOptions];
const sinkCancel = vi.fn();
const animate = vi.fn((..._args: unknown[]) => ({ cancel: sinkCancel }) as unknown as Animation);
const original = { animate: Element.prototype.animate, style: window.getComputedStyle };
let scaleNow = '0.985';

beforeEach(() => {
  // jsdom has no modal dialogs: the menu's sheet and the peek's card open as one.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  vi.useFakeTimers();
  animate.mockClear();
  sinkCancel.mockClear();
  vi.mocked(haptic).mockClear();
  Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;
  const real = original.style;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
    const s = real(el, pseudo);
    return new Proxy(s, { get: (t, k) => (k === 'scale' ? scaleNow : Reflect.get(t, k)) });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Element.prototype.animate = original.animate;
  vi.useRealTimers();
  scaleNow = '0.985';
});

function pointer(type: string, { x = 0, y = 0 } = {}) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' }, isPrimary: { value: true } });
  return e;
}

describe('the long press', () => {
  it('is one threshold, 450 ms, for the context menu and the peek', () => {
    expect(CH_LONG_PRESS_MS).toBe(450);
    expect(CTX_HOLD_MS).toBe(450);
    expect(PEEK_HOLD_MS).toBe(450);
  });

  it('sinks the row to .975 from 150 ms to the threshold on ease-out, on the scale property', () => {
    const el = document.createElement('div');
    holdIn(el);
    const [frames, opts] = animate.mock.calls[0] as unknown as Call;
    expect(frames).toEqual([{ scale: '1' }, { scale: String(CH_HOLD_IN_SCALE) }]);
    expect(CH_HOLD_IN_SCALE).toBe(0.975);
    expect(opts).toMatchObject({ delay: CH_HOLD_IN_DELAY_MS, duration: 300, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)', fill: 'forwards' });
  });

  it('comes back from where it is over release (300 ms) on the one curve, with no overshoot', () => {
    const el = document.createElement('div');
    holdIn(el).release();
    expect(sinkCancel).toHaveBeenCalled();
    const [frames, opts] = animate.mock.calls[1] as unknown as Call;
    expect(frames).toEqual([{ scale: '0.985' }, { scale: '1' }]);
    expect(opts).toEqual({ duration: 300, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)' });
  });

  it('a release inside the 150 ms wait moves nothing', () => {
    scaleNow = '1';
    holdIn(document.createElement('div')).release();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('nothing sinks under Reduce Motion or Animations off', () => {
    document.documentElement.setAttribute('data-motion', 'off');
    holdIn(document.createElement('div')).release();
    document.documentElement.removeAttribute('data-motion');
    expect(animate).not.toHaveBeenCalled();
  });
});

function Rows() {
  const { bind, menu } = useContextMenu<string>({ label: (t) => t, items: () => [{ label: 'Open' }], touchHold: true, anchored: false });
  return (
    <div data-ui="clubhouse">
      <div role="button" tabIndex={0} {...bind('Row one')}>
        Row one
      </div>
      {menu}
    </div>
  );
}

describe('a row held for its menu', () => {
  it('sinks as the finger holds, ticks `lift` at 450 ms, and comes back as the menu opens', () => {
    render(<Rows />);
    act(() => void screen.getByText('Row one').dispatchEvent(pointer('pointerdown')));
    expect(animate).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(CTX_HOLD_MS - 1));
    expect(haptic).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(haptic).toHaveBeenCalledWith('lift');
    expect(sinkCancel).toHaveBeenCalled();
  });

  it('a lift before the threshold brings it back and ticks nothing', () => {
    render(<Rows />);
    const row = screen.getByText('Row one');
    act(() => void row.dispatchEvent(pointer('pointerdown')));
    act(() => vi.advanceTimersByTime(300));
    act(() => void row.dispatchEvent(pointer('pointerup')));
    act(() => vi.advanceTimersByTime(400));
    expect(sinkCancel).toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
  });
});

describe('a peek held open', () => {
  it('ticks `lift` at the threshold, not a selection tick', () => {
    render(
      <div data-ui="clubhouse">
        <PeekTarget label="Theo" card={() => <p>card</p>}>
          <a href="#theo">Theo</a>
        </PeekTarget>
      </div>,
    );
    act(() => void screen.getByText('Theo').dispatchEvent(pointer('pointerdown')));
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS));
    expect(haptic).toHaveBeenCalledWith('lift');
    expect(haptic).not.toHaveBeenCalledWith('select');
  });
});
