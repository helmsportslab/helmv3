/**
 * Adjust a player when a save fails or answers late (30 Dec 2026): "Try again" never sends numbers the coach has since
 * changed, and an answer that lands after the form moved on leaves the open correction, and what was typed in it, alone.
 */
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import type { ChQCandidate, ChQSelectionData } from '../../../data/qualifiers';
import { ToastProvider } from '../../../ui/Toast';
import { QualifierSelection } from '../QualifierSelection';
import type { ChQSelectionWrites } from '../writes';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh, back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers/q1/selection' }));
beforeEach(() => refresh.mockClear());
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

const cand = (playerId: string, name: string, slots: Array<number | null>): ChQCandidate => ({ playerId, name, rank: 1, toPar: 2, total: 146, rounds: 2, onScore: true, pick: null, selected: false, slots });
const DATA: ChQSelectionData = {
  id: 'q1',
  name: 'Fall qualifier',
  status: 'in_progress',
  selectionState: 'closed',
  squad: 1,
  picks: 0,
  candidates: [cand('bea', 'Bea Lund', [77, 79]), cand('cal', 'Cal Reed', [81, 82])],
  numRounds: 2,
  roundPars: [{ number: 1, par: 72, from: 'tee', course: null, teeName: null }],
};
type Answer = { success: boolean; error?: string; data?: { notified: boolean } };
const LANDED: Answer = { success: true, data: { notified: true } };
const FAILED: Answer = { success: false };

function draw() {
  const user = userEvent.setup();
  const answers: Array<(a: Answer) => void> = [];
  const losses: Array<(e: Error) => void> = [];
  const correct = vi.fn((_id: string, _entry: { playerId: string; total: number }) => new Promise<Answer>((resolve, reject) => {
    answers.push(resolve);
    losses.push(reject);
  }));
  const writes = { correct, setEntryStatus: vi.fn() } as unknown as ChQSelectionWrites;
  // The notices belong to the shell, so they outlive the page.
  const shell = (here: boolean) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {here && <QualifierSelection data={DATA} writes={writes} />}
        </div>
      </ToastProvider>
    </LazyMotion>
  );
  const view = render(shell(true));
  const sheet = () => screen.getByRole('dialog', { name: 'Adjust a player' });
  const field = (name: string) => within(sheet()).getByLabelText(name) as HTMLInputElement;
  const strokes = async (n: string) => {
    await user.clear(field('Strokes'));
    await user.type(field('Strokes'), n);
  };
  return {
    user,
    correct,
    field,
    strokes,
    open: async () => {
      await user.click(screen.getByRole('button', { name: 'Adjust a player' }));
      await screen.findByRole('dialog', { name: 'Adjust a player' });
    },
    save: () => user.click(within(sheet()).getByRole('button', { name: 'Save correction' })),
    cancel: async () => {
      await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Adjust a player' })).toBeNull());
    },
    /** The coach goes to another page and comes back. */
    leaveAndReturn: () => {
      view.rerender(shell(false));
      view.rerender(shell(true));
    },
    /** The nth save answers. */
    answer: (n: number, a: Answer) => act(async () => answers[n]!(a)),
    /** The nth save’s answer is lost on the way back. */
    lose: (n: number) => act(async () => losses[n]!(new TypeError('Failed to fetch'))),
    /** A newer save took the old failure's notice down (31 Dec 2026), so its Try again can't be pressed. */
    noTryAgain: () => waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()),
    tryAgain: async () => user.click(await screen.findByRole('button', { name: 'Try again' })),
    sent: () => correct.mock.calls.map(([, e]) => [e.playerId, e.total]),
    closed: () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Adjust a player' })).toBeNull()),
  };
}
type Drawn = ReturnType<typeof draw>;

/** Bea's round 1 corrected to 75 and Save pressed; the answer is still out. */
async function saveBea(d: Drawn) {
  await d.open();
  await d.strokes('75');
  await d.user.type(d.field('Note'), 'Card misread');
  await d.save();
  expect(d.sent()).toEqual([['bea', 75]]);
}

