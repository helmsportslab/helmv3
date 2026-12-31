import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChQCandidate } from '../../../data/qualifiers';
import { expectDeclaredKeyboards, expectDigitPad, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { ToastProvider } from '../../../ui/Toast';
import { AdjustSheet } from '../AdjustSheet';
import '../../../__tests__/dialog-polyfill';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers/q1/selection' }));

// Layer 3 of the input-keyboards test method (2026-12-03): Adjust a player's strokes, to par and note.
beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const ana: ChQCandidate = { playerId: 'ana', name: 'Ana Ortiz', rank: 1, toPar: 2, total: 146, rounds: 2, onScore: true, pick: null, selected: false };

function draw() {
  const writes = { correct: vi.fn(async () => ({ success: true as const, data: { notified: true } })), setEntryStatus: vi.fn(async () => ({ success: true as const })) };
  const onDone = vi.fn();
  render(
    <ToastProvider>
      <AdjustSheet open qualifierId="q1" numRounds={3} candidates={[ana]} initial="ana" writes={writes as never} onClose={vi.fn()} onDone={onDone} />
    </ToastProvider>,
  );
  const sheet = screen.getByRole('dialog');
  return { sheet, writes, onDone };
}

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('Adjust a player · keyboards', () => {
  it('strokes open the digit pad and the note is notes', () => {
    const { sheet } = draw();
    expectDeclaredKeyboards(sheet);
    expectDigitPad(within(sheet).getByLabelText('Strokes'));
    expectKeyboard(within(sheet).getByLabelText('Note'), { inputMode: 'text', enterKeyHint: 'enter' });
  });

  it('the note is drawn as a box of lines, not a one-line field', () => {
    const { sheet } = draw();
    const note = within(sheet).getByLabelText('Note');
    expect(note.classList.contains('ch-textarea')).toBe(true);
    expect(note.classList.contains('ch-input')).toBe(false);
  });

  it('Next walks strokes → to par → note; Return in the note starts a new line and saves nothing', async () => {
    const u = user();
    const { sheet, writes } = draw();
    const strokes = within(sheet).getByLabelText('Strokes');
    const toPar = within(sheet).getByLabelText('To par');
    const note = within(sheet).getByLabelText('Note') as HTMLTextAreaElement;
    await u.click(strokes);
    await u.keyboard('74{Enter}');
    expect(document.activeElement).toBe(toPar);
    await u.keyboard('2{Enter}');
    expect(document.activeElement).toBe(note);
    await u.keyboard('Scorer’s error{Enter}on 7');
    expect(note.value).toBe('Scorer’s error\non 7');
    expect(document.activeElement).toBe(note);
    await act(async () => {
      vi.runOnlyPendingTimers();
    });
    expect(writes.correct).not.toHaveBeenCalled();
  });
});
