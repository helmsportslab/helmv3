import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * MO-4 (owner pick, 2026-12-03): once the server confirms the discard of the last unfinished round, the round leaves its
 * card (fades and shrinks to 0.96 over the quick beat on ease-out) and 'Ready when you are' rises 8 px as it fades in over
 * the base beat on the iOS curve, 120 ms in, in the same card frame. Nothing moves before the server's yes or after a
 * failure. Reduce Motion crossfades over the quick beat; Animations off shows the idle card at once.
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
import { UNF_ARRIVE_DELAY_MS } from '../parts';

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
const card = () => document.querySelector<HTMLElement>('.ch-rd-unf')!;
const layerMoves = (cls: string) => played.filter((p) => (p.el as HTMLElement).matches?.(`.ch-rd-unf__layer${cls}`));

async function discardLast() {
  const user = userEvent.setup();
  render(tree);
  expect(card().classList.contains('is-idle')).toBe(false);
  await user.click(card().querySelector<HTMLButtonElement>('.ch-rd-unf__discard')!);
  await user.click(await screen.findByRole('button', { name: 'Discard round' }));
  await waitFor(() => expect(discard).toHaveBeenCalledTimes(1));
}

describe('Rounds: the last unfinished round leaves its card', () => {
  it('on the server’s yes the round leaves (0.96, quick, ease-out) and the idle state rises 8 px (base, iOS, 120 ms in)', async () => {
    await discardLast();
    await waitFor(() => expect(card().classList.contains('is-swap')).toBe(true));
    expect(card().classList.contains('is-idle')).toBe(true);
    // The card keeps one frame; the round's copy is out of reach while it goes.
    const was = card().querySelector<HTMLElement>('.ch-rd-unf__layer.is-was')!;
    expect(was.getAttribute('aria-hidden')).toBe('true');
    expect(was.hasAttribute('inert')).toBe(true);
    // Its Continue is drawn, not a link: a link in view would be prefetched for a round that no longer exists.
    expect(was.querySelector('a')).toBeNull();
    expect(was.querySelector('.ch-rd-unf__cta')).not.toBeNull();
    expect(card().querySelector('.ch-rd-unf__layer:not(.is-was) .ch-rd-unf__c')!.textContent).toBe('Ready when you are');
    const [out] = layerMoves('.is-was');
    expect(out!.keyframes).toEqual([
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'scale(0.96)' },
    ]);
    expect(out!.options).toMatchObject({ duration: 300, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)', fill: 'forwards' });
    const [arrive] = layerMoves(':not(.is-was)');
    expect(arrive!.keyframes).toEqual([
      { opacity: 0, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'none' },
    ]);
    expect(UNF_ARRIVE_DELAY_MS).toBe(200);
    expect(arrive!.options).toMatchObject({ duration: 300, delay: 200, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)' });
    // Transform and opacity only, and no haptic of its own beyond the toast's success.
    expect(played.filter((p) => (p.el as HTMLElement).matches?.('.ch-rd-unf__layer')).flatMap((p) => p.keyframes.flatMap((k) => Object.keys(k))).every((k) => k === 'opacity' || k === 'transform')).toBe(true);
    expect(haptic.mock.calls.filter(([k]) => k === 'success').length).toBeLessThanOrEqual(1);
  });

  it('a discard that failed keeps the card as it was, with nothing moving', async () => {
    discard.mockImplementation(() => Promise.resolve({ success: false, error: 'no' }));
    await discardLast();
    expect(card().classList.contains('is-swap')).toBe(false);
    expect(layerMoves('')).toHaveLength(0);
  });

  it('Reduce Motion: the two crossfade over the quick beat; nothing moves or scales', async () => {
    reduce = true;
    await discardLast();
    await waitFor(() => expect(card().classList.contains('is-swap')).toBe(true));
    expect(layerMoves('.is-was')[0]!.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(layerMoves(':not(.is-was)')[0]!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(layerMoves(':not(.is-was)')[0]!.options).toMatchObject({ duration: 180, delay: 0 });
  });

  it('Animations off: the idle card at once, the round’s copy hidden', async () => {
    prefs.showAnimations = false;
    await discardLast();
    await waitFor(() => expect(card().classList.contains('is-idle')).toBe(true));
    expect(layerMoves('')).toHaveLength(0);
    const was = card().querySelector<HTMLElement>('.ch-rd-unf__layer.is-was');
    if (was) expect(was.style.visibility).toBe('hidden');
  });
});