describe('Try again after a failed save', () => {
  it('sends the same correction when nothing has changed, and closes the sheet once it lands', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.tryAgain();
    expect(d.sent()).toEqual([['bea', 75], ['bea', 75]]);
    await d.answer(1, LANDED);
    await d.closed();
    expect(refresh).toHaveBeenCalled();
  });

  it('sends nothing once the numbers changed, says so, and Save sends the new ones', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.strokes('76');
    await d.tryAgain();
    expect(await screen.findByText('Bea Lund’s change wasn’t sent')).toBeTruthy();
    expect(screen.getByText('You’ve edited it since. Check it, then save.')).toBeTruthy();
    expect(d.sent()).toEqual([['bea', 75]]);
    expect(d.field('Strokes').value).toBe('76');
    await d.save();
    expect(d.sent()).toEqual([['bea', 75], ['bea', 76]]);
  });

  it('takes “wasn’t sent” down once that player’s correction has saved, and leaves it up when it was another player’s', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.strokes('76');
    await d.tryAgain();
    expect(await screen.findByText('Bea Lund’s change wasn’t sent')).toBeTruthy();
    await d.user.selectOptions(d.field('Player'), 'cal');
    await d.strokes('80');
    await d.save();
    await d.answer(1, LANDED);
    await d.closed();
    expect(screen.getByText('Bea Lund’s change wasn’t sent')).toBeTruthy();
    await d.open();
    await d.strokes('76');
    await d.user.type(d.field('Note'), 'Card misread');
    await d.save();
    await d.answer(2, LANDED);
    await d.closed();
    await waitFor(() => expect(screen.queryByText('Bea Lund’s change wasn’t sent')).toBeNull());
  });

  it('sends nothing for the last player once another correction is open, and leaves it as it was', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.cancel();
    await d.open();
    await d.user.selectOptions(d.field('Player'), 'cal');
    await d.strokes('80');
    await d.tryAgain();
    expect(await screen.findByText('Bea Lund’s change wasn’t sent')).toBeTruthy();
    expect(screen.getByText('That was an earlier save. Make this change again if it’s still needed.')).toBeTruthy();
    expect(d.sent()).toEqual([['bea', 75]]);
    expect(d.field('Player').value).toBe('cal');
    expect(d.field('Strokes').value).toBe('80');
  });

  it('sends nothing when the numbers changed and the sheet was then closed', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.strokes('76');
    await d.cancel();
    await d.tryAgain();
    expect(await screen.findByText('That was an earlier save. Make this change again if it’s still needed.')).toBeTruthy();
    expect(d.sent()).toEqual([['bea', 75]]);
  });

  it('sends nothing from a page the coach has left, so it can’t undo a newer correction', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.cancel();
    d.leaveAndReturn();
    await d.open();
    await d.strokes('76');
    await d.user.type(d.field('Note'), 'Card misread');
    await d.save();
    await d.answer(1, LANDED);
    await d.closed();
    await d.noTryAgain();
    expect(d.sent()).toEqual([['bea', 75], ['bea', 76]]);
  });

  it('never says “check it, then save” over another player', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.user.selectOptions(d.field('Player'), 'cal');
    await d.tryAgain();
    expect(await screen.findByText('That was an earlier save. Make this change again if it’s still needed.')).toBeTruthy();
    expect(screen.queryByText(/Check it, then save/)).toBeNull();
    expect(d.sent()).toEqual([['bea', 75]]);
  });

  it('sends nothing once a newer save has gone out, even with the same numbers back on the form', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.strokes('76');
    await d.save();
    await d.strokes('75');
    await d.answer(1, LANDED);
    await d.noTryAgain();
    expect(d.sent()).toEqual([['bea', 75], ['bea', 76]]);
  });

  it('while offline is held to the same rule', async () => {
    const d = draw();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await d.open();
    await d.strokes('75');
    await d.user.type(d.field('Note'), 'Card misread');
    await d.save();
    expect(d.sent()).toEqual([]);
    await d.strokes('76');
    online.mockReturnValue(true);
    await d.tryAgain();
    expect(await screen.findByText('You’ve edited it since. Check it, then save.')).toBeTruthy();
    expect(d.sent()).toEqual([]);
  });

  it('comes with the player’s name and the server’s reason for the failure', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, { success: false, error: 'The squad is confirmed. Reopen the squad to change it.' });
    expect(await screen.findByText('Couldn’t save Bea Lund’s change')).toBeTruthy();
    expect(await screen.findByText('The squad is confirmed. Reopen the squad to change it.')).toBeTruthy();
  });

  it('never says “check it, then save” once the coach has switched to another kind of change', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.user.click(screen.getByRole('radio', { name: 'Withdrew' }));
    await d.tryAgain();
    expect(await screen.findByText('That was an earlier save. Make this change again if it’s still needed.')).toBeTruthy();
    expect(d.sent()).toEqual([['bea', 75]]);
  });

  it('doesn’t claim nothing changed when the answer never came', async () => {
    const d = draw();
    await saveBea(d);
    await d.lose(0);
    expect(await screen.findByText('No answer came back, so it may have saved. Try again to be sure.')).toBeTruthy();
    expect(screen.queryByText(/Nothing changed/)).toBeNull();
    await d.tryAgain();
    expect(d.sent()).toEqual([['bea', 75], ['bea', 75]]);
  });

  it('still sends the correction when the sheet was only closed', async () => {
    const d = draw();
    await saveBea(d);
    await d.answer(0, FAILED);
    await d.cancel();
    await d.tryAgain();
    expect(d.sent()).toEqual([['bea', 75], ['bea', 75]]);
  });
});

describe('a save that lands late', () => {
  it('leaves the next correction open with what was typed, refreshes the page, and that one can be saved', async () => {
    const d = draw();
    await saveBea(d);
    await d.cancel();
    await d.open();
    await d.user.selectOptions(d.field('Player'), 'cal');
    await d.strokes('80');
    await d.user.type(d.field('Note'), 'Wrong card');
    await d.answer(0, LANDED);
    expect(await screen.findByText('Round 1 corrected for Bea Lund')).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
    expect(d.field('Player').value).toBe('cal');
    expect(d.field('Strokes').value).toBe('80');
    expect(d.field('Note').value).toBe('Wrong card');
    await d.save();
    expect(d.sent()).toEqual([['bea', 75], ['cal', 80]]);
    await d.answer(1, LANDED);
    await d.closed();
  });

  it('leaves a sheet opened again open, though it holds the very same entries', async () => {
    const d = draw();
    await saveBea(d);
    await d.cancel();
    await d.open();
    await d.strokes('75');
    await d.user.type(d.field('Note'), 'Card misread');
    await d.answer(0, LANDED);
    expect(await screen.findByText('Round 1 corrected for Bea Lund')).toBeTruthy();
    expect(d.field('Note').value).toBe('Card misread');
  });

  it('leaves the sheet open when the same correction was edited meanwhile', async () => {
    const d = draw();
    await saveBea(d);
    await d.strokes('76');
    await d.answer(0, LANDED);
    expect(await screen.findByText('Round 1 corrected for Bea Lund')).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
    expect(d.field('Strokes').value).toBe('76');
  });
});
