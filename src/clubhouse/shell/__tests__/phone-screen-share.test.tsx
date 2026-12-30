/**
 * MO-11 (owner pick, 2026-12-03): a roster row's figure rides the profile's push into This season. PhoneScreen's `share`
 * flies what the row captured once the screen's content is in and its slide starts, over the push's 520 ms on the iOS
 * curve, standing over the screen; Reduce Motion and Animations off push nothing, so the capture goes; the screen
 * leaving ends its flight at once.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const prefs = vi.hoisted(() => ({ showAnimations: true, reduce: false }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/roster' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: prefs.showAnimations, updatePreferences: vi.fn() }) }));

import { captureShare, endShare, forgetShare } from '../../lib/share-morph';
import { PhoneScreen } from '../PhoneScreen';
import { PhoneChromeProvider } from '../phone-chrome';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
let ghosts: Array<{ keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = [];

beforeEach(() => {
  ghosts = [];
  prefs.showAnimations = true;
  prefs.reduce = false;
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('max-width: 820px') || (query.includes('prefers-reduced-motion: reduce') && prefs.reduce),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );
  // The ghosts are spans: only they animate by script here (the screen's own slide is Motion's).
  HTMLSpanElement.prototype.animate = vi.fn(function (this: HTMLSpanElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    ghosts.push({ keyframes, options });
    return { cancel: vi.fn(), finished: new Promise<void>(() => {}) } as unknown as Animation;
  }) as unknown as HTMLSpanElement['animate'];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'fig') return rect(320, 500, 40, 22);
    if (this.id === 'target') return rect(390 + 16, 300, 110, 34);
    if (this.classList.contains('ch-pscreen')) return rect(390, 0, 390, 844);
    return rect(0, 0, 0, 0);
  });
  const style = document.createElement('style');
  style.textContent = '.ch-pscreen { z-index: 50; }';
  document.head.appendChild(style);
});
afterEach(() => {
  endShare();
  forgetShare();
  vi.restoreAllMocks();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

/** The roster's live page with a row, its figure captured as the row is tapped, and the profile pushed over it. */
function open(share = true) {
  const host = document.createElement('div');
  host.id = 'ch-content';
  host.innerHTML = '<button id="row"><b id="fig" data-ch-share="roster-avg">71.6</b></button>';
  const mount = document.createElement('div');
  host.appendChild(mount);
  document.body.appendChild(host);
  captureShare(document.getElementById('row')!);
  const view = render(
    <PhoneChromeProvider>
      <PhoneScreen labelledBy="t" share={share}>
        <h1 id="t">Sofia</h1>
        <dl>
          <dd id="target" data-ch-share="roster-avg">
            71.6
          </dd>
        </dl>
      </PhoneScreen>
    </PhoneChromeProvider>,
    { container: mount },
  );
  return view;
}
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 80)));

describe('a roster row’s figure rides the profile’s push (MO-11)', () => {
  it('flies over the push’s 525 ms on the iOS curve, over the screen, the live figure and the target hidden meanwhile', async () => {
    open();
    await settle();
    expect(ghosts).toHaveLength(2);
    for (const g of ghosts) expect(g.options).toMatchObject({ duration: 525, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)' });
    expect(new Set(ghosts.flatMap((g) => g.keyframes.flatMap((k) => Object.keys(k))))).toEqual(new Set(['transform', 'opacity']));
    // From the row to where the figure rests once the screen has landed (its left, 406, less the screen's 390).
    expect(ghosts[0]!.keyframes.at(-1)!.transform).toMatch(/^translate\(-304px, -200px\) scale\(1\.545/);
    expect(document.querySelector<HTMLElement>('.ch-share-host')!.style.zIndex).toBe('51');
    expect(document.querySelector('.ch-pscreen')!.hasAttribute('data-ch-sharing')).toBe(true);
    expect(document.getElementById('fig')!.style.visibility).toBe('hidden');
  });

  it('the screen leaving ends its flight at once and shows the row’s figure', async () => {
    const view = open();
    await settle();
    view.unmount();
    expect(document.querySelector('.ch-share-host')).toBeNull();
    expect(document.getElementById('fig')?.style.visibility ?? '').toBe('');
  });

  it('under Reduce Motion nothing flies and the capture goes', async () => {
    prefs.reduce = true;
    open();
    await settle();
    expect(ghosts).toHaveLength(0);
    expect(document.querySelector('.ch-share-host')).toBeNull();
    expect(document.getElementById('fig')!.hasAttribute('data-ch-share-from')).toBe(false);
  });

  it('with Animations off nothing flies and the capture goes', async () => {
    prefs.showAnimations = false;
    open();
    await settle();
    expect(ghosts).toHaveLength(0);
    expect(document.getElementById('fig')!.hasAttribute('data-ch-share-from')).toBe(false);
  });

  it('a screen that doesn’t ask for it never flies', async () => {
    open(false);
    await settle();
    expect(ghosts).toHaveLength(0);
  });
});
