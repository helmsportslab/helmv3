import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * MO-3 (owner pick, 2026-12-03): on the first view of Rounds after a counted round was posted, the round rises 8 px into
 * its month over the base beat on the iOS curve (the rows below easing down from where they stood), then the season's
 * changed digits roll (DigitRoll, 280 ms, iOS curve) once it has risen. "New" is per device and per person
 * (localStorage `ch-seen:`); a first view, a failed read and a long absence only record. Reduce Motion fades the round in.
 */
const prefs = vi.hoisted(() => ({ showAnimations: true }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/rounds', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => prefs }));
vi.mock('@/app/golf/actions/round-partial', () => ({ deleteInProgressRound: vi.fn() }));
vi.mock('@/lib/utils/emergency-save', () => ({ clearEmergencySave: vi.fn(), markRoundDiscarded: vi.fn() }));

import { countsTowardAverage, type ChRoundsLibrary } from '../../../data/rounds-shape';
import { PREVIEW_ROUNDS_FAILED, PREVIEW_ROUNDS_IDLE } from '../../../preview/fixtures-rounds';
import { ToastProvider } from '../../../ui/Toast';
import { RoundsLibrary } from '../RoundsLibrary';
import { COUNTED_RISE_MAX, COUNTED_ROLL_DELAY_MS, countedSeenKey } from '../counted-rise';

type Played = { el: HTMLElement; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let played: Played[] = [];
let origAnimate: typeof HTMLElement.prototype.animate | undefined;
let reduce = false;
const IOS = 'cubic-bezier(0.29, 0.51, 0.03, 1)';

beforeEach(() => {
  played = [];
  reduce = false;
  prefs.showAnimations = true;
  window.localStorage.clear();
  origAnimate = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    played.push({ el: this, keyframes, options });
    return { cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), finished: new Promise(() => {}), currentTime: 0, playState: 'running' } as unknown as Animation;
  } as never;
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: reduce && query.includes('reduce'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  HTMLElement.prototype.animate = origAnimate!;
});

const countedOf = (d: ChRoundsLibrary) => d.rounds.list.filter((r) => r.holes === 18 && r.countable !== false && countsTowardAverage(r)).map((r) => r.id);
const COUNTED = countedOf(PREVIEW_ROUNDS_IDLE);
const NEWEST = COUNTED[0]!;
const seen = (ids: string[]) => window.localStorage.setItem(`ch-seen:${countedSeenKey('p1')}`, JSON.stringify(ids));
const show = (data: ChRoundsLibrary = PREVIEW_ROUNDS_IDLE) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundsLibrary data={data} playerId="p1" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const row = (id: string) => document.querySelector<HTMLElement>(`[data-round-id="${id}"]`)!;
const movesOf = (el: Element) => played.filter((p) => p.el === el);

describe('Rounds: the new counted round rises into its month', () => {
  it('rises 8 px over the base beat on the iOS curve; the rows after it ease down from where they stood', () => {
    const tall = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 64 });
    seen(COUNTED.slice(1));
    try {
      show();
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', tall);
    }
    const [rise] = movesOf(row(NEWEST));
    expect(rise!.keyframes).toEqual([
      { opacity: 0, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'none' },
    ]);
    expect(rise!.options).toMatchObject({ duration: 300, easing: IOS, fill: 'backwards' });
    // The rows after it, and the months below, ease down from a row's height (64 here; jsdom has no gap).
    const after = [...document.querySelectorAll<HTMLElement>('.ch-rd-book > *')].filter((el) => row(NEWEST).compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after.length).toBeGreaterThan(0);
    const [down] = movesOf(after[0]!.parentElement === row(NEWEST).parentElement ? after[0]! : after[0]!.closest('.ch-rd-grp')!);
    expect(down!.keyframes).toEqual([{ transform: 'translateY(-64px)' }, { transform: 'none' }]);
    expect(down!.options).toMatchObject({ duration: 300, easing: IOS, fill: 'backwards' });
    // Transform and opacity only.
    expect(played.flatMap((p) => p.keyframes.flatMap((k) => Object.keys(k))).every((k) => k === 'opacity' || k === 'transform')).toBe(true);
    // Recorded: the next view is still.
    expect(JSON.parse(window.localStorage.getItem(`ch-seen:${countedSeenKey('p1')}`)!).sort()).toEqual([...COUNTED].sort());
  });

  it('the season figures roll their changed digits once the round has risen', () => {
    seen(COUNTED.slice(1));
    window.localStorage.setItem('ch-seen:rounds-season:p1:to-par', JSON.stringify('+2.4'));
    show();
    const cols = played.filter((p) => p.el.classList.contains('ch-digitroll__col'));
    expect(cols.length).toBeGreaterThan(0);
    for (const c of cols) expect(c.options).toMatchObject({ duration: 300, easing: IOS, delay: COUNTED_ROLL_DELAY_MS, fill: 'backwards' });
    expect(COUNTED_ROLL_DELAY_MS).toBe(300);
    expect(document.querySelector('.ch-rf__n')!.textContent).toContain('72.8');
    // The final figure is always the accessible text. The average itself stands still
    // under them: the masthead's number counts or is there (approved design A, 31 Dec 2026).
    expect(document.querySelector('.ch-rf__line .ch-sr-only')!.textContent).toBe('+1.3');
  });

  it('a first view on this device, and a long absence, only record', () => {
    show();
    expect(movesOf(row(NEWEST))).toHaveLength(0);
    cleanup();
    played = [];
    seen(COUNTED.slice(COUNTED_RISE_MAX + 1));
    show();
    expect(COUNTED.length).toBeGreaterThan(COUNTED_RISE_MAX);
    expect(movesOf(row(NEWEST))).toHaveLength(0);
  });

  it('a list that didn’t load is neither compared nor recorded', () => {
    seen(COUNTED.slice(1));
    show(PREVIEW_ROUNDS_FAILED);
    expect(JSON.parse(window.localStorage.getItem(`ch-seen:${countedSeenKey('p1')}`)!)).toEqual(COUNTED.slice(1));
  });

  it('Reduce Motion: the round fades in over the quick beat and nothing moves', () => {
    reduce = true;
    seen(COUNTED.slice(1));
    show();
    const [fade] = movesOf(row(NEWEST));
    expect(fade!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fade!.options).toMatchObject({ duration: 180 });
    expect(played.some((p) => p.keyframes.some((k) => k.transform))).toBe(false);
  });

  it('Animations off: nothing moves', () => {
    prefs.showAnimations = false;
    seen(COUNTED.slice(1));
    show();
    expect(movesOf(row(NEWEST))).toHaveLength(0);
  });
});
