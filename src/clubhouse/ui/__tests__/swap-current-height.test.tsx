import { act, cleanup, render } from '@testing-library/react';
import { LazyMotion, domMax } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Swap } from '../Swap';

/** What sits below a swap glides from where it stands now, also when the content grew by itself since the last swap. */
let height = 40;
let resized: (() => void)[] = [];
const glides: string[] = [];
const composites: (string | undefined)[] = [];

beforeEach(() => {
  height = 40;
  resized = [];
  glides.length = 0;
  composites.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly run: () => void) {}
      observe() {
        resized.push(this.run);
      }
      unobserve() {}
      disconnect() {
        resized = resized.filter((r) => r !== this.run);
      }
    },
  );
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height, width: 100, top: 0, left: 0, right: 100, bottom: height, x: 0, y: 0, toJSON: () => ({}) }));
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, frames: { transform?: string }[], options: KeyframeAnimationOptions) {
    if (this.id === 'below') {
      glides.push(frames[0]?.transform ?? '');
      composites.push(options.composite);
    }
    return { cancel: () => {}, finished: Promise.resolve(), onfinish: null } as unknown as Animation;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
});

const view = (k: string, entry = false) => (
  <LazyMotion features={domMax}>
    <div className="ch-root" data-ch-entry={entry ? '' : undefined}>
      <Swap swapKey={k}>
        <p>{k}</p>
      </Swap>
      <div id="below" />
    </div>
  </LazyMotion>
);

function growThenSwap(entry: boolean) {
  const { rerender } = render(view('a', entry));
  height = 100;
  act(() => resized.forEach((run) => run()));
  height = 120;
  rerender(view('b', entry));
}

describe('Swap keeps its height current between swaps', () => {
  it('glides by the change the swap made, not by growth that happened earlier', () => {
    growThenSwap(false);
    expect(glides).toEqual(['translateY(-20px)']);
    // Added to any other glide on the same neighbour, not in place of it.
    expect(composites).toEqual(['add']);
  });

  it('leaves shot entry as it was', () => {
    growThenSwap(true);
    expect(glides).toEqual(['translateY(-80px)']);
    expect(composites).toEqual(['replace']);
  });
});
