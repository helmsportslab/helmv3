/**
 * The haptic map in the shell (motion audit 2026-12-03, B7): nothing on navigation or on a control that only asks; a
 * confirmed destructive action is the warning; pull to refresh marks its 60 px trigger once with the light `press`,
 * never comes more than 120 px, goes home over 280 ms on the iOS curve on the compositor, and never starts in a form.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hapticSpy = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
const discard = vi.hoisted(() => vi.fn(async () => ({ ok: true as const })));
vi.mock('../../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard' }));
vi.mock('../discard-round', () => ({ discardRoundInProgress: discard }));
// The dock loads its discard question through next/dynamic (home-first-load-css.test.ts); here it is the module itself.
vi.mock('next/dynamic', async () => {
  const { DiscardRoundModal } = await import('../DiscardRoundModal');
  return { default: () => DiscardRoundModal };
});

import { DockProvider, PhoneDock } from '../Dock';
import { PULL_MAX, PULL_TRIGGER, PullToRefresh } from '../PullToRefresh';
import { PhoneChromeProvider } from '../phone-chrome';

const ROUND = { id: '6f1c2a8e-4b5d-4c3e-9f7a-1b2c3d4e5f60', course: 'Oakmont CC', hole: 7, playerId: 'p1' };

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};

beforeEach(() => {
  hapticSpy.mockClear();
  router.refresh.mockClear();
});

describe('the dock’s haptics', () => {
  function dock() {
    return render(
      <PhoneChromeProvider>
        <DockProvider>
          <div className="ch-root">
            <PhoneDock round={ROUND as never} pathname="/golf/dashboard" />
          </div>
        </DockProvider>
      </PhoneChromeProvider>,
    );
  }

  it('Resume is a navigation and the discard × only asks: neither fires one', () => {
    dock();
    const resume = screen.getByRole('link', { name: /Resume round/ });
    resume.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(resume);
    fireEvent.click(screen.getByRole('button', { name: /Discard round/ }));
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('a confirmed discard is a destructive action: commit, not a warning and not success', async () => {
    dock();
    fireEvent.click(screen.getByRole('button', { name: /Discard round/ }));
    const confirm = document.querySelector<HTMLElement>('[data-ch-code="CH-11515"] button[data-danger], [data-ch-code="CH-11515"] button:last-of-type');
    expect(confirm).not.toBeNull();
    await act(async () => {
      fireEvent.click(confirm!);
    });
    expect(discard).toHaveBeenCalledTimes(1);
    expect(hapticSpy).toHaveBeenCalledWith('commit');
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    expect(hapticSpy).not.toHaveBeenCalledWith('success');
  });
});

describe('pull to refresh (B7)', () => {
  let animations: Array<{ el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = [];

  beforeEach(() => {
    animations = [];
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('max-width: 820px'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    );
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    Element.prototype.animate = function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      animations.push({ el: this, keyframes, options });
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

  function app(inner = '<p class="row">Row</p>') {
    document.body.innerHTML = `
      <div class="ch-root" data-ui="clubhouse">
        <div class="ch-canvas" id="ch-canvas"><header class="ch-topbar"></header><div class="ch-frame-route" id="ch-content"><main class="page">${inner}</main></div></div>
        <div class="host"></div>
      </div>`;
    render(<PullToRefresh pathname="/golf/dashboard" />, { container: document.querySelector<HTMLElement>('.host')! });
    return { band: () => document.querySelector<HTMLElement>('.ch-ptr')! };
  }
  function touch(target: Element, type: string, y: number) {
    const e = new Event(type, { bubbles: true, cancelable: true });
    const list = type === 'touchend' ? [] : [{ clientX: 100, clientY: y, identifier: 1 }];
    Object.defineProperties(e, { touches: { value: list }, changedTouches: { value: [{ clientX: 100, clientY: y, identifier: 1 }] } });
    act(() => void target.dispatchEvent(e));
    return e;
  }

  it('the trigger is 60 px and the most is 120 px', () => {
    expect(PULL_TRIGGER).toBe(60);
    expect(PULL_MAX).toBe(120);
  });

  it('one threshold haptic as the pull crosses the trigger, and never more than 120 px however far the finger goes', () => {
    const { band } = app();
    const row = document.querySelector('.row')!;
    touch(row, 'touchstart', 100);
    for (let i = 1; i <= 30; i++) touch(row, 'touchmove', 100 + i * 30);
    expect(hapticSpy).toHaveBeenCalledTimes(1);
    expect(hapticSpy).toHaveBeenCalledWith('threshold');
    // The band's translate is d − PULL_MAX: at the most, it stands at 0. A translate's y defaults to 0, and the CSSOM
    // drops a zero y when it reads the value back (`0 0px` reads `0px`), so a missing y is 0; an unset translate is not.
    const t = band().style.translate;
    expect(t).not.toBe('');
    const y = parseFloat(t.split(' ')[1] ?? '0');
    expect(y).toBeLessThanOrEqual(0);
    expect(y).toBeGreaterThan(-1);
  });

  it('short of the trigger it goes home over 280 ms on the iOS curve, on the compositor', () => {
    app();
    const row = document.querySelector('.row')!;
    touch(row, 'touchstart', 100);
    for (let i = 1; i <= 6; i++) touch(row, 'touchmove', 100 + i * 10);
    touch(row, 'touchend', 160);
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(animations.length).toBeGreaterThan(0);
    for (const a of animations) {
      expect(a.options.duration).toBe(280);
      expect(a.options.easing).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
      expect(a.keyframes.every((k) => Object.keys(k).every((p) => p === 'translate' || p === 'offset'))).toBe(true);
    }
  });

  it('never starts inside a form', () => {
    const { band } = app('<form><label class="row">Name <input /></label></form>');
    const row = document.querySelector('.row')!;
    const moves = [touch(row, 'touchstart', 100)];
    for (let i = 1; i <= 12; i++) moves.push(touch(row, 'touchmove', 100 + i * 20));
    expect(moves.some((m) => m.defaultPrevented)).toBe(false);
    expect(band().dataset.state).toBe('rest');
    expect(hapticSpy).not.toHaveBeenCalled();
  });
});
