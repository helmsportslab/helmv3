import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../preview/fixtures-tournaments';
import { FieldSheet, SwapSheet, useOfficial } from '../screens/tournaments/round-actions';
import './dialog-polyfill';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
const saveField = vi.hoisted(() => vi.fn());
const substitute = vi.hoisted(() => vi.fn());
const mark = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/tournaments', () => ({ saveTournamentField: saveField, substituteTournamentPlayer: substitute, markTournament: mark }));

const toast = vi.hoisted(() => vi.fn());
vi.mock('../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../ui/Toast')>()), useToast: () => toast, useDelayedToast: () => () => () => {} }));

const onClose = vi.fn();
beforeEach(() => {
  for (const m of [saveField, substitute, mark, refresh, toast, onClose]) m.mockReset();
});
afterEach(cleanup);

/**
 * The sheets behind the audit 2026-12-01 fixes (P016): a refused save, swap or official mark says what failed under its
 * own code with the server's words, and changes nothing on screen (the sheet stays open, the page is not re-read).
 */
const fx = tourFixture('ready');
const done = fx.home.events.find((e) => e.status === 'complete')!;
const [p1, p2] = fx.home.players;

/** The act as the desk's head draws it: a key (or a menu row) that runs it, and the reason sheet beside it. */
function OfficialKey({ event }: { event: Parameters<typeof useOfficial>[0] }) {
  const act = useOfficial(event);
  return act && (
    <>
      <button type="button" disabled={act.busy} onClick={act.run}>
        {act.official ? 'Reopen results' : 'Mark official'}
      </button>
      {act.sheet}
    </>
  );
}

describe('tournament round actions · refusals', () => {
  it('a refused field save keeps the sheet open with what was typed (CH-16024)', async () => {
    saveField.mockResolvedValueOnce({ success: false, error: 'The results are official. Reopen them first.' });
    render(<FieldSheet open onClose={onClose} event={{ ...done, field: null }} />);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save the field' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16024', title: 'Couldn’t save the field', body: 'The results are official. Reopen them first.' })));
    expect(saveField).toHaveBeenCalledWith(done.id, expect.objectContaining({ teams: [] }));
    expect(onClose).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a refused swap leaves the lineup as it was (CH-16073)', async () => {
    substitute.mockResolvedValueOnce({ success: false, error: 'This round has started.' });
    render(<SwapSheet open onClose={onClose} roundEventId="r1" roundNumber={2} lineup={[p1!.id]} candidates={[p2!]} nameOf={(id) => (id === p1!.id ? p1!.name : p2!.name)} />);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Swap player' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16073', title: 'Couldn’t swap the player', body: 'This round has started.' })));
    expect(substitute).toHaveBeenCalledWith('r1', p1!.id, p2!.id);
    expect(onClose).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a refused Mark official changes nothing (CH-16074)', async () => {
    mark.mockResolvedValueOnce({ success: false, error: 'Round 2 isn’t final yet.' });
    render(<OfficialKey event={{ ...done, trust: 'final' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark official' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16074', title: 'Couldn’t mark the results official', body: 'Round 2 isn’t final yet.' })));
    expect(mark).toHaveBeenCalledWith(done.id, 'official', null);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('CH-8509 I-79 closing the reason sheet with a reason written asks first; an empty one just closes', async () => {
    render(<OfficialKey event={{ ...done, trust: 'official' }} />);
    const openIt = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reopen results' }));
      return within(await screen.findByRole('dialog', { name: 'Reopen the results' }));
    };
    const ask = () => screen.findByRole('dialog', { name: 'Discard your changes?' });
    let d = await openIt();
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    d = await openIt();
    fireEvent.change(d.getByLabelText('Reason'), { target: { value: 'A score was keyed wrong' } });
    fireEvent.click(d.getByRole('button', { name: 'Close' }));
    fireEvent.click(within(await ask()).getByRole('button', { name: 'Keep editing' }));
    d = within(await screen.findByRole('dialog', { name: 'Reopen the results' }));
    expect((d.getByLabelText('Reason') as HTMLTextAreaElement).value).toBe('A score was keyed wrong');
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(await ask()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mark).not.toHaveBeenCalled();
  });

  it('a refused reopen keeps the reason sheet open (CH-16074)', async () => {
    mark.mockResolvedValueOnce({ success: false, error: 'Say why the results are reopened.' });
    render(<OfficialKey event={{ ...done, trust: 'official' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reopen results' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'A score was keyed wrong' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reopen results' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16074', title: 'Couldn’t reopen the results', body: 'Say why the results are reopened.' })));
    expect(mark).toHaveBeenCalledWith(done.id, 'reopened', 'A score was keyed wrong');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
