import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** "Not sent in" on a coach's page of one qualifier (RND-C19). */
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

import type { ChUnsentRound } from '../../../data/unsent-rounds';
import { RoundsNotSentIn } from '../RoundsNotSentIn';

const round = (id: string, over: Partial<ChUnsentRound> = {}): ChUnsentRound => ({
  id, playerId: 'p1', player: 'Ann Hill', date: '2026-12-14', course: 'Pines', kind: 'qualifier', event: null, qualifierId: 'q1', qualifierRound: 2, scored: 18, holes: 18, ...over,
});
afterEach(cleanup);

describe('RoundsNotSentIn', () => {
  it('names the player, the round and how much of the card is filled in', () => {
    render(<RoundsNotSentIn rounds={[round('r1')]} settled={false} />);
    const list = screen.getByRole('list', { name: 'Not sent in, 1 round' });
    expect(within(list).getByText('Ann Hill')).toBeTruthy();
    expect(within(list).getByText('Round 2 · Pines')).toBeTruthy();
    expect(list.textContent).toContain('18 of 18 holes');
    expect(screen.getByText('Started by the player but not posted, so it isn’t in the standings.')).toBeTruthy();
  });

  it('draws nothing with none, for a player (no read) and once the squad is final', () => {
    const { container, rerender } = render(<RoundsNotSentIn rounds={[]} settled={false} />);
    expect(container.firstChild).toBeNull();
    rerender(<RoundsNotSentIn rounds={undefined} settled={false} />);
    expect(container.firstChild).toBeNull();
    rerender(<RoundsNotSentIn rounds={[round('r1')]} settled />);
    expect(container.firstChild).toBeNull();
  });

  it('shows five and the rest on a press', () => {
    render(<RoundsNotSentIn rounds={Array.from({ length: 7 }, (_, i) => round(`r${i}`))} settled={false} />);
    const rows = () => within(screen.getByRole('list', { name: 'Not sent in, 7 rounds' })).getAllByRole('listitem').length;
    expect(rows()).toBe(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(rows()).toBe(7);
  });

  it('a failed read is said, with Try again', () => {
    render(<RoundsNotSentIn rounds={null} settled={false} />);
    expect(document.querySelector('[data-ch-code="CH-09226"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(refresh).toHaveBeenCalledOnce();
  });
});
