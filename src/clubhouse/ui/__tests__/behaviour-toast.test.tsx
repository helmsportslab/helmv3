import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import postcss from 'postcss';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Article XVII (component behaviour audit, 3 Dec 2026), toast rows. References: React Aria Toast (a labelled region
 * reachable from the keyboard; focus moves on to the next toast when one closes), Sonner (Alt+T; a paused timer), the
 * constitution's "at least 5 s". Matrix rows T1-T9.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import { ToastProvider, useToast, type ToastInput } from '../Toast';

let show!: (t: ToastInput) => void;
function Capture() {
  const toast = useToast();
  useEffect(() => {
    show = toast;
  }, [toast]);
  return null;
}
function Harness() {
  return (
    // No motion features: a leaving toast is gone at once, so the clock is what is measured.
    <>
      <button type="button">Where I was</button>
      <ToastProvider>
        <Capture />
      </ToastProvider>
    </>
  );
}
const hide = (state: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  hide('visible');
  await act(async () => {
    vi.runOnlyPendingTimers();
  });
  cleanup();
  vi.useRealTimers();
});

describe('how long a toast stays (T1-T4)', () => {
  it('T1 a confirmation stays at least 5 seconds', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved' }));
    act(() => vi.advanceTimersByTime(4999));
    expect(screen.getByText('Saved')).toBeTruthy();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('T2 its clock waits while the pointer rests on it', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved' }));
    const card = screen.getByText('Saved').closest('.ch-toast')!;
    fireEvent.pointerOver(card, { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Saved')).toBeTruthy();
  });

  it('T3 its clock waits while keyboard focus is inside it', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved' }));
    act(() => screen.getByRole('button', { name: 'Dismiss notification' }).focus());
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Saved')).toBeTruthy();
  });

  it('T4 its clock waits while the page is hidden (the app in the background, the phone locked)', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved' }));
    act(() => vi.advanceTimersByTime(1000));
    hide('hidden');
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Saved')).toBeTruthy();
    hide('visible');
    // Back in view, it has what was left (and never less than a moment to read it).
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('Saved')).toBeTruthy();
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.queryByText('Saved')).toBeNull();
  });
});

describe('what a screen reader hears (T5)', () => {
  it('T5 a toast is announced by one live region, never by a live region inside another', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved' }));
    act(() => show({ title: 'Couldn’t save', tone: 'error' }));
    const live = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]';
    const regions = Array.from(document.querySelectorAll<HTMLElement>(live)).filter((el) => el.closest('.ch-toasts'));
    for (const r of regions) expect(r.parentElement?.closest(live)).toBeNull();
    // Each toast says its words once.
    expect(regions.filter((r) => r.textContent?.includes('Saved'))).toHaveLength(1);
    expect(regions.filter((r) => r.textContent?.includes('Couldn’t save'))).toHaveLength(1);
  });
});

describe('the keyboard reaches it (T6-T8, React Aria Toast, Sonner)', () => {
  it('T6 the stack is a labelled region while it holds a toast', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved' }));
    expect(screen.getByRole('region', { name: 'Notifications' })).toBeTruthy();
  });

  it('T7 Alt+T moves focus into the toasts (the newest first), from anywhere on the page', () => {
    render(<Harness />);
    act(() => show({ title: 'Saved', action: { label: 'Undo', run: () => {} } }));
    screen.getByRole('button', { name: 'Where I was' }).focus();
    // Sonner's shortcut, read by its physical key so a Mac's Option+T (which types a dagger) still counts.
    fireEvent.keyDown(document.activeElement!, { key: '†', code: 'KeyT', altKey: true });
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(region.contains(document.activeElement)).toBe(true);
  });

  it('T8 Undo pressed from the keyboard hands focus back to where it was', () => {
    render(<Harness />);
    const where = screen.getByRole('button', { name: 'Where I was' });
    where.focus();
    const undo = vi.fn();
    act(() => show({ title: 'Removed', action: { label: 'Undo', run: undo } }));
    const key = screen.getByRole('button', { name: 'Undo' });
    act(() => key.focus());
    fireEvent.click(key);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(where);
  });

  it('T8 closing a toast from the keyboard moves focus to the next toast, and from the last one back where it was', () => {
    render(<Harness />);
    act(() => show({ title: 'First', tone: 'error' }));
    act(() => show({ title: 'Second', tone: 'error' }));
    const where = screen.getByRole('button', { name: 'Where I was' });
    where.focus();
    const closes = () => screen.getAllByRole('button', { name: 'Dismiss notification' });
    act(() => closes()[1]!.focus());
    fireEvent.keyDown(closes()[1]!, { key: 'Escape' });
    expect(screen.queryByText('Second')).toBeNull();
    const next = screen.getByText('First').closest('.ch-toast')!;
    expect(next.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByText('First')).toBeNull();
    expect(document.activeElement).toBe(where);
  });
});

describe('a toast that never times out has a visible close on a phone (T9, WCAG 2.2.1 and 2.5.7)', () => {
  const sheet = (file: string) => postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles', file), 'utf8'));
  it('T9 an error toast keeps its Dismiss X on touch screens, the Messages pill included', () => {
    // ui.css shows the X for a pointer that hovers or a coarse one (a finger).
    let shown = false;
    sheet('ui.css').walkAtRules('media', (at) => {
      if (!/pointer:\s*coarse/.test(at.params)) return;
      at.walkRules((r) => {
        if (r.selector.split(',').some((s) => s.trim() === '.ch-toast__close')) r.walkDecls('display', (d) => void (shown ||= d.value !== 'none'));
      });
    });
    expect(shown).toBe(true);
    // A rule that hides it in the pill must spare an error toast, which has no clock and nothing else to close it but a swipe.
    sheet('messages.css').walkRules((r) => {
      if (!r.selector.includes('.ch-toast__close')) return;
      let hides = false;
      r.walkDecls('display', (d) => void (hides ||= d.value === 'none'));
      if (!hides) return;
      for (const s of r.selector.split(',').filter((x) => x.includes('.ch-toast__close'))) expect(s, s).toMatch(/:not\(\.ch-toast--error\)/);
    });
  });
});
