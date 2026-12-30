/**
 * v2 motion (D-64): the press (CH-1606) and the retired tokens. The reveal
 * and skeleton timing are CSS and are checked in the preview.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { PRESS_MAX_WIDTH, pressScale, useChPress } from '../lib/press';
import { CH_DUR, chTween, chSwap } from '../lib/motion';

function Harness({ enabled }: { enabled: boolean }) {
  useChPress(enabled);
  return (
    <div data-ui="clubhouse">
      <button type="button" className="ch-btn">
        Save
      </button>
      <button type="button" className="ch-btn" disabled>
        Off
      </button>
      <div data-ch-nopress>
        <button type="button" className="ch-btn">
          Grab
        </button>
      </div>
      <a href="#row" className="ch-navitem">
        A nav row
      </a>
      <button type="button" className="ch-btn" data-testid="wide">
        Full width
      </button>
    </div>
  );
}

describe('CH-1606 press', () => {
  const animate = vi.fn((..._args: unknown[]) => ({ cancel: vi.fn() }) as unknown as Animation);
  const original = Element.prototype.animate;
  beforeEach(() => {
    animate.mockClear();
    Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;
  });
  afterEach(() => {
    cleanup();
    Element.prototype.animate = original;
  });

  it('presses to 0.97 at any width (S3.11)', () => {
    expect(pressScale(300)).toBe(0.97);
    expect(pressScale(100)).toBe(0.97);
    expect(pressScale(40)).toBe(0.97);
  });

  it('presses on pointer down over press and springs back over release, on the scale property', () => {
    const { getByText } = render(<Harness enabled />);
    fireEvent.pointerDown(getByText('Save'), { button: 0 });
    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, opts] = animate.mock.calls[0] as unknown as [Array<Record<string, string>>, KeyframeAnimationOptions];
    expect(Object.keys(frames[1] ?? {})).toEqual(['scale']);
    expect(opts.duration).toBe(CH_DUR.press * 1000);
    fireEvent.pointerUp(getByText('Save'));
    expect(animate).toHaveBeenCalledTimes(2);
    expect((animate.mock.calls[1] as unknown as [unknown, KeyframeAnimationOptions])[1].duration).toBe(CH_DUR.release * 1000);
    // MOTION-AND-VISUAL 3.8 (replaces S3.11's iOS curve both ways): down and back on the one curve, which never
    // overshoots (MOT-08).
    expect(opts.easing).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
    expect((animate.mock.calls[1] as unknown as [unknown, KeyframeAnimationOptions])[1].easing).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
  });

  it('audit F02: rows, links and tabs do not scale, and neither does a button wider than a button', () => {
    const { getByText, getByTestId } = render(<Harness enabled />);
    // They answer with a wash instead (dsx-08: the shared pressed look where a sheet draws none), never a scale.
    const scaled = () => animate.mock.calls.some(([frames]) => (frames as Keyframe[]).some((k) => 'scale' in k));
    fireEvent.pointerDown(getByText('A nav row'), { button: 0 });
    expect(scaled()).toBe(false);
    expect(Object.keys((animate.mock.calls[0]?.[0] as Keyframe[] | undefined)?.[1] ?? {})).toEqual(['backgroundColor']);
    const wide = getByTestId('wide');
    wide.getBoundingClientRect = () => ({ width: PRESS_MAX_WIDTH + 1 }) as DOMRect;
    fireEvent.pointerDown(wide, { button: 0 });
    expect(scaled()).toBe(false);
  });

  it('audit F02: a quick release springs back from where the press got to, not from the full press', () => {
    const { getByText } = render(<Harness enabled />);
    const save = getByText('Save');
    fireEvent.pointerDown(save, { button: 0 });
    const spy = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scale: '0.99' } as CSSStyleDeclaration);
    fireEvent.pointerUp(save);
    spy.mockRestore();
    const frames = (animate.mock.calls[1] as unknown as [Array<Record<string, string>>])[0];
    expect(frames[0]).toEqual({ scale: '0.99' });
  });

  it('skips disabled controls, [data-ch-nopress], and reduced motion or Animations off', () => {
    const { getByText, unmount } = render(<Harness enabled />);
    fireEvent.pointerDown(getByText('Off'), { button: 0 });
    fireEvent.pointerDown(getByText('Grab'), { button: 0 });
    expect(animate).not.toHaveBeenCalled();
    unmount();
    const off = render(<Harness enabled={false} />);
    fireEvent.pointerDown(off.getByText('Save'), { button: 0 });
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('v2 durations', () => {
  it('are press 180, quick 300, standard 525, sheet 600 and celebrate 750ms, marks 360 and a 180ms fade', () => {
    expect(CH_DUR).toEqual({ press: 0.18, quick: 0.3, base: 0.3, release: 0.3, marks: 0.36, reveal: 0.525, standard: 0.525, sheet: 0.6, celebrate: 0.75, fade: 0.18 });
  });
});

describe('animation preference timing', () => {
  afterEach(() => {
    delete document.documentElement.dataset.motion;
  });
  it('finishes tweens immediately with Animations off, keeping normal tokens otherwise', () => {
    document.documentElement.dataset.motion = 'off';
    expect(chTween('base', true).duration).toBe(0);
    expect(chTween('quick', true).duration).toBe(0);
    expect(chTween('base', false).duration).toBe(CH_DUR.base);
  });
  it('is the 180ms fade under Reduce Motion, not a jump (MOT-22)', () => {
    expect(chTween('base', true).duration).toBe(CH_DUR.fade);
  });
  it('finishes content swaps immediately with Animations off', () => {
    document.documentElement.dataset.motion = 'off';
    expect(chSwap(1, true).transition.duration).toBe(0);
    expect(chSwap(-1, false).transition.duration).toBe(CH_DUR.base);
  });
});
