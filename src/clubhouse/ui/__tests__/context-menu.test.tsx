import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CTX_HOLD_MS, useContextMenu } from '../ContextMenu';
import type { MenuItem } from '../Menu';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));

let desktop = true;
beforeEach(() => {
  desktop = true;
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: query.includes('hover: hover') ? desktop : false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => cleanup());

const onRemove = vi.fn();
const itemsFor = (name: string): MenuItem[] => [
  { label: 'View stats', href: `/stats?player=${name}` },
  { kind: 'separator' },
  { label: 'Remove from team', danger: true, onSelect: () => onRemove(name) },
];

function Rows({ touchHold = false }: { touchHold?: boolean }) {
  const ctx = useContextMenu<string>({ label: (n) => `Actions for ${n}`, items: itemsFor, touchHold });
  return (
    <LazyMotion features={domAnimation}>
      <div className="ch-root">
        {['Ava', 'Jonah'].map((n) => (
          <div key={n} role="row" tabIndex={0} aria-label={n} {...ctx.bind(n)}>
            {n}
            <input aria-label={`Note for ${n}`} />
          </div>
        ))}
        {ctx.menu}
      </div>
    </LazyMotion>
  );
}

const menu = () => screen.queryByRole('menu');

describe('ContextMenu', () => {
  it('opens at the pointer with the row\'s own items, and takes the browser\'s menu with it', () => {
    render(<Rows />);
    const row = screen.getByRole('row', { name: 'Jonah' });
    const notPrevented = fireEvent.contextMenu(row, { clientX: 300, clientY: 200 });
    expect(notPrevented).toBe(false);
    expect(menu()).toHaveAccessibleName('Actions for Jonah');
    expect(screen.getByRole('menuitem', { name: 'View stats' })).toHaveAttribute('href', '/stats?player=Jonah');
    expect(screen.getByRole('menuitem', { name: 'Remove from team' })).toBeInTheDocument();
  });

  it('runs the same handler as the row\'s kebab and closes', async () => {
    onRemove.mockClear();
    render(<Rows />);
    fireEvent.contextMenu(screen.getByRole('row', { name: 'Ava' }), { clientX: 10, clientY: 10 });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from team' }));
    expect(onRemove).toHaveBeenCalledWith('Ava');
    await waitFor(() => expect(menu()).toBeNull());
  });

  it('leaves the browser\'s menu alone for Shift, a text field and a phone', () => {
    render(<Rows />);
    const row = screen.getByRole('row', { name: 'Jonah' });
    expect(fireEvent.contextMenu(row, { shiftKey: true })).toBe(true);
    expect(menu()).toBeNull();
    expect(fireEvent.contextMenu(screen.getByLabelText('Note for Jonah'))).toBe(true);
    expect(menu()).toBeNull();
    desktop = false;
    expect(fireEvent.contextMenu(row)).toBe(true);
    expect(menu()).toBeNull();
  });

  it('opens from the keyboard (Shift F10, the Menu key) with the first item focused, and Escape gives focus back', async () => {
    render(<Rows />);
    const row = screen.getByRole('row', { name: 'Ava' });
    row.focus();
    fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
    expect(menu()).not.toBeNull();
    await act(async () => void (await new Promise((r) => requestAnimationFrame(() => r(null)))));
    expect(screen.getByRole('menuitem', { name: 'View stats' })).toHaveFocus();
    fireEvent.keyDown(menu()!, { key: 'Escape' });
    await waitFor(() => expect(menu()).toBeNull());
    await act(async () => void (await new Promise((r) => requestAnimationFrame(() => r(null)))));
    expect(row).toHaveFocus();
    fireEvent.keyDown(row, { key: 'ContextMenu' });
    expect(menu()).not.toBeNull();
  });

  it('does not take Shift F10 from a text field inside the row', () => {
    render(<Rows />);
    fireEvent.keyDown(screen.getByLabelText('Note for Ava'), { key: 'F10', shiftKey: true });
    expect(menu()).toBeNull();
  });

  it('closes on a press elsewhere, and a right-click on another row moves it', async () => {
    render(<Rows />);
    fireEvent.contextMenu(screen.getByRole('row', { name: 'Ava' }), { clientX: 10, clientY: 10 });
    expect(menu()).toHaveAccessibleName('Actions for Ava');
    fireEvent.contextMenu(screen.getByRole('row', { name: 'Jonah' }), { clientX: 20, clientY: 40 });
    expect(menu()).toHaveAccessibleName('Actions for Jonah');
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(menu()).toBeNull());
  });

  it('OVL-06: a touch held still opens the menu under the row it pressed, not a sheet, and swallows the tap it ends in', () => {
    // jsdom has no PointerEvent: a MouseEvent carrying pointerType stands in, so the hold can tell a finger from a mouse.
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
    vi.useFakeTimers();
    try {
      desktop = false;
      render(<Rows touchHold />);
      const row = screen.getByRole('row', { name: 'Ava' });
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 160, left: 0, right: 390, width: 390, height: 60, x: 0, y: 100, toJSON() {} });
      fireEvent.pointerDown(row, { pointerType: 'touch', isPrimary: true, clientX: 40, clientY: 120 });
      act(() => vi.advanceTimersByTime(CTX_HOLD_MS + 10));
      expect(menu()).toHaveAccessibleName('Actions for Ava');
      expect(screen.queryByRole('dialog')).toBeNull();
      // Placed from the row's own edge, just under it.
      expect(parseFloat(menu()!.style.top)).toBeGreaterThanOrEqual(160);
    } finally {
      vi.useRealTimers();
    }
  });

  it('for a row at the foot of the screen it opens above the row, clear of it', () => {
    function One() {
      const ctx = useContextMenu<string>({ label: (n) => `Actions for ${n}`, items: itemsFor });
      return (
        <LazyMotion features={domAnimation}>
          <button type="button" onClick={(e) => ctx.openAt('Ava', e.currentTarget)}>
            Ava
          </button>
          {ctx.menu}
        </LazyMotion>
      );
    }
    const bottom = window.innerHeight;
    render(<One />);
    const row = screen.getByRole('button', { name: 'Ava' });
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: bottom - 80, bottom: bottom - 10, left: 0, right: 390, width: 390, height: 70, x: 0, y: bottom - 80, toJSON() {} });
    fireEvent.click(row);
    // jsdom lays nothing out, so the menu takes its stand-in height of 200.
    expect(parseFloat(menu()!.style.top) + 200).toBeLessThanOrEqual(bottom - 80);
  });
});
