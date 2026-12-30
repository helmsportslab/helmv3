import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChMessagesApi } from '../api/types';
import { MessageHits } from '../message-hits';
import type { ChSearchHit, ChSearchPage } from '../model';

/** MSG-C13: a search says how many messages match and reads the older ones a page at a time. */
const hit = (n: number): ChSearchHit => ({ messageId: `m${n}`, conversationId: 'team', conversationName: 'Varsity', senderName: 'Eli', text: `van ${n}`, at: '2026-10-14T18:00:00Z' });
const page = (from: number, to: number, total: number): ChSearchPage => ({ hits: Array.from({ length: to - from }, (_, i) => hit(from + i)), total, next: to < total ? to : null });
const search = vi.fn<ChMessagesApi['searchMessages']>();
const api = { searchMessages: search, now: '2026-10-15T18:00:00Z', timeZone: 'America/New_York' } as unknown as ChMessagesApi;
const rows = () => screen.queryAllByText(/^(Eli: )?/, { selector: '.ch-ms-row' });

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(1000)));

describe('message search, a page at a time', () => {
  it('draws the whole page, says how many match, and Show older matches adds the rest', async () => {
    search.mockResolvedValueOnce(page(0, 50, 60)).mockResolvedValueOnce(page(49, 60, 60));
    render(<MessageHits api={api} q="van" nameMatches={0} conversationId="team" />);
    await settle();
    expect(search).toHaveBeenCalledWith('van', { conversationId: 'team' });
    expect(rows()).toHaveLength(50);
    expect(screen.getByText('Newest 50 of 60')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show older matches' }));
    await settle();
    expect(search).toHaveBeenLastCalledWith('van', { conversationId: 'team', offset: 50 });
    // The page overlapped by one (a message arrived meanwhile); no match is drawn twice.
    expect(rows()).toHaveLength(60);
    expect(screen.getByText('60 matches')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show older matches' })).toBeNull();
  });

  it('an older page that does not load keeps the matches on screen and says so on the button', async () => {
    search.mockResolvedValueOnce(page(0, 50, 60)).mockResolvedValueOnce(null);
    render(<MessageHits api={api} q="van" nameMatches={0} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Show older matches' }));
    await settle();
    expect(rows()).toHaveLength(50);
    expect(screen.getByRole('button', { name: /Try again/ })).toBeEnabled();
  });
});
