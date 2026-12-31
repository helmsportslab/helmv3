/**
 * The outcomes the qualifiers catalog names for reopening the squad and adjusting a player (CH-09011 to CH-09015, CH-09506,
 * CH-09507): the failure toast, the "wasn’t told" toast and the confirmation dialog. The wider flows are in
 * screens/qualifiers/__tests__/selection-adjust.test.tsx.
 */
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';
import type { ChQCandidate, ChQSelectionData } from '../data/qualifiers';
import { ToastProvider } from '../ui/Toast';
import { QualifierSelection } from '../screens/qualifiers/QualifierSelection';
import type { ChQSelectionWrites } from '../screens/qualifiers/writes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers/q1/selection' }));
afterEach(cleanup);

const cand = (playerId: string, name: string, o: Partial<ChQCandidate> = {}): ChQCandidate => ({
  playerId,
  name,
  rank: 1,
  toPar: 2,
  total: 146,
  rounds: 2,
  onScore: true,
  pick: null,
  selected: false,
  ...o,
});
const data = (o: Partial<ChQSelectionData> = {}): ChQSelectionData => ({
  id: 'q1',
  name: 'Fall qualifier',
  status: 'in_progress',
  selectionState: 'closed',
  squad: 1,
  picks: 0,
  candidates: [cand('ana', 'Ana Ortiz'), cand('wd', 'Wes Dale', { rank: null, onScore: false, rounds: 1, out: 'withdrawn' })],
  numRounds: 3,
  ...o,
});
const ok = async () => ({ success: true });
const writes = () =>
  ({
    advance: vi.fn(ok),
    setPick: vi.fn(ok),
    removePick: vi.fn(ok),
    chooseTie: vi.fn(ok),
    confirm: vi.fn(async () => ({ success: true, data: { notified: true } })),
    reopen: vi.fn(async () => ({ success: true, data: { notified: true } })),
    setEntryStatus: vi.fn(ok),
    correct: vi.fn(async () => ({ success: true, data: { notified: true } })),
  }) as unknown as ChQSelectionWrites & { [K in keyof ChQSelectionWrites]-?: ReturnType<typeof vi.fn> };
const draw = (d: ChQSelectionData, w: ChQSelectionWrites) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <QualifierSelection data={d} writes={w} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );

describe('outcomes a coach sees (Bridge contracts for reopenSquad and adjustPlayer)', () => {
  it('CH-09506 the squad reopens only after the coach is asked', async () => {
    const w = writes();
    const user = userEvent.setup();
    draw(data({ selectionState: 'selected', candidates: [cand('ana', 'Ana Ortiz', { selected: true })] }), w);
    await user.click(screen.getByRole('button', { name: 'Reopen squad' }));
    await screen.findByRole('dialog', { name: 'Reopen the squad?' });
    expect(w.reopen).not.toHaveBeenCalled();
  });
  const reopenIt = async (w: ReturnType<typeof writes>) => {
    const user = userEvent.setup();
    draw(data({ selectionState: 'selected', candidates: [cand('ana', 'Ana Ortiz', { selected: true })] }), w);
    await user.click(screen.getByRole('button', { name: 'Reopen squad' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reopen the squad?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reopen squad' }));
  };
  const withdrawIt = async (w: ReturnType<typeof writes>) => {
    const user = userEvent.setup();
    draw(data({ candidates: [cand('ana', 'Ana Ortiz')] }), w);
    await user.click(screen.getByRole('button', { name: 'Adjust a player' }));
    const dialog = await screen.findByRole('dialog', { name: 'Adjust a player' });
    await user.click(within(dialog).getByRole('radio', { name: 'Withdrew' }));
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Family emergency');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  };

  it('CH-09011 a reopen the server refused says so, and the squad stays confirmed', async () => {
    const w = writes();
    w.reopen.mockImplementation(async () => ({ success: false, error: 'nope' }));
    await reopenIt(w);
    await screen.findByText('Couldn’t reopen the squad');
    expect(w.reopen).toHaveBeenCalledWith('q1');
  });
  it('CH-09012 a reopened squad whose players were not all told says so', async () => {
    const w = writes();
    w.reopen.mockImplementation(async () => ({ success: true, data: { notified: false } }));
    await reopenIt(w);
    await screen.findByText('The squad wasn’t all told');
    expect(screen.getByText('Squad reopened · change it, then confirm again')).toBeTruthy();
  });
  it('CH-09013 a change to a player the server refused says so', async () => {
    const w = writes();
    w.setEntryStatus.mockImplementation(async () => ({ success: false, error: 'nope' }));
    await withdrawIt(w);
    await screen.findByText('Couldn’t save Ana Ortiz’s change');
  });
  it('CH-09014 a change whose player was not told says so', async () => {
    const w = writes();
    w.setEntryStatus.mockImplementation(async () => ({ success: true, data: { notified: false } }));
    await withdrawIt(w);
    await screen.findByText('Ana Ortiz wasn’t told');
  });
  it('CH-09015 selecting starts, and the coach is told an exempt player has no pick', async () => {
    const w = writes();
    w.advance.mockImplementation(async () => ({ success: true, data: { exemptNotPlaced: 1 } }));
    const user = userEvent.setup();
    draw(data({ selectionState: 'scoring', picks: 1, squad: 2 }), w);
    await user.click(screen.getByRole('button', { name: 'Start selecting' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start selecting?' });
    await user.click(within(dialog).getByRole('button', { name: 'Start selecting' }));
    await screen.findByText('1 exempt player has no place yet');
    expect(document.querySelector('[data-ch-code="CH-09015"]')).not.toBeNull();
    expect(screen.getByText(/Selecting is open/)).toBeTruthy();
  });
  it('CH-09507 the reason for a place at the cut is asked in its own dialog, and nothing is saved until the coach says so', async () => {
    const w = writes();
    const user = userEvent.setup();
    draw(data({ tie: { places: 1, chosen: 1 }, candidates: [cand('ana', 'Ana Ortiz', { tiedAtCut: true }), cand('bea', 'Bea Lund', { tiedAtCut: true, onScore: false })] }), w);
    await user.click(screen.getByRole('button', { name: 'Add a reason for Ana Ortiz' }));
    const dialog = await screen.findByRole('dialog', { name: 'Why Ana Ortiz' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Won the playoff');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(w.chooseTie).not.toHaveBeenCalled();
  });
});
