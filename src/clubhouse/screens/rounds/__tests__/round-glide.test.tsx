// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ mode: 'full' }));
vi.mock('../../../lib/reduced-motion', () => ({ chMotionModeNow: () => motion.mode }));

import { below, useArrivalGlide } from '../round-glide';

let animate: ReturnType<typeof vi.fn>;
let land: () => void;
/** A page whose record line, when it lands, puts everything under it 35px lower. */
function Page({ still = false }: { still?: boolean }) {
  const head = useRef<HTMLElement>(null);
  const [record, setRecord] = useState(false);
  const arriving = useArrivalGlide(head, still);
  land = () => {
    arriving();
    setRecord(true);
  };
  return (
    <main data-by={record ? 35 : 0}>
      <header ref={head}>
        {record && <ul className="ch-rv-rec" />}
        <div className="ch-rf__body" />
      </header>
      <section />
    </main>
  );
}

beforeEach(() => {
  motion.mode = 'full';
  animate = vi.fn();
  (Element.prototype as unknown as { animate?: unknown }).animate = animate;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { top: 200 + Number(this.closest('main')?.getAttribute('data-by') ?? 0) } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
});
const moved = () => animate.mock.contexts.map((el, i) => [(el as Element).className || (el as Element).tagName, (animate.mock.calls[i]![0] as Keyframe[])[0]]);

describe('a record that arrives after the page', () => {
  it('sends what stands under it to its new place from its old one, and fades in', () => {
    render(<Page />);
    act(() => land());
    expect(moved()).toEqual([
      ['ch-rf__body', { transform: 'translateY(-35px)' }],
      ['SECTION', { transform: 'translateY(-35px)' }],
      ['ch-rv-rec', { opacity: 0 }],
    ]);
  });
  it('leaves the round just posted its own records moment', () => {
    render(<Page still />);
    act(() => land());
    expect(moved().map(([n]) => n)).toEqual(['ch-rf__body', 'SECTION']);
  });
  it('is simply there with Reduce Motion', () => {
    motion.mode = 'fade';
    render(<Page />);
    act(() => land());
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('what stands under the hole card', () => {
  it('is its column on a desk, and everything after it in one column', () => {
    document.body.innerHTML = '<main><div class="ch-rv-cols"><div><i id="a"></i><i id="b"></i></div><div><i id="c"></i></div></div><i id="d"></i></main>';
    const ids = () => below(document.getElementById('a')!).map((n) => n.id);
    expect(ids()).toEqual(['b']);
    document.querySelector('.ch-rv-cols')!.className = 'ch-rv-flat';
    expect(ids()).toEqual(['b', 'c', 'd']);
    document.body.innerHTML = '';
  });
});
