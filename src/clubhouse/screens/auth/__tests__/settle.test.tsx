import { act, render } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettle } from '../use-glide';

/** What an answer adds or removes moves the parts around it: they glide there, and only then (useSettle). */

const ROW = 40;
const animate = vi.fn();
const calls = () => animate.mock.calls.map(([el, frames]) => [el, frames[0].transform]);

beforeEach(() => {
  // jsdom lays nothing out: each part stands ROW below the one before it, inside its parent.
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.closest('form') === this || !this.closest('form') ? 0 : Array.from(this.parentElement!.children).indexOf(this) * ROW;
  });
  Object.assign(HTMLElement.prototype, {
    animate(this: HTMLElement, ...args: unknown[]) {
      animate(this.dataset.part, ...args);
    },
    getAnimations: () => [],
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  animate.mockReset();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
});

/** The refusal is the inner form's own state, as on the staff invite: the frame around it does not render. */
let refuse: (yes: boolean) => void = () => {};
function Inner() {
  const [refused, set] = useState(false);
  refuse = set;
  return (
    <>
      {refused && <p data-part="refusal" />}
      <div data-part="row">
        <button data-part="key" />
      </div>
    </>
  );
}
const settled = () => act(async () => {});

function Form({ refused = false, reduced = false, view = 'a', on = true }: { refused?: boolean; reduced?: boolean; view?: string; on?: boolean }) {
  const ref = useRef<HTMLFormElement>(null);
  useSettle(ref, reduced, ':scope > *, :scope > * > *', view, on);
  return (
    <form ref={ref}>
      <p data-part="field" />
      {refused && <p data-part="refusal" />}
      <Inner />
    </form>
  );
}

describe('a form settling after an answer', () => {
  it('glides what a refusal moves, once, and not the parts that rode along or the refusal itself', async () => {
    render(<Form />);
    expect(animate).not.toHaveBeenCalled();
    await act(async () => refuse(true));
    expect(calls()).toEqual([['row', `translateY(${-ROW}px)`]]);
    await settled();
    expect(animate).toHaveBeenCalledTimes(1);
    await act(async () => refuse(false));
    expect(calls()[1]).toEqual(['row', `translateY(${ROW}px)`]);
  });

  it.each([
    ['reduced motion', { reduced: true }],
    ['a form that glides its own parts', { on: false }],
  ])('takes the new layout at once: %s', async (_why, props) => {
    const { rerender } = render(<Form {...props} />);
    rerender(<Form {...props} refused />);
    await settled();
    expect(animate).not.toHaveBeenCalled();
  });

  it('leaves a change of view to the frame', async () => {
    const { rerender } = render(<Form />);
    rerender(<Form view="b" refused />);
    await settled();
    expect(animate).not.toHaveBeenCalled();
  });

  it('CH-15615 the sheet riding over the keyboard is not a move of the form: nothing drops and slides back', async () => {
    let sheet = 0;
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.part === 'sheet' ? sheet : 0;
    });
    const Sheet = () => {
      const panel = useRef<HTMLDivElement>(null);
      const stage = useRef<HTMLDivElement>(null);
      useSettle(stage, false, ':scope > *', '', true, panel);
      return (
        <div ref={panel} data-part="sheet">
          <div ref={stage} data-part="stage">
            <Inner />
          </div>
        </div>
      );
    };
    render(<Sheet />);
    sheet = -220;
    await act(async () => refuse(true));
    expect(animate).not.toHaveBeenCalled();
  });
});
