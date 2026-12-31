import { cleanup, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Landing } from '../flight';

/** A new block lands on the desktop grid: from .96 in full motion, as a fade under Reduce Motion, at once with Animations off. */
const animate = vi.fn((..._: unknown[]) => ({ id: '', cancel() {} }));
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', { configurable: true, value: () => [] });
});
afterEach(() => {
  cleanup();
  animate.mockClear();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations');
  document.documentElement.removeAttribute('data-motion');
});

function add(reduced: boolean) {
  const root = createRef<HTMLDivElement>();
  const page = (ids: string[]) => (
    <div ref={root}>
      {ids.map((id) => (
        <i key={id} data-ev-id={id} />
      ))}
      <Landing root={root} scope="day" sig={ids.join()} keys={new Map(ids.map((id) => [id, id]))} reduced={reduced} held=".held" card=".card" />
    </div>
  );
  const r = render(page(['a']));
  r.rerender(page(['a', 'b']));
  return animate.mock.calls.map((c) => c[0]);
}

describe('a new block', () => {
  it('lands in full motion and fades under Reduce Motion', () => {
    expect(add(false)).toEqual([[{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }]]);
    animate.mockClear();
    expect(add(true)).toEqual([[{ opacity: 0 }, { opacity: 1 }]]);
  });

  it('is there at once with Animations off', () => {
    document.documentElement.setAttribute('data-motion', 'off');
    expect(add(true)).toEqual([]);
  });
});
