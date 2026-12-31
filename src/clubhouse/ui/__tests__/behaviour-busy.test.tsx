import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Article XVII (component behaviour audit, 3 Dec 2026), Button rows. Reference: React Aria Button and usePress, Geist's
 * button. A key that is busy stays focusable and says so (`aria-busy`, `aria-disabled`), keeps its name, and fires once;
 * a press fires on release over the key. Matrix: helm-audit-runs/2026-12-03-component-behaviour/MATRIX.md, rows B1-B9.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
const csv = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('../../lib/csv', () => ({ saveCsv: csv.save }));

import '../../__tests__/dialog-polyfill';
import { Button } from '../Button';
import { ConfirmAction } from '../ConfirmAction';
import { ExportButton } from '../ExportButton';
import { Stepper } from '../Stepper';
import { ToastProvider } from '../Toast';

beforeEach(() => {
  // user-event waits on real timeouts between its steps; the clock moves with it.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(async () => {
  await act(async () => {
    vi.runOnlyPendingTimers();
  });
  cleanup();
  vi.useRealTimers();
  csv.save.mockReset();
});

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

describe('Button while busy (B1-B4, React Aria Button)', () => {
  it('B1 stays focusable: aria-busy and aria-disabled, not the disabled attribute', async () => {
    render(
      <>
        <button type="button">Before</button>
        <Button variant="primary" busy onClick={() => {}}>
          Save
        </Button>
      </>,
    );
    const key = screen.getByRole('button', { name: 'Save' });
    expect(key).toHaveAttribute('aria-busy', 'true');
    expect(key).toHaveAttribute('aria-disabled', 'true');
    expect(key).not.toBeDisabled();
    screen.getByRole('button', { name: 'Before' }).focus();
    await user().tab();
    expect(document.activeElement).toBe(key);
  });

  it('B2 keeps its label as its accessible name while busy', () => {
    render(
      <Button busy onClick={() => {}}>
        Delete round
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Delete round' })).toBeTruthy();
  });

  it('B3 cannot fire twice: a click, Enter and Space on a busy key run nothing, and a busy submit key sends no form', async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" busy onClick={onClick}>
          Save
        </Button>
      </form>,
    );
    const key = screen.getByRole('button', { name: 'Save' });
    const u = user();
    await u.click(key);
    key.focus();
    await u.keyboard('{Enter}');
    await u.keyboard(' ');
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('B4 a key that goes busy under the focus keeps the focus (VoiceOver and the keyboard keep their place)', async () => {
    function Saver() {
      const [busy, setBusy] = useState(false);
      return (
        <Button busy={busy} onClick={() => setBusy(true)}>
          Save
        </Button>
      );
    }
    render(<Saver />);
    const key = screen.getByRole('button', { name: 'Save' });
    key.focus();
    await user().keyboard('{Enter}');
    expect(key).toHaveAttribute('aria-busy', 'true');
    expect(document.activeElement).toBe(key);
  });

  it('B5 a press fires once, on release over the key; a press that leaves the key before release fires nothing', async () => {
    const onClick = vi.fn();
    render(
      <>
        <Button onClick={onClick}>Save</Button>
        <p>Elsewhere</p>
      </>,
    );
    const key = screen.getByRole('button', { name: 'Save' });
    const u = user();
    await u.click(key);
    expect(onClick).toHaveBeenCalledTimes(1);
    // Down on the key, up somewhere else: the browser sends no click to the key.
    await u.pointer([{ keys: '[MouseLeft>]', target: key }, { target: screen.getByText('Elsewhere') }, { keys: '[/MouseLeft]', target: screen.getByText('Elsewhere') }]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('ExportButton (B6-B7)', () => {
  const file = () => ({ name: 'rounds.csv', head: ['a'], rows: [[1]] });

  it('B6 busy keeps its name ("Export") and stays focusable; the "Exporting…" words are a status, not the key’s name', async () => {
    let finish!: (v: 'downloaded') => void;
    csv.save.mockImplementation(() => new Promise((r) => (finish = r)));
    render(
      <ToastProvider>
        <ExportButton file={file} done={() => 'Exported'} failed="Couldn’t export" code="CH-0001" busyCode="CH-0002" surface="test" />
      </ToastProvider>,
    );
    const key = screen.getByRole('button', { name: 'Export' });
    await user().click(key);
    expect(screen.getByRole('button', { name: 'Export' })).toBe(key);
    expect(key).toHaveAttribute('aria-busy', 'true');
    expect(key).not.toBeDisabled();
    await act(async () => finish('downloaded'));
  });

  it('B7 two quick presses build and save the file once', async () => {
    let finish!: (v: 'downloaded') => void;
    csv.save.mockImplementation(() => new Promise((r) => (finish = r)));
    const build = vi.fn(file);
    render(
      <ToastProvider>
        <ExportButton file={build} done={() => 'Exported'} failed="Couldn’t export" code="CH-0001" surface="test" />
      </ToastProvider>,
    );
    const key = screen.getByRole('button', { name: 'Export' });
    // Two clicks in one task, before React has drawn the busy state.
    act(() => {
      key.click();
      key.click();
    });
    // The file is built, then saved, after a microtask: let the run reach the save before it lands.
    await act(async () => {});
    await act(async () => finish('downloaded'));
    expect(build).toHaveBeenCalledTimes(1);
    expect(csv.save).toHaveBeenCalledTimes(1);
  });

  it('B7c a double tap saves one file when the first is out before the second lands, and a later press saves again', async () => {
    csv.save.mockResolvedValue('downloaded');
    render(
      <ToastProvider>
        <ExportButton file={file} done={() => 'Exported'} failed="Couldn’t export" code="CH-0001" surface="test" />
      </ToastProvider>,
    );
    const key = screen.getByRole('button', { name: 'Export' });
    await act(async () => key.click());
    expect(csv.save).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(150));
    await act(async () => key.click());
    expect(csv.save).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(1000));
    await act(async () => key.click());
    expect(csv.save).toHaveBeenCalledTimes(2);
  });

  it('B7b the icon key (a phone toolbar) is busy the same way: focusable, aria-busy, one run', async () => {
    let finish!: (v: 'downloaded') => void;
    csv.save.mockImplementation(() => new Promise((r) => (finish = r)));
    const build = vi.fn(file);
    render(
      <ToastProvider>
        <ExportButton icon="Export rounds" file={build} done={() => 'Exported'} failed="Couldn’t export" code="CH-0001" surface="test" />
      </ToastProvider>,
    );
    const key = screen.getByRole('button', { name: 'Export rounds' });
    await user().click(key);
    expect(key).not.toBeDisabled();
    expect(key).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(key);
    await act(async () => finish('downloaded'));
    expect(build).toHaveBeenCalledTimes(1);
  });
});

describe('ConfirmAction while busy (B8, Radix AlertDialog)', () => {
  function Harness({ onClose }: { onClose: () => void }) {
    return <ConfirmAction open busy title="Delete this round?" confirm="Delete round" onConfirm={() => {}} onClose={onClose} />;
  }

  it('B8 Escape, the backdrop and Cancel do not close it mid-delete; Cancel stays focusable', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this round?' });
    act(() => void dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel).not.toBeDisabled();
    expect(cancel).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(cancel);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Stepper at its ends (B9, React Aria NumberField)', () => {
  it('B9 Enter on "More" up to the maximum keeps the focus on the key, not the page body', async () => {
    function Harness() {
      const [v, setV] = useState(8);
      return <Stepper label="Minutes" value={v} onChange={setV} min={0} max={10} />;
    }
    render(<Harness />);
    const more = screen.getByRole('button', { name: 'More minutes' });
    more.focus();
    const u = user();
    await u.keyboard('{Enter}');
    await u.keyboard('{Enter}');
    expect(screen.getByRole('spinbutton', { name: 'Minutes' })).toHaveAttribute('aria-valuenow', '10');
    expect(document.activeElement).toBe(more);
    expect(more).toHaveAttribute('aria-disabled', 'true');
    // At the end it does nothing.
    await u.keyboard('{Enter}');
    expect(screen.getByRole('spinbutton', { name: 'Minutes' })).toHaveAttribute('aria-valuenow', '10');
  });
});
