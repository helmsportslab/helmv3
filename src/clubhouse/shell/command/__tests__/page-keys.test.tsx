import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asCommandDesk } from '../../../__tests__/command-desk';
import '../../../__tests__/dialog-polyfill';
import { ShortcutsSheet } from '../ShortcutsSheet';
import { CH_ONE_KEY_STORAGE_KEY, resetOneKey, setOneKey } from '../one-key';
import { usePageKeys, type ChPageKey, type ChPageLetters } from '../page-keys';

const KEYS: readonly ChPageKey[] = [{ label: 'Go to today', keys: ['T'] }];
// The sheet's own props, spread so the `role` prop (a Clubhouse role) isn't read as an ARIA role.
const SHEET = { open: true, onClose: () => {}, role: 'coach' as const, apple: true };
const Sheet = () => (
  <LazyMotion features={domAnimation}>
    <ShortcutsSheet {...SHEET} />
  </LazyMotion>
);
function Page({ name }: { name: string }) {
  usePageKeys(name, KEYS);
  return null;
}

describe('the shortcuts sheet is page-aware (B11)', () => {
  it('lists the open screen’s own keys under its name, and drops them when the screen goes', () => {
    const { rerender } = render(
      <>
        <Page name="Calendar" />
        <Sheet />
      </>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const section = within(sheet).getByRole('heading', { name: 'On Calendar' }).closest('section')!;
    expect(within(section).getByText('Go to today')).toBeInTheDocument();
    rerender(<Sheet />);
    expect(within(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).queryByRole('heading', { name: /^On / })).toBeNull();
  });
});

describe('#2874 a page’s one-key shortcuts pass one guard', () => {
  let restore: () => void = () => {};
  beforeEach(() => {
    window.localStorage.removeItem(CH_ONE_KEY_STORAGE_KEY);
    resetOneKey();
    restore = asCommandDesk();
  });
  afterEach(() => {
    cleanup();
    restore();
  });

  const LETTERS: readonly ChPageKey[] = [{ label: 'Refresh now', keys: ['R'] }];
  function LetterPage({ letters, children }: { letters: ChPageLetters | null; children?: React.ReactNode }) {
    usePageKeys('Live', LETTERS, letters);
    return <>{children}</>;
  }
  /** Sends a key to `target` and says whether something used it. */
  const press = (k: string, target: Element | Window = window, init: KeyboardEventInit = {}) => {
    let notUsed = true;
    act(() => {
      notUsed = fireEvent.keyDown(target, { key: k, ...init });
    });
    return !notUsed;
  };

  it('fires on the desk, with Shift too, and marks the key used', () => {
    const r = vi.fn();
    render(<LetterPage letters={{ r }} />);
    expect(press('r')).toBe(true);
    expect(press('R', window, { shiftKey: true })).toBe(true);
    expect(r).toHaveBeenCalledTimes(2);
    // A letter the page has no handler for is left alone.
    expect(press('x')).toBe(false);
  });

  it('does nothing when one-key shortcuts are off on this device, and fires again once they are on', () => {
    const r = vi.fn();
    render(<LetterPage letters={{ r }} />);
    act(() => setOneKey(false));
    expect(press('r')).toBe(false);
    expect(r).not.toHaveBeenCalled();
    act(() => setOneKey(true));
    press('r');
    expect(r).toHaveBeenCalledTimes(1);
  });

  it('does nothing with focus on a dialog’s button, in a menu, in a field, or with any modal open', () => {
    const r = vi.fn();
    render(
      <LetterPage letters={{ r }}>
        <div role="dialog" aria-label="Round">
          <button type="button">Close</button>
        </div>
        <div role="menu">
          <button type="button" role="menuitem">
            Sort
          </button>
        </div>
        <input aria-label="Notes" />
      </LetterPage>,
    );
    press('r', screen.getByRole('button', { name: 'Close' }));
    press('r', screen.getByRole('menuitem', { name: 'Sort' }));
    press('r', screen.getByLabelText('Notes'));
    expect(r).not.toHaveBeenCalled();
    cleanup();
    render(
      <LetterPage letters={{ r }}>
        <dialog open aria-label="Confirm">
          <button type="button">OK</button>
        </dialog>
      </LetterPage>,
    );
    // From the dialog's button, and from the page behind it (focus left on body).
    press('r', screen.getByRole('button', { name: 'OK' }));
    press('r');
    expect(r).not.toHaveBeenCalled();
  });

  it('does nothing with Cmd, Ctrl or Alt held, held down, or a key a control already used', () => {
    const r = vi.fn();
    render(<LetterPage letters={{ r }} />);
    press('r', window, { metaKey: true });
    press('r', window, { ctrlKey: true });
    press('r', window, { altKey: true });
    press('r', window, { repeat: true });
    const used = (e: KeyboardEvent) => e.preventDefault();
    window.addEventListener('keydown', used, true);
    press('r');
    window.removeEventListener('keydown', used, true);
    expect(r).not.toHaveBeenCalled();
  });

  it('a handler that declines leaves the key unused', () => {
    render(<LetterPage letters={{ r: () => false }} />);
    expect(press('r')).toBe(false);
  });

  it('follows the command layer’s desk gate: nothing fires where it and its sheet are off (a phone, an iPad without hover)', () => {
    restore();
    const r = vi.fn();
    render(<LetterPage letters={{ r }} />);
    expect(press('r')).toBe(false);
    expect(r).not.toHaveBeenCalled();
  });

  it('uses the handler of the latest render', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<LetterPage letters={{ r: first }} />);
    rerender(<LetterPage letters={{ r: second }} />);
    press('r');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    rerender(<LetterPage letters={null} />);
    press('r');
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('#2874 the sheet’s one-key switch', () => {
  beforeEach(() => {
    window.localStorage.removeItem(CH_ONE_KEY_STORAGE_KEY);
    resetOneKey();
  });
  afterEach(cleanup);

  it('reads and writes the device preference, which a page letter then follows', () => {
    const restore = asCommandDesk();
    const n = vi.fn();
    const NewEvent = () => {
      usePageKeys('Home', [{ label: 'New event', keys: ['N'] }] as const, { n });
      return null;
    };
    render(
      <>
        <NewEvent />
        <Sheet />
      </>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(sheet.textContent).toContain('Shortcuts with ⌘ always work.');
    const toggle = within(sheet).getByRole('switch', { name: 'One-key shortcuts' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    act(() => void fireEvent.click(toggle));
    expect(window.localStorage.getItem(CH_ONE_KEY_STORAGE_KEY)).toBe('off');
    // The sheet is a modal, so take it away and press N on the page.
    cleanup();
    render(<NewEvent />);
    act(() => void fireEvent.keyDown(window, { key: 'n' }));
    expect(n).not.toHaveBeenCalled();
    restore();
  });
});
