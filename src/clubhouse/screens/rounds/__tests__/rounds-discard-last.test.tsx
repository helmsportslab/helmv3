import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * MO-4 (owner pick, 2026-12-03; redrawn with the approved Rounds design A, 31 Dec 2026): once the server confirms the discard of
 * the last unfinished round, its panel fades over the fade beat, then what stood under it closes up over the base beat on the iOS
 * curve. Nothing moves before the server's yes or after a failure. Reduce Motion fades it and nothing slides; Animations off
 * takes it away at once.
 */
const prefs = vi.hoisted(() => ({ showAnimations: true }));
const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/rounds', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => prefs }));
vi.mock('@/app/golf/actions/round-partial', () => ({ deleteInProgressRound: vi.fn() }));
vi.mock('@/lib/utils/emergency-save', () => ({ clearEmergencySave: vi.fn(), markRoundDiscarded: vi.fn() }));

import { PREVIEW_ROUNDS_MANY } from '../../../preview/fixtures-rounds';
import { ToastProvider } from '../../../ui/Toast';
import { RoundsLibrary } from '../RoundsLibrary';
import { CH_DUR_MS } from '../../../lib/motion';

type Played = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let played: Played[] = [];
let origAnimate: typeof HTMLElement.prototype.animate | undefined;
let reduce = false;
const discard = vi.fn((): Promise<{ success: boolean; error?: string }> => Promise.resolve({ success: true }));
const ONE = { ...PREVIEW_ROUNDS_MANY, unfinished: { ...PREVIEW_ROUNDS_MANY.unfinished, list: PREVIEW_ROUNDS_MANY.unfinished.list.slice(0, 1) } };

beforeEach(() => {
  played = [];
  reduce = false;
  discard.mockClear();
  discard.mockImplementation(() => Promise.resolve({ success: true }));
  haptic.mockClear();
  prefs.showAnimations = true;
  origAnimate = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    played.push({ el: this, keyframes, options });
    return { cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), finish: vi.fn(), finished: new Promise(() => {}), currentTime: 0, playState: 'running' } as unknown as Animation;
  } as never;
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('hover: hover') || (reduce && query.includes('reduce')), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-motion');
  HTMLElement.prototype.animate = origAnimate!;
});

const tree = (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <RoundsLibrary data={ONE} playerId="p1" writes={{ discard }} />
      </div>
    </ToastProvider>
  </LazyMotion>
);
const card = () => document.querySelector<HTMLElement>('.ch-rd-unf');
const movesOf = (sel: string) => played.filter((p) => p.el.matches(sel));
const IOS = 'cubic-bezier(0.29, 0.51, 0.03, 1)';
let origRect: typeof HTMLElement.prototype.getBoundingClientRect;
/** The list stands 96 lower while the panel is there. */
function withLayout() {
  origRect = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    return new DOMRect(0, this.matches('.ch-rd-list') && card() ? 196 : 100, 300, 50);
  };
}

async function discardLast() {
  const user = userEvent.setup();
  render(tree);
  expect(card()).not.toBeNull();
  await user.click(screen.getByRole('button', { name: /^More for the round at / }));
  await user.click(await screen.findByRole('menuitem', { name: 'Discard round' }));
  await user.click(await screen.findByRole('button', { name: 'Discard round' }));
  await waitFor(() => expect(discard).toHaveBeenCalledTimes(1));
  played = played.filter((p) => !p.el.closest('dialog'));
}

describe('Rounds: the last unfinished round leaves the masthead', () => {
  it('on the server’s yes its panel fades, out of reach, then the list closes up over the base beat', async () => {
    withLayout();
    try {
      await discardLast();
      await waitFor(() => expect(movesOf('.ch-rf__panel')).toHaveLength(1));
      const leaving = card()!;
      expect([leaving.getAttribute('aria-hidden'), leaving.hasAttribute('inert')]).toEqual(['true', true]);
      // No link to a round that no longer exists: one in view would be fetched ahead.
      expect(leaving.querySelector('a')).toBeNull();
      const [fade] = movesOf('.ch-rf__panel');
      expect(fade!.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(fade!.options).toMatchObject({ duration: CH_DUR_MS.fade, easing: IOS, fill: 'forwards' });
      expect(movesOf('.ch-rd-list')).toHaveLength(0);
      await waitFor(() => expect(card()).toBeNull());
      expect(document.querySelector('[data-ch-code="CH-11304"]')).not.toBeNull();
      const [close] = movesOf('.ch-rd-list');
      expect(close!.keyframes).toEqual([{ transform: 'translate(0px, 96px)' }, { transform: 'none' }]);
      expect(close!.options).toMatchObject({ duration: CH_DUR_MS.base, easing: IOS });
    } finally {
      HTMLElement.prototype.getBoundingClientRect = origRect;
    }
    expect(haptic.mock.calls.filter(([k]) => k === 'success').length).toBeLessThanOrEqual(1);
  });

  it('a discard that failed keeps the round as it was, with nothing moving', async () => {
    discard.mockImplementation(() => Promise.resolve({ success: false, error: 'no' }));
    await discardLast();
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-11001"]')).not.toBeNull());
    expect(card()!.hasAttribute('inert')).toBe(false);
    expect(movesOf('.ch-rf__panel, .ch-rd-list')).toHaveLength(0);
  });

  it('Reduce Motion: the panel fades and nothing slides', async () => {
    reduce = true;
    withLayout();
    try {
      await discardLast();
      await waitFor(() => expect(card()).toBeNull());
    } finally {
      HTMLElement.prototype.getBoundingClientRect = origRect;
    }
    expect(movesOf('.ch-rf__panel')[0]!.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(movesOf('.ch-rd-list')).toHaveLength(0);
  });

  it('Animations off: the round is gone at once', async () => {
    // As the app has it with Settings, Animations off (ThemeScript, ClubhouseFrame).
    prefs.showAnimations = false;
    document.documentElement.setAttribute('data-motion', 'off');
    await discardLast();
    await waitFor(() => expect(card()).toBeNull());
    expect(movesOf('.ch-rf__panel, .ch-rd-list')).toHaveLength(0);
  });
});
