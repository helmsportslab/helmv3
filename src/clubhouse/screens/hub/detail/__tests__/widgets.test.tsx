// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WaitingOn } from '../WaitingOn';
import { waitingOn } from '../model';

afterEach(cleanup);

const ledger = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, replies: [{ id: 'e1', title: 'Range' }], posts: [], tasks: [{ id: 't1', title: 'Form', late: true }], rounds: null }));

describe('WaitingOn', () => {
  it('opens a player to what they owe, and each thing opens where it lives', async () => {
    const onOpenItem = vi.fn();
    render(<WaitingOn waiting={waitingOn(ledger(2))!} id="w" onOpenItem={onOpenItem} />);
    const row = screen.getByRole('button', { name: /Player 0/ });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: /Form/ }));
    await userEvent.click(screen.getByRole('button', { name: /Range/ }));
    expect(onOpenItem.mock.calls).toEqual([['task', 't1'], ['event', 'e1']]);
  });
  it('a long list is cut with a way to see all of it', async () => {
    render(<WaitingOn waiting={waitingOn(ledger(9))!} id="w" onOpenItem={vi.fn()} />);
    const list = screen.getByRole('region', { name: 'Waiting on' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    await userEvent.click(screen.getByRole('button', { name: 'Show all 9 players' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(9);
  });
  it('says everyone is clear only when every list loaded', () => {
    const clear = ledger(1).map((r) => ({ ...r, replies: [], tasks: [] }));
    const { rerender } = render(<WaitingOn waiting={waitingOn(clear)!} id="w" onOpenItem={vi.fn()} />);
    expect(screen.getByText(/clear on the events, posts and tasks/)).toBeTruthy();
    rerender(<WaitingOn waiting={waitingOn(clear.map((r) => ({ ...r, posts: null })))!} id="w" onOpenItem={vi.fn()} />);
    expect(screen.queryByText(/clear on the events/)).toBeNull();
    expect(screen.getByText(/sign offs didn’t load/)).toBeTruthy();
  });
});
