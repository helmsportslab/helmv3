/**
 * ROS-7: a page holds the shell's pull to refresh off while a write of its own is in flight (`data-ch-pull-hold`), so a read
 * never lands under an optimistic change and puts the old value back. Without the hold the same pull starts as before.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hapticSpy = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('../../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/roster' }));

import { PullToRefresh } from '../PullToRefresh';

beforeEach(() => {
  hapticSpy.mockClear();
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) => ({ matches: q.includes('max-width: 820px'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Element.prototype.animate = function () {
    return { cancel() {}, finished: new Promise(() => {}) } as unknown as Animation;
  } as Element['animate'];
  document.body.classList.add('capacitor', 'capacitor-ios');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (Element.prototype as Partial<Element>).animate;
  document.body.className = '';
  document.body.innerHTML = '';
});

function app(hold: boolean) {
  document.body.innerHTML = `
    <div class="ch-root" data-ui="clubhouse">
      <div class="ch-canvas" id="ch-canvas"><header class="ch-topbar"></header><div class="ch-frame-route" id="ch-content"><main class="page"${hold ? ' data-ch-pull-hold="true"' : ''}><p class="row">Row</p></main></div></div>
      <div class="host"></div>
    </div>`;
  render(<PullToRefresh pathname="/golf/dashboard/roster" />, { container: document.querySelector<HTMLElement>('.host')! });
  return () => document.querySelector<HTMLElement>('.ch-ptr')!;
}
function touch(target: Element, type: string, y: number) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const list = type === 'touchend' ? [] : [{ clientX: 100, clientY: y, identifier: 1 }];
  Object.defineProperties(e, { touches: { value: list }, changedTouches: { value: [{ clientX: 100, clientY: y, identifier: 1 }] } });
  act(() => void target.dispatchEvent(e));
  return e;
}
const pull = () => {
  const row = document.querySelector('.row')!;
  const moves = [touch(row, 'touchstart', 100)];
  for (let i = 1; i <= 12; i++) moves.push(touch(row, 'touchmove', 100 + i * 20));
  return moves;
};

describe('30390 pull to refresh · a page’s write in flight (ROS-7)', () => {
  it('holds the pull off: nothing moves, no haptic, no refresh', () => {
    const band = app(true);
    const moves = pull();
    expect(moves.some((m) => m.defaultPrevented)).toBe(false);
    expect(band().dataset.state).toBe('rest');
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('without the hold the same pull starts', () => {
    const band = app(false);
    pull();
    expect(band().dataset.state).not.toBe('rest');
    expect(hapticSpy).toHaveBeenCalledWith('threshold');
  });
});
