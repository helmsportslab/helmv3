import { act, fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));

import { PEEK_HOLD_MS, PEEK_HOVER_MS, PeekTarget } from '../ui/Peek';
import { PlayerPeek, PlayerPeekCard, playerPeekActions } from '../ui/PlayerPeek';

/** A desk with a mouse: the hover card answers only (hover: hover) and (pointer: fine) (motion audit 2026-12-03, Lane 5). */
function finePointer() {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: query === '(hover: hover) and (pointer: fine)', media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
}

// jsdom has no PointerEvent: a MouseEvent carrying pointerType stands in, so the handlers can tell touch from mouse.
beforeAll(() => {
  if (typeof window.PointerEvent === 'undefined') {
    class FakePointer extends MouseEvent {
      pointerType: string;
      isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'mouse';
        this.isPrimary = init.isPrimary ?? true;
      }
    }
    (window as unknown as { PointerEvent: typeof FakePointer }).PointerEvent = FakePointer;
  }
});
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  hapticSpy.mockReset();
});

const PLAYER = { id: 'p-theo', name: 'Theo Marchetti', sub: 'Senior', lastRound: { score: 70, toPar: -2, label: 'Oakmont CC · Sun, Oct 12' }, avg: 70.9, trend: [72, 71, 70], reason: 'No round in 9 days' };

function Harness({ onRow = () => {} }: { onRow?: () => void }) {
  return (
    <LazyMotion features={domAnimation}>
      <PlayerPeek player={PLAYER}>
        <button type="button" onClick={onRow}>
          Theo Marchetti
        </button>
      </PlayerPeek>
    </LazyMotion>
  );
}

const row = () => screen.getByRole('button', { name: 'Theo Marchetti' });

