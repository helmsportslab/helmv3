import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** MSG-C18: "earlier announcements" lists the rest, newest first. It used to open the fourth post instead. */
vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ToastProvider } from '../../../ui/Toast';
import { AnnouncementsSection } from '../announcements';
import type { ChMessagesApi } from '../MessagesView';

const post = (n: number) => ({ id: `a${n}`, title: `Post ${n}`, body: 'Bus at 6', urgent: false, publishedAt: '2026-10-14T18:00:00Z', requiresAck: false, ackCount: 0, total: 0 });
const draw = (count: number) => {
  const selectAnn = vi.fn();
  const api = { viewer: { userId: 'me', role: 'player', name: 'Eli' }, now: '2026-10-15T18:00:00Z', timeZone: 'America/New_York', announcements: Array.from({ length: count }, (_, i) => post(i + 1)), selectedAnnId: null, selectAnn } as unknown as ChMessagesApi;
  const { container } = render(
    <ToastProvider>
      <AnnouncementsSection api={api} q="" />
    </ToastProvider>,
  );
  const rows = () => Array.from(container.querySelectorAll<HTMLElement>('.ch-ms-row')).map((r) => r.querySelector('b')!.textContent);
  fireEvent.click(screen.getByRole('button', { name: /^Announcements/ }));
  return { rows, selectAnn, container };
};
afterEach(cleanup);

describe('the earlier announcements', () => {
  it('ten posts: the press shows all ten in order, opens none, and lands on the first new one', () => {
    const { rows, selectAnn, container } = draw(10);
    expect(rows()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '7 earlier announcements' }));
    expect(rows()).toEqual(Array.from({ length: 10 }, (_, i) => `Post ${i + 1}`));
    expect(selectAnn).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.ch-ms-row')[3]).toHaveFocus();
    expect(screen.queryByRole('button', { name: /earlier/ })).toBeNull();
  });

  it('a long season loads twenty more at a press and counts what is left', () => {
    const { rows } = draw(40);
    fireEvent.click(screen.getByRole('button', { name: '37 earlier announcements' }));
    expect(rows()).toHaveLength(23);
    expect(screen.getByRole('button', { name: '17 earlier announcements' })).toBeInTheDocument();
  });
});
