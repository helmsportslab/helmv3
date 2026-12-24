import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChClass, ChTerm, ChWeek } from '../../../data/classes-shape';
import { expectDeclaredKeyboards, expectDigitPad, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { ClassForm } from '../ClassForm';
import '../../../__tests__/dialog-polyfill';

vi.mock('../../../lib/use-clock', () => ({ useChClock: () => '12' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
// The phone: the time pickers are keys there, so Return walks the typed fields only.
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => true }));

// Layer 3 of the input-keyboards test method (2026-12-03): Add or edit a class.
beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const TERM: ChTerm = { label: 'Fall 2026', forNew: 'Fall 2026', start: '2026-08-20', end: '2026-12-15', week: 11, weeks: 17, startsIn: null, progress: 0.612 };
const WEEK: ChWeek = { dates: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'], events: [], error: false };
const BIOL = { id: 'c1', code: 'BIOL 1010', name: 'Biology', days: ['M', 'W'], start: '09:05', end: '09:55', location: 'Science Hall', instructor: null, credits: 3, semester: 'Fall 2026', tone: 'mist' } as unknown as ChClass;

function draw() {
  const onSave = vi.fn();
  render(<ClassForm open editing={BIOL} classes={[BIOL]} term={TERM} week={WEEK} saving={false} onSave={onSave} onClose={vi.fn()} />);
  const sheet = screen.getByRole('dialog');
  const field = (name: RegExp) => within(sheet).getByLabelText(name) as HTMLInputElement;
  return { sheet, field, onSave };
}

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('the class form · keyboards', () => {
  it('names each keyboard: a code, the digit pad for credits, a name, text, and notes', () => {
    const { sheet, field } = draw();
    expectDeclaredKeyboards(sheet);
    expectKeyboard(field(/^Course code/), { inputMode: 'text', autoCapitalize: 'characters', enterKeyHint: 'next' });
    expectDigitPad(field(/^Credits/));
    expectKeyboard(field(/^Course name/), { inputMode: 'text', autoCapitalize: 'sentences' });
    expectKeyboard(field(/^Instructor/), { inputMode: 'text', autoCapitalize: 'words', autoComplete: 'off' });
    expectKeyboard(field(/^Building/), { inputMode: 'text' });
    expectKeyboard(field(/^Room/), { inputMode: 'text', enterKeyHint: 'done' });
    expectKeyboard(field(/^Notes/), { inputMode: 'text', enterKeyHint: 'enter' });
  });

  it('Next walks code → credits → name → instructor → building → room, and saves nothing', async () => {
    const u = user();
    const { field, onSave } = draw();
    await u.click(field(/^Course code/));
    for (const next of [/^Credits/, /^Course name/, /^Instructor/, /^Building/, /^Room/]) {
      await u.keyboard('{Enter}');
      expect(document.activeElement).toBe(field(next));
    }
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Done on the room saves the class once', async () => {
    const u = user();
    const { field, onSave } = draw();
    const submits = vi.fn();
    field(/^Room/).form!.addEventListener('submit', submits);
    await u.click(field(/^Room/));
    await u.keyboard('{Control>}a{/Control}111{Enter}');
    await act(async () => {
      vi.runOnlyPendingTimers();
    });
    expect(submits).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]![0]).toMatchObject({ code: 'BIOL 1010', room: expect.stringContaining('111') });
  });

  it('Return in the notes starts a new line and saves nothing', async () => {
    const u = user();
    const { field, onSave } = draw();
    const notes = field(/^Notes/) as unknown as HTMLTextAreaElement;
    await u.click(notes);
    await u.keyboard('Lab on Weds{Enter}Bring goggles');
    expect(notes.value).toContain('Lab on Weds\nBring goggles');
    expect(onSave).not.toHaveBeenCalled();
  });
});