describe('press-and-hold peek (P003-C1 primitive)', () => {
  it('CH-1830: a hold opens the card and its actions, ticks once, and swallows the tap it ends with', () => {
    const onRow = vi.fn();
    render(<Harness onRow={onRow} />);
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    // A long press lifting the card plays `lift` (haptics v2; it was `press`, motion audit 2026-12-03, L4).
    expect(hapticSpy).toHaveBeenCalledWith('lift');
    const dialog = document.querySelector('dialog.ch-peek')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(screen.getByRole('menu', { name: 'Theo Marchetti actions' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Message' }).getAttribute('href')).toBe('/golf/dashboard/messages?player=p-theo');
    fireEvent.pointerUp(row(), { pointerType: 'touch' });
    fireEvent.click(row());
    expect(onRow).not.toHaveBeenCalled();
    // The next tap is the row's again.
    fireEvent.click(row());
    expect(onRow).toHaveBeenCalledTimes(1);
  });

  it('CH-1830: the lift that ends the hold neither closes the peek nor fires an action; the next tap is the row’s again', () => {
    const onRow = vi.fn();
    render(<Harness onRow={onRow} />);
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    const dialog = document.querySelector('dialog.ch-peek')!;
    // The finger comes up over the peek: its click lands on the backdrop, or on an action under it.
    fireEvent.click(dialog);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }));
    expect(dialog.hasAttribute('open')).toBe(true);
    act(() => {
      window.dispatchEvent(new Event('pointerup'));
      vi.advanceTimersByTime(1);
    });
    // Now a tap outside closes it: one that begins on the dim (component behaviour audit 2026-12-03, D1).
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    act(() => vi.advanceTimersByTime(500));
    expect(dialog.hasAttribute('open')).toBe(false);
    // The hold's swallow was never used (the lift ended on the peek): the next tap on the row is the row's.
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(row(), { pointerType: 'touch' });
    fireEvent.click(row());
    expect(onRow).toHaveBeenCalledTimes(1);
  });

  it('a row that lifts opens its card as the finger comes up: the click of letting go presses nothing, the next tap does', () => {
    const onMessage = vi.fn();
    render(
      <LazyMotion features={domAnimation}>
        <PeekTarget label="Theo Marchetti" card={() => null} actions={[{ label: 'Message', onSelect: onMessage }]} lift={{ lift: () => true, drag: vi.fn(), settle: vi.fn() }}>
          <button type="button">Theo Marchetti</button>
        </PeekTarget>
      </LazyMotion>,
    );
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    fireEvent.pointerUp(row(), { pointerType: 'touch', isPrimary: true });
    const dialog = document.querySelector('dialog.ch-peek')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    // The browser's own click after a touch counts one press; a key or a screen reader's counts none.
    fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }), { detail: 1 });
    act(() => vi.advanceTimersByTime(100));
    expect(onMessage).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'Message' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }));
    act(() => vi.advanceTimersByTime(500));
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('the card grows out of the row that was held, not out of its own middle (ALL-C17)', () => {
    const size = (name: 'offsetWidth' | 'offsetHeight' | 'offsetLeft', v: number) => vi.spyOn(HTMLElement.prototype, name, 'get').mockReturnValue(v);
    const spies = [size('offsetWidth', 360), size('offsetHeight', 300), size('offsetLeft', 16)];
    render(<Harness />);
    const target = row().closest<HTMLElement>('.ch-peek-target')!;
    for (const el of [target, ...target.children]) el.getBoundingClientRect = () => new DOMRect(16, 200, 360, 60);
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 40, clientY: 210 });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    const panel = document.querySelector<HTMLElement>('.ch-peek__panel')!;
    // The row's centre is (196, 230); the card stands at (16, 200).
    expect(panel.style.top).toBe('200px');
    expect(panel.style.transformOrigin).toBe('180px 30px');
    for (const s of spies) s.mockRestore();
  });

  it('CH-1830: a drag past the slop or an early lift is a scroll or a tap, not a hold', () => {
    render(<Harness />);
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(row(), { pointerType: 'touch', clientX: 10, clientY: 30 });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    expect(document.querySelector('dialog.ch-peek')!.hasAttribute('open')).toBe(false);
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(row(), { pointerType: 'touch' });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    expect(document.querySelector('dialog.ch-peek')!.hasAttribute('open')).toBe(false);
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('CH-1831: resting the mouse opens the hover card after its delay; Esc puts it away', () => {
    finePointer();
    render(<Harness />);
    fireEvent.pointerOver(row(), { pointerType: 'mouse' });
    fireEvent.pointerEnter(row(), { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(PEEK_HOVER_MS - 50));
    expect(document.querySelector('.ch-hovercard')).toBeNull();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole('dialog', { name: 'Theo Marchetti' }).className).toContain('ch-hovercard');
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    // It leaves on its fade (OVL-10), taking no pointer or focus on the way out; ui/__tests__/hovercard-exit.test.tsx
    // watches it go on the real frame clock, which this file's fake timers hold still.
    expect(document.querySelector('.ch-hovercard')!.hasAttribute('inert')).toBe(true);
  });

  it('a disabled target is only its child', () => {
    render(
      <PeekTarget label="x" card={() => 'card'} disabled>
        <button type="button">Theo Marchetti</button>
      </PeekTarget>,
    );
    fireEvent.pointerDown(row(), { pointerType: 'touch', isPrimary: true });
    act(() => vi.advanceTimersByTime(PEEK_HOLD_MS + 10));
    expect(document.querySelector('dialog.ch-peek')!.hasAttribute('open')).toBe(false);
  });
});

describe('the player peek card (CH-1832)', () => {
  it('shows the reason, the last round and the average, and its actions only prefill or open pages', () => {
    render(<PlayerPeekCard p={PLAYER} />);
    expect(screen.getByText('No round in 9 days')).toBeTruthy();
    expect(screen.getByText('Oakmont CC · Sun, Oct 12')).toBeTruthy();
    expect(screen.getByText('70.9')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Last 3 scores, coming down' })).toBeTruthy();
    expect(playerPeekActions(PLAYER).map((a) => a.href)).toEqual([
      '/golf/dashboard/messages?player=p-theo',
      '/golf/dashboard/stats?player=p-theo',
      '/golf/dashboard/calendar?new=1&with=p-theo',
      '/golf/dashboard/coachhelm?view=deep-dive&player=p-theo',
    ]);
  });

  // Owner, 2026-10-31: "last round played and there was just no data there". A page that loaded no rounds (Calendar,
  // Messages) leaves the figures out; null still says the player has none.
  it('draws no Last round or Average the page did not load, and "—" only when there is none', () => {
    const { unmount } = render(<PlayerPeekCard p={{ id: 'p-theo', name: 'Theo Marchetti', sub: 'Junior' }} />);
    expect(screen.queryByText('Last round')).toBeNull();
    expect(screen.queryByText('Average')).toBeNull();
    unmount();
    render(<PlayerPeekCard p={{ id: 'p-theo', name: 'Theo Marchetti', lastRound: null, avg: null }} />);
    expect(screen.getByText('Last round')).toBeTruthy();
    expect(screen.getByText('Average')).toBeTruthy();
  });
});
