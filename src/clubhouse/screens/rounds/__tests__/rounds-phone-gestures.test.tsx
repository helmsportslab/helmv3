import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

const haptic = vi.fn();
vi.mock('../../../lib/haptics', () => ({ haptic: (...a: unknown[]) => haptic(...a) }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/rounds', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('@/app/golf/actions/round-partial', () => ({ deleteInProgressRound: vi.fn() }));
vi.mock('@/lib/utils/emergency-save', () => ({ clearEmergencySave: vi.fn(), markRoundDiscarded: vi.fn() }));

import { PREVIEW_ROUNDS_MANY } from '../../../preview/fixtures-rounds';
import { CTX_HOLD_MS } from '../../../ui/ContextMenu';
import { ToastProvider } from '../../../ui/Toast';
import { RoundsLibrary } from '../RoundsLibrary';

/**
 * NA-1 and NA-2 (owner picks, 3 Dec 2026) on the phone layout: a hold on a round opens the menu the desk's right-click
 * does, and an unfinished round swipes left to Discard instead of carrying a trash key. A posted round never offers
 * Discard; the swipe never deletes on its own (it asks first, with one warning tick); and the same Discard is one
 * hidden-until-focused control away for VoiceOver and a keyboard.
 */
const discard = vi.fn(() => Promise.resolve({ success: true }));
const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true };

beforeEach(() => {
  discard.mockClear();
  haptic.mockClear();
  // The phone layout: a narrow touch screen, no hover.
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: query.includes('max-width: 820px') || query.includes('pointer: coarse'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const tree = (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <RoundsLibrary data={PREVIEW_ROUNDS_MANY} playerId="p1" writes={{ discard }} />
      </div>
    </ToastProvider>
  </LazyMotion>
);
const menuLabels = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map((i) => i.textContent);
const hold = (el: Element) => {
  fireEvent.pointerDown(el, { ...touch, clientX: 120, clientY: 40 });
  act(() => vi.advanceTimersByTime(CTX_HOLD_MS + 10));
};

describe('Rounds on the phone: a hold opens the row menu (NA-1)', () => {
  it('a posted round held opens Open round and Scorecard, with the lift tick, and never Discard', () => {
    vi.useFakeTimers();
    render(tree);
    const posted = screen.getAllByRole('link').find((l) => /\/rounds\/a0000000-/.test(l.getAttribute('href') ?? ''))!;
    hold(posted);
    expect(menuLabels()).toEqual(['Open round', 'Scorecard']);
    expect(haptic).toHaveBeenCalledWith('lift');
  });

  it('the tap the hold ends in does not open the round under the menu', () => {
    vi.useFakeTimers();
    render(tree);
    const posted = screen.getAllByRole('link').find((l) => /\/rounds\/a0000000-/.test(l.getAttribute('href') ?? ''))!;
    hold(posted);
    fireEvent.pointerUp(posted, touch);
    const click = createEvent.click(posted);
    fireEvent(posted, click);
    expect(click.defaultPrevented).toBe(true);
  });

  it('a finger that moves past the slop is scrolling: no menu', () => {
    vi.useFakeTimers();
    render(tree);
    const posted = screen.getAllByRole('link').find((l) => /\/rounds\/a0000000-/.test(l.getAttribute('href') ?? ''))!;
    fireEvent.pointerDown(posted, { ...touch, clientX: 120, clientY: 40 });
    fireEvent.pointerMove(posted, { ...touch, clientX: 120, clientY: 70 });
    act(() => vi.advanceTimersByTime(CTX_HOLD_MS + 10));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('an unfinished round held offers Continue or Post, and Discard', () => {
    vi.useFakeTimers();
    render(tree);
    const row = document.querySelector('.ch-rd-more__row')!;
    hold(row);
    expect(menuLabels()).toEqual(['Continue', 'Discard round']);
  });
});

describe('Rounds on the phone: an unfinished round swipes to Discard (NA-2)', () => {
  it('the phone row has no trash key; the desk keeps it', () => {
    render(tree);
    expect(document.querySelectorAll('.ch-rd-more__discard')).toHaveLength(0);
    expect(document.querySelectorAll('.ch-rd-more li.ch-swipe')).toHaveLength(2);
  });

  it('a posted round is never a swipe row', () => {
    render(tree);
    expect(document.querySelector('.ch-rd-book .ch-swipe')).toBeNull();
  });

  it('a full swipe asks "Discard this round?" with one threshold tick, no warning until it is confirmed, and deletes nothing', async () => {
    render(tree);
    const row = document.querySelector('.ch-rd-more__row')! as HTMLElement;
    const root = row.closest('.ch-swipe') as HTMLElement;
    const at = (el: Element, kind: 'pointerDown' | 'pointerMove' | 'pointerUp', t: number, x: number) => {
      const ev = createEvent[kind](el, { ...touch, clientX: x, clientY: 20 });
      Object.defineProperty(ev, 'timeStamp', { value: t });
      fireEvent(el, ev);
    };
    at(row, 'pointerDown', 1000, 360);
    at(root, 'pointerMove', 1200, 210);
    at(root, 'pointerMove', 1400, 40);
    at(root, 'pointerUp', 1600, 40);
    expect(await screen.findByRole('alertdialog', { name: 'Discard this round?' })).toBeInTheDocument();
    // The danger action's release is silent (haptics v2): the confirmed write plays the warning, and nothing was confirmed.
    expect(haptic.mock.calls.filter(([k]) => k === 'warning')).toHaveLength(0);
    expect(haptic.mock.calls.filter(([k]) => k === 'threshold')).toHaveLength(1);
    expect(discard).not.toHaveBeenCalled();
  });

  it('VoiceOver and a keyboard reach the same Discard: the row has a hidden-until-focused Actions control', async () => {
    render(tree);
    // Closed, the other rounds are out of reach for everyone; the line opens them.
    fireEvent.click(screen.getByRole('button', { name: /more unfinished rounds$/ }));
    const actions = screen.getAllByRole('button', { name: /^Actions for the round at / })[0]!;
    expect(actions.parentElement!.classList.contains('ch-sr-only--focusable')).toBe(true);
    fireEvent.click(actions);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('menuitem', { name: 'Discard round' })).toBeInTheDocument();
  });
});
