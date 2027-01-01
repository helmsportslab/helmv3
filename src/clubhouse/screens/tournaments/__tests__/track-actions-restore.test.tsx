// @vitest-environment jsdom
import type React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const action = vi.hoisted(() => ({ setCancelled: vi.fn(async () => ({ success: true })) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ setTournamentCancelled: action.setCancelled, untrackTournament: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../paths', () => ({ useTourPaths: () => ({}) }));
vi.mock('../../../ui/Modal', () => ({
  Modal: ({ open, children, footer }: { open: boolean; children?: React.ReactNode; footer?: React.ReactNode }) =>
    open ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock('../../../ui/Menu', () => ({
  Menu: ({ items }: { items: Array<{ label: string; onSelect: () => void }> }) => (
    <div>
      {items.map((i) => (
        <button key={i.label} type="button" onClick={i.onSelect}>
          {i.label}
        </button>
      ))}
    </div>
  ),
}));

import { cancelBlock, DeskTrackMenu } from '../track-actions';
import type { ChTourTrack } from '../types';

const track = (cancelled: boolean) => ({ cancelled, version: 1, official: false, scoredRound: null }) as unknown as ChTourTrack;

afterEach(cleanup);

describe('the desk menu after a cancel and a restore', () => {
  it('offers Cancel again once the restored row says it is not cancelled', async () => {
    const { rerender } = render(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(false)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel tournament' }));
    const confirm = screen.getAllByRole('button', { name: 'Cancel tournament' }).at(-1)!;
    await act(async () => void fireEvent.click(confirm));
    // The held cancel shows at once, and the server row follows.
    rerender(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(true)} />);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Restore tournament' })));
    rerender(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(false)} />);
    expect(screen.getByRole('button', { name: 'Cancel tournament' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore tournament' })).toBeNull();
  });

  it('lets a cancel that is still waiting on its Undo go, and saves nothing', async () => {
    action.setCancelled.mockClear();
    const onHeld = vi.fn();
    render(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(false)} onHeld={onHeld} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel tournament' }));
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Cancel tournament' }).at(-1)!));
    // The head says Cancelled with the message, not once the save lands.
    expect(onHeld.mock.calls).toEqual([[true]]);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Restore tournament' })));
    expect(onHeld).toHaveBeenLastCalledWith(false);
    expect(action.setCancelled).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel tournament' })).toBeTruthy();
    cleanup();
    expect(action.setCancelled).not.toHaveBeenCalled();
  });

  it('a cancel still waiting as the page closes is sent by a request that outlives the page', async () => {
    const plain = window.fetch;
    let kept = false;
    action.setCancelled.mockClear().mockImplementationOnce(async () => ((kept = window.fetch !== plain), { success: true }));
    render(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(false)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel tournament' }));
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Cancel tournament' }).at(-1)!));
    await act(async () => void window.dispatchEvent(new Event('pagehide')));
    expect(action.setCancelled).toHaveBeenCalledTimes(1);
    expect(kept).toBe(true);
    window.dispatchEvent(new Event('pageshow'));
    expect(window.fetch).toBe(plain);
  });

  it('a started or scored event says why it can’t be cancelled, before anything reads Cancelled', async () => {
    for (const [over, why] of [[{ startedRound: 1 }, 1], [{ scoredRound: 2 }, 2]] as const) {
      action.setCancelled.mockClear();
      const onHeld = vi.fn();
      render(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={{ ...track(false), ...over }} onHeld={onHeld} />);
      expect(cancelBlock({ startedRound: null, scoredRound: null, ...over })).toContain(String(why));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel tournament' }));
      // Only the menu's own item is left with that name: the question has no way to go on.
      expect(screen.getAllByRole('button', { name: 'Cancel tournament' })).toHaveLength(1);
      await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Close' })));
      expect(onHeld).not.toHaveBeenCalled();
      expect(action.setCancelled).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('lets go of the wait once the page itself says cancelled, so another coach’s restore shows', async () => {
    const onHeld = vi.fn();
    const { rerender } = render(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(false)} onHeld={onHeld} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel tournament' }));
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Cancel tournament' }).at(-1)!));
    expect(onHeld).toHaveBeenLastCalledWith(true);
    rerender(<DeskTrackMenu tournamentId="t1" name="Pinehurst" track={track(true)} onHeld={onHeld} />);
    expect(onHeld).toHaveBeenLastCalledWith(false);
  });
});
