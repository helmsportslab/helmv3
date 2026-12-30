import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkedTitle, SwipeRow, whenLabel } from '../HistoryA';

afterEach(cleanup);

describe('history rows (option A, BUILD step 7)', () => {
  it('marks the searched words in a title and leaves a title with no match whole', () => {
    const { container, rerender } = render(<MarkedTitle title="Putting drills for Sunday" query="putt" />);
    expect(container.querySelector('mark')?.textContent).toBe('Putt');
    rerender(<MarkedTitle title="Chipping" query="putt" />);
    expect(container.querySelector('mark')).toBeNull();
  });

  it('says when a chat was last used: a time today, a weekday this week, a date after that', () => {
    const now = '2026-12-17T20:00:00Z';
    expect(whenLabel('2026-12-17T15:05:00Z', now, 'America/New_York', '12')).toMatch(/10:05/);
    expect(whenLabel('2026-12-15T15:00:00Z', now, 'America/New_York', '12')).toBe('Tue');
    expect(whenLabel('2026-11-02T15:00:00Z', now, 'America/New_York', '12')).toBe('Nov 2');
    expect(whenLabel('2026-12-17T19:05:00Z', now, 'America/New_York', '24')).toBe('14:05');
  });

  it('shows Rename and Delete behind the row and runs them', () => {
    const onRename = vi.fn();
    const onDelete = vi.fn();
    render(
      <SwipeRow onRename={onRename} onDelete={onDelete} deleteWaits={false} label="Putting drills">
        <span>row</span>
      </SwipeRow>,
    );
    fireEvent.click(screen.getByRole('button', { name: /rename/i, hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: /delete/i, hidden: true }));
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
