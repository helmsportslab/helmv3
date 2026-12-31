import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../preview/fixtures-tournaments';
import { ToastProvider } from '../ui/Toast';
import { LinkInbox } from '../screens/tournaments/LinkInbox';
import type { ChTourLinksData, ChTourLoad } from '../screens/tournaments/types';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
const link = vi.fn();
const dismiss = vi.fn();
const clear = vi.fn();
const restore = vi.fn();
vi.mock('@/app/golf/actions/tournaments', () => ({
  linkTournamentRound: (...a: unknown[]) => link(...a),
  dismissTournamentLink: (...a: unknown[]) => dismiss(...a),
  restoreTournamentLink: (...a: unknown[]) => restore(...a),
  enterTournamentScore: (...a: unknown[]) => clear(...a),
}));

beforeEach(() => {
  link.mockReset();
  dismiss.mockReset();
  clear.mockReset();
  restore.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

/**
 * The round link inbox (P016, 5.12). Catalog: CH-16201 and CH-16401 (page states), CH-16238 (the rounds didn’t load),
 * CH-16338 (no rounds to link), CH-16038 (linking failed), CH-16039 (dismissing failed).
 */
const data = tourFixture('ready').links;
const draw = (d: ChTourLinksData, opts: { phone?: boolean; load?: ChTourLoad } = {}) => render(<LinkInbox data={d} load={opts.load ?? 'ready'} phone={opts.phone ?? false} />).container;

describe('Link rounds on the phone (F-0054)', () => {
  it('names where it is once: the bar’s Back says Tournaments, so no eyebrow repeats it over the title', () => {
    const c = draw(data, { phone: true });
    expect(c.querySelector('h1.ch-large-title')?.textContent).toBe('Link rounds');
    expect([...c.querySelectorAll('.ch-intro__eyebrow')].map((e) => e.textContent)).not.toContain('Tournaments');
  });
  it('a desk keeps its eyebrow, as the qualifier forms do', () => {
    const c = draw(data);
    expect(c.querySelector('.ch-tour-head__k')?.textContent).toBe('Tournaments');
  });
});

describe('LinkInbox', () => {
  it('lists each round with its player, day, course, score and the match it is suggested for', () => {
    const c = draw(data);
    expect(c.querySelector('[data-ch-tour-view="links"] h1')?.textContent).toBe('Link rounds');
    const rows = c.querySelectorAll('.ch-tour-links-row');
    expect(rows).toHaveLength(3);
    const first = rows[0] as HTMLElement;
    expect(first.textContent).toContain('Eli');
    expect(first.textContent).toContain('Dogwood Lakes');
    expect(first.textContent).toContain('High match');
    expect(first.textContent).toContain('Same day and course');
    expect(rows[1]!.textContent).toContain('Medium match');
    expect(rows[2]!.textContent).toContain('A day away');
  });

  it('says how many holes a round has when it isn’t an eighteen', () => {
    const c = draw({ ...data, candidates: data.candidates.map((x, i) => (i === 0 ? { ...x, holes: 9 } : x)) });
    const rows = c.querySelectorAll('.ch-tour-links-row');
    expect(rows[0]!.textContent).toContain('9 holes');
    expect(rows[1]!.textContent).not.toContain('holes');
  });

  it('starts each row on its suggestion, and Link round writes that event round for that player', async () => {
    link.mockResolvedValue({ success: true, data: null });
    const c = draw(data);
    const row = c.querySelector('.ch-tour-links-row') as HTMLElement;
    const sug = data.candidates[0]!.suggestion!;
    const [eventSel, roundSel] = Array.from(row.querySelectorAll('select')) as HTMLSelectElement[];
    expect(eventSel!.value).toBe(sug.eventId);
    expect(roundSel!.value).toBe(sug.roundEventId);
    fireEvent.click(within(row).getByRole('button', { name: 'Link round' }));
    await waitFor(() => expect(link).toHaveBeenCalledWith(sug.roundEventId, data.candidates[0]!.playerId, data.candidates[0]!.roundId, false));
    // The row leaves the list as its write lands, and the page is re-read.
    await waitFor(() => expect(c.querySelectorAll('.ch-tour-links-row')).toHaveLength(2));
    expect(refresh).toHaveBeenCalled();
  });

  it('keeps the row and says why when the server refuses the link (CH-16038)', async () => {
    link.mockResolvedValue({ success: false, error: 'That player isn’t in this round’s lineup.', code: 'not_in_lineup' });
    const c = draw(data);
    fireEvent.click(within(c.querySelector('.ch-tour-links-row') as HTMLElement).getByRole('button', { name: 'Link round' }));
    await waitFor(() => expect(link).toHaveBeenCalled());
    await waitFor(() => expect(c.querySelectorAll('.ch-tour-links-row')).toHaveLength(3));
    expect(refresh).not.toHaveBeenCalled();
  });

  it('will not link until an event round is picked', () => {
    const none: ChTourLinksData = { ...data, candidates: [{ ...data.candidates[0]!, suggestion: null }] };
    const c = draw(none);
    expect(within(c).getByRole('button', { name: 'Link round' })).toBeDisabled();
    expect(c.textContent).not.toContain('match');
  });

  it('Not a tournament round writes the dismissal and removes the row (CH-16039 when it fails)', async () => {
    dismiss.mockResolvedValue({ success: true, data: null });
    const c = draw(data);
    fireEvent.click(within(c.querySelector('.ch-tour-links-row') as HTMLElement).getByRole('button', { name: 'Not a tournament round' }));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith(data.candidates[0]!.roundId));
    await waitFor(() => expect(c.querySelectorAll('.ch-tour-links-row')).toHaveLength(2));
    cleanup();
    dismiss.mockResolvedValue({ success: false, error: 'It didn’t save. Try again.', code: 'failed' });
    const again = draw(data);
    fireEvent.click(within(again.querySelector('.ch-tour-links-row') as HTMLElement).getByRole('button', { name: 'Not a tournament round' }));
    await waitFor(() => expect(dismiss).toHaveBeenCalledTimes(2));
    expect(again.querySelectorAll('.ch-tour-links-row')).toHaveLength(3);
  });

  it('lists lineup players with no round, each with a way to enter a score', () => {
    const c = draw(data);
    const miss = c.querySelector('.ch-tour-links-miss__row') as HTMLElement;
    expect(miss.textContent).toContain('Eli');
    expect(within(miss).getByRole('link', { name: 'Enter a score' })).toHaveAttribute('href', '/golf/dashboard/tournaments/e32/live?round=3');
  });

  it('says nothing to link when there is nothing (CH-16338), never a failure', () => {
    const c = draw(tourFixture('empty').links);
    expect(c.querySelector('[data-ch-code="CH-16338"]')?.textContent).toContain('No rounds to link');
    expect(c.querySelector('[data-ch-code="CH-16238"]')).toBeNull();
  });

  it('says the rounds did not load, with Try again, when only that read failed (CH-16238)', () => {
    const c = draw({ ...data, candidates: [], errors: { candidates: true } });
    const alert = c.querySelector('[data-ch-code="CH-16238"]');
    expect(alert?.textContent).toContain('The rounds didn’t load');
    expect(c.querySelector('[data-ch-code="CH-16338"]')).toBeNull();
  });
});

describe('"Not a tournament round" has a way back (I-9)', () => {
  const page = (d: ChTourLinksData = data) => render(<ToastProvider><LinkInbox data={d} load="ready" phone={false} /></ToastProvider>).container;
  const ids = (c: Element) => [...c.querySelectorAll('[data-ch-link-round]')].map((x) => x.getAttribute('data-ch-link-round'));
  const first = data.candidates[0]!;
  const aside: ChTourLinksData = { ...data, dismissed: 1, aside: [{ roundId: 'g-old', playerId: 'eli', date: '2026-09-02', courseName: 'Dogwood Lakes', score: 81, toPar: 9 }] };

  it('offers Undo as it goes, and Undo puts the row back', async () => {
    dismiss.mockResolvedValue({ success: true, data: null });
    restore.mockResolvedValue({ success: true, data: null });
    const c = page();
    fireEvent.click(within(c.querySelector('.ch-tour-links-row') as HTMLElement).getByRole('button', { name: 'Not a tournament round' }));
    await waitFor(() => expect(ids(c)).not.toContain(first.roundId));
    fireEvent.click(await screen.findByRole('button', { name: /^Undo/ }));
    await waitFor(() => expect(restore).toHaveBeenCalledWith(first.roundId));
    await waitFor(() => expect(ids(c)).toContain(first.roundId));
  });

  it('keeps every set aside round on the page, so it can be put back after a reload', async () => {
    restore.mockResolvedValue({ success: true, data: null });
    const c = page(aside);
    const list = c.querySelector('.ch-tour-links-aside') as HTMLElement;
    expect(list.querySelector('summary')?.textContent).toContain('1 round set aside');
    expect(list.textContent).toContain('Dogwood Lakes');
    expect(list.textContent).toContain('81');
    fireEvent.click(within(list).getByRole('button', { name: /^Put back/, hidden: true }));
    await waitFor(() => expect(restore).toHaveBeenCalledWith('g-old'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('CH-16041: a refused way back says so and leaves the round set aside', async () => {
    restore.mockResolvedValue({ success: false, error: 'It didn’t save. Try again.' });
    const c = page(aside);
    fireEvent.click(within(c.querySelector('.ch-tour-links-aside') as HTMLElement).getByRole('button', { name: /^Put back/, hidden: true }));
    expect(await screen.findByText('Couldn’t put Eli’s round back')).toBeInTheDocument();
    expect(c.querySelector('.ch-tour-links-aside')?.textContent).toContain('Dogwood Lakes');
  });

  it('CH-16239: says when the set aside rounds didn’t load, never that there are none', () => {
    const c = page({ ...data, dismissed: 4, errors: { aside: true } });
    expect(c.querySelector('[data-ch-code="CH-16239"]')?.textContent).toContain('The rounds you set aside didn’t load');
  });

  it('counts and explains a set aside round that no longer reads, and never drops it without a word', () => {
    const list = page({ ...aside, dismissed: 3 }).querySelector('.ch-tour-links-aside') as HTMLElement;
    expect(list.querySelector('summary')?.textContent).toContain('3 rounds set aside');
    expect(list.textContent).toContain('2 more are still set aside but can’t be shown');
    cleanup();
    const only = page({ ...data, dismissed: 1, aside: [] }).querySelector('.ch-tour-links-aside') as HTMLElement;
    expect(only.querySelector('summary')?.textContent).toContain('1 round set aside');
    expect(only.textContent).toContain('It is still set aside but can’t be shown');
  });

  it('a row fades out in its place instead of vanishing, and so does one that is put back', async () => {
    dismiss.mockResolvedValue({ success: true, data: null });
    restore.mockResolvedValue({ success: true, data: null });
    const c = page({ ...aside, dismissed: 2, aside: [...aside.aside!, { ...aside.aside![0]!, roundId: 'g-older', date: '2026-08-20' }] });
    // Every state the row passes through, since a leaving row is there only while it fades.
    const left: string[] = [];
    new MutationObserver((all) => all.forEach((m) => (m.target as Element).hasAttribute('data-leaving') && left.push((m.target as Element).className))).observe(c, { subtree: true, attributes: true, attributeFilter: ['data-leaving'] });
    fireEvent.click(within(c.querySelector('.ch-tour-links-row') as HTMLElement).getByRole('button', { name: 'Not a tournament round' }));
    await waitFor(() => expect(left).toContain('ch-tour-links-row'));
    await waitFor(() => expect(ids(c)).not.toContain(first.roundId));
    fireEvent.click(within(c.querySelector('.ch-tour-links-aside') as HTMLElement).getAllByRole('button', { name: /^Put back/, hidden: true })[0]!);
    await waitFor(() => expect(left).toContain('ch-tour-links-miss__row'));
  });

  it('shows nothing about set aside rounds when there are none', () => {
    expect(page({ ...data, dismissed: 0, aside: [] }).querySelector('.ch-tour-links-aside')).toBeNull();
  });
});

describe('Link the sure matches in one press (TRN-C67)', () => {
  const eli = data.candidates[0]!;
  // Three sure rows, one the coach must choose, and the sample's medium and low ones.
  const many: ChTourLinksData = {
    ...data,
    candidates: [
      eli,
      { ...eli, roundId: 'g-2', playerId: 'theo' },
      { ...eli, roundId: 'g-3', playerId: 'ava' },
      { ...eli, roundId: 'g-4', playerId: 'priya', suggestion: { ...eli.suggestion!, ambiguous: true } },
      ...data.candidates.slice(1),
    ],
  };
  const page = (d = many) => render(<ToastProvider><LinkInbox data={d} load="ready" phone={false} /></ToastProvider>).container;
  const ids = (c: Element) => [...c.querySelectorAll('[data-ch-link-round]')].map((x) => x.getAttribute('data-ch-link-round'));
  const re = eli.suggestion!.roundEventId;

  it('links every sure row, leaves the unclear ones, and Undo takes off just those links', async () => {
    link.mockResolvedValue({ success: true, data: null });
    clear.mockResolvedValue({ success: true, data: null });
    const c = page();
    fireEvent.click(screen.getByRole('button', { name: 'Link 3 sure matches' }));
    await waitFor(() => expect(ids(c)).toEqual(['g-4', 'g-priya-1006', 'g-theo-1008']));
    expect(link.mock.calls).toEqual([[re, 'eli', eli.roundId, false], [re, 'theo', 'g-2', false], [re, 'ava', 'g-3', false]]);
    expect(screen.getByText('3 rounds linked')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    await waitFor(() => expect(ids(c)).toHaveLength(6));
    expect(clear.mock.calls.map((x) => [x[1], x[3]])).toEqual(['eli', 'theo', 'ava'].map((who, i) => [who, { clear: true, keepNote: true, seen: { total: null, status: 'ok', roundId: [eli.roundId, 'g-2', 'g-3'][i] } }]));
  });

  it('keeps a refused row in the list and says so, never replacing a saved score', async () => {
    link.mockResolvedValueOnce({ success: true, data: null }).mockResolvedValueOnce({ success: false, code: 'score_exists', error: 'x', now: { total: 70, status: 'ok', roundId: null } }).mockResolvedValue({ success: true, data: null });
    const c = page();
    fireEvent.click(screen.getByRole('button', { name: 'Link 3 sure matches' }));
    await waitFor(() => expect(ids(c)).toEqual(['g-2', 'g-4', 'g-priya-1006', 'g-theo-1008']));
    expect(screen.getByText('2 rounds linked')).toBeInTheDocument();
    expect(screen.getByText(/1 couldn’t be linked and is still in the list/)).toBeInTheDocument();
  });

  it('says so when none could be linked (CH-16040), and a row the coach has changed is not a sure one', async () => {
    link.mockResolvedValue({ success: false, error: 'x' });
    const c = page();
    fireEvent.change(c.querySelector('[data-ch-link-round="g-3"] select') as HTMLSelectElement, { target: { value: 'e33' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link 2 sure matches' }));
    await waitFor(() => expect(screen.getByText('Couldn’t link the sure matches')).toBeInTheDocument());
    expect(ids(c)).toHaveLength(6);
    cleanup();
    // One sure row has its own key; a second for it would only repeat it.
    expect(page(data).textContent).not.toContain('sure match');
  });
});

describe.each([
  ['desktop', false],
  ['phone', true],
] as const)('LinkInbox states, %s', (_, phone) => {
  it('draws the loading state busy (CH-16401) and the page failure (CH-16201)', () => {
    const loading = draw(data, { load: 'loading', phone }).querySelector('[data-ch-tour-view="links"]');
    expect(loading).toHaveAttribute('data-ch-code', 'CH-16401');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    cleanup();
    const failed = draw(data, { load: 'failed', phone });
    expect(failed.querySelector('[data-ch-code="CH-16201"]')).toHaveAttribute('role', 'alert');
  });

  it('draws the rows without portraits on the phone, stacked, with 44px keys', () => {
    const c = draw(data, { phone });
    expect(c.querySelector('.ch-tour')?.classList.contains('is-phone')).toBe(phone);
    expect(c.querySelectorAll('.ch-avatar').length > 0).toBe(!phone);
    expect(screen.getAllByRole('button', { name: 'Link round' })).toHaveLength(3);
  });
});
