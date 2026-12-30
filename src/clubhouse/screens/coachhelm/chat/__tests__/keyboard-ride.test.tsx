// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardRide } from '../use-keyboard-ride';

const prefs = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../../../lib/reduced-motion', () => ({ useChReducedMotion: () => prefs.reduced }));

let top = 700;
const seen: boolean[] = [];
function Page({ phone = true }: { phone?: boolean }) {
  const root = useRef<HTMLElement>(null);
  seen.push(useKeyboardRide(root, phone));
  return (
    <main ref={root}>
      <div data-ch-jump="" />
      <div className="ch-ask-dock" />
    </main>
  );
}

function arrange() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top }) as DOMRect);
  const animate = vi.fn((_frames: Keyframe[], _timing: KeyframeAnimationOptions) => ({ finished: new Promise<void>(() => {}), cancel: vi.fn() }));
  Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true, writable: true });
  return animate;
}
const keyboard = async (px: number, newTop: number) => {
  await act(async () => {
    top = newTop;
    document.documentElement.style.setProperty('--keyboard-height', `${px}px`);
    await new Promise((done) => setTimeout(done, 40));
  });
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'animate');
  document.documentElement.style.removeProperty('--keyboard-height');
  top = 700;
  seen.length = 0;
  prefs.reduced = false;
});

describe('the Ask box rides the keyboard (RD-007 fix 1)', () => {
  it('carries the dock and the scroll key’s strip from where they were to where they now rest', async () => {
    const animate = arrange();
    render(<Page />);
    await keyboard(336, 364);
    await waitFor(() => expect(animate).toHaveBeenCalledTimes(2));
    expect(animate.mock.calls[0]![0]).toEqual([{ transform: 'translateY(336px)' }, { transform: 'none' }]);
    expect(seen.at(-1)).toBe(true);
  });

  it.each([
    ['on a desk', { phone: false }, false],
    ['under Reduce Motion or with animations off', { phone: true }, true],
  ])('does not ride %s', async (_name, props, reduced) => {
    prefs.reduced = reduced;
    const animate = arrange();
    render(<Page {...props} />);
    await keyboard(336, 364);
    expect(animate).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(false);
  });
});
