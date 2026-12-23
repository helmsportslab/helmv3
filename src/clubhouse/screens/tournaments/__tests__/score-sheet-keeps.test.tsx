import '../../../__tests__/dialog-polyfill';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The score sheet opens on everything that is saved and sends only what the coach changes (tournaments-03), asks before
 * it writes over a newer save (tournaments-17) or a logged round, and Link rounds asks before it replaces a score
 * (tournaments-16).
 */
const { enter, link, refresh } = vi.hoisted(() => ({ enter: vi.fn(), link: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments', () => ({ enterTournamentScore: enter, linkTournamentRound: link, dismissTournamentLink: vi.fn(), setTournamentRoundStatus: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-import', () => ({ saveCoachHole: vi.fn() }));

import { tourFixture } from '../../../preview/fixtures-tournaments';
import { LinkInbox } from '../LinkInbox';
import { LiveRound } from '../LiveRound';
import type { ChTourLiveSnapshot, ChTourScoreSheet } from '../types';

const live = tourFixture('live').live;
const lane = live.lanes[0]!;
const SAVED: ChTourScoreSheet = { total: 74, front: 36, back: 38, status: 'ok', wdAfterHole: null, note: 'Sore wrist', roundId: null };

beforeEach(() => {
  localStorage.clear();
  enter.mockReset().mockResolvedValue({ success: true, data: null });
  link.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

function open(saved: ChTourScoreSheet, over: Partial<ChTourLiveSnapshot> = {}) {
  render(<LiveRound data={{ ...live, scoreSheets: { [lane.playerId]: saved }, ...over }} load="ready" phone={false} />);
  const row = document.querySelector(`[data-ch-lane="${lane.playerId}"]`) as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: /score for/ }));
  return within(screen.getByRole('dialog'));
}
const save = (d: ReturnType<typeof open>) => fireEvent.click(d.getByRole('button', { name: 'Save score' }));
const status = (d: ReturnType<typeof open>, value: string) => fireEvent.change(d.getByLabelText('How the round ended'), { target: { value } });

describe('the score sheet', () => {
  it('opens on the nines and the note, and a status alone is all it sends', async () => {
    const d = open(SAVED);
    expect((d.getByLabelText(/Front nine/) as HTMLInputElement).value).toBe('36');
    expect((d.getByLabelText(/^Note/) as HTMLInputElement).value).toBe('Sore wrist');
    status(d, 'dq_pending');
    save(d);
    await waitFor(() => expect(enter).toHaveBeenCalledTimes(1));
    expect(enter.mock.calls[0]!.slice(2)).toEqual([{ status: 'dq_pending' }, { seen: { total: 74, status: 'ok', roundId: null } }]);
  });

  it('saving with nothing changed writes nothing', async () => {
    save(open(SAVED));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(enter).not.toHaveBeenCalled();
  });

  it('a note the server refuses for its words stays in the sheet, with the score', async () => {
    enter.mockResolvedValueOnce({ success: false, code: 'language', error: 'Those words aren’t allowed.' });
    const d = open(SAVED);
    fireEvent.change(d.getByLabelText(/^Round total/), { target: { value: '73' } });
    fireEvent.change(d.getByLabelText(/Front nine/), { target: { value: '35' } });
    fireEvent.change(d.getByLabelText(/^Note/), { target: { value: 'Typed note' } });
    save(d);
    await waitFor(() => expect(enter).toHaveBeenCalledTimes(1));
    expect((d.getByLabelText(/^Note/) as HTMLInputElement).value).toBe('Typed note');
    expect((d.getByLabelText(/^Round total/) as HTMLInputElement).value).toBe('73');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a newer save is shown, and is kept unless the coach says otherwise', async () => {
    const now = { total: 72, status: 'ok', roundId: null };
    enter.mockResolvedValueOnce({ success: false, code: 'score_changed', error: 'x', now });
    const d = open({ ...SAVED, front: null, back: null });
    fireEvent.change(d.getByLabelText(/^Round total/), { target: { value: '75' } });
    save(d);
    expect((await d.findByRole('alert')).textContent).toContain('It now says 72');
    fireEvent.click(d.getByRole('button', { name: 'Save 75 instead' }));
    await waitFor(() => expect(enter).toHaveBeenCalledTimes(2));
    expect(enter.mock.calls[1]!.slice(2)).toEqual([{ total: 75 }, { seen: now, replaceLinked: true }]);
  });

  it('a typed total over a logged round asks first, and Keep the logged round puts its total back', async () => {
    enter.mockResolvedValueOnce({ success: false, code: 'score_linked', error: 'x', now: { total: 74, status: 'ok', roundId: 'g1' } });
    const d = open({ ...SAVED, front: null, back: null, note: null, roundId: 'g1' });
    expect(d.queryByLabelText(/Front nine/)).toBeNull();
    expect(d.getByRole('button', { name: 'Unlink round' })).toBeTruthy();
    fireEvent.change(d.getByLabelText(/^Round total/), { target: { value: '73' } });
    save(d);
    expect((await d.findByRole('alert')).textContent).toContain('The logged round itself is kept.');
    fireEvent.click(d.getByRole('button', { name: 'Keep the logged round' }));
    expect((d.getByLabelText(/^Round total/) as HTMLInputElement).value).toBe('74');
    expect(enter).toHaveBeenCalledTimes(1);
  });

  it('typing the logged total back leaves the nines out, so nothing is saved over the round', async () => {
    const d = open({ ...SAVED, front: null, back: null, note: null, roundId: 'g1' });
    const total = d.getByLabelText(/^Round total/);
    fireEvent.change(total, { target: { value: '73' } });
    fireEvent.change(d.getByLabelText(/Front nine/), { target: { value: '36' } });
    fireEvent.change(total, { target: { value: '74' } });
    save(d);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(enter).not.toHaveBeenCalled();
  });

  it('nines saved over a round linked meanwhile take their total with them', async () => {
    const now = { total: 74, status: 'ok', roundId: 'g1' };
    enter.mockResolvedValueOnce({ success: false, code: 'score_changed', error: 'x', now });
    const d = open(SAVED);
    fireEvent.change(d.getByLabelText(/Front nine/), { target: { value: '35' } });
    fireEvent.change(d.getByLabelText(/Back nine/), { target: { value: '39' } });
    save(d);
    await d.findByRole('alert');
    fireEvent.click(d.getByRole('button', { name: 'Save my change' }));
    await waitFor(() => expect(enter).toHaveBeenCalledTimes(2));
    expect(enter.mock.calls[1]![2]).toEqual({ front: 35, back: 39, total: 74 });
  });

  it('emptying a logged round’s total says how to take it off', () => {
    const d = open({ ...SAVED, front: null, back: null, roundId: 'g1' });
    fireEvent.change(d.getByLabelText(/^Round total/), { target: { value: '' } });
    save(d);
    return waitFor(() => expect(d.getByText(/Choose Unlink round/)).toBeTruthy()).then(() => expect(enter).not.toHaveBeenCalled());
  });
});

describe('Link rounds', () => {
  const links = tourFixture('ready').links;

  it('asks before a link takes the place of a saved score', async () => {
    link.mockResolvedValueOnce({ success: false, code: 'score_exists', error: 'x', now: { total: 72, status: 'ok', roundId: null } }).mockResolvedValueOnce({ success: true, data: null });
    render(<LinkInbox data={links} load="ready" phone={false} />);
    const c = links.candidates[0]!;
    fireEvent.click(screen.getAllByRole('button', { name: 'Link round' })[0]!);
    const ask = within(await screen.findByRole('alertdialog'));
    expect(ask.getByText(/already has 72/)).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: `Use ${c.score}` }));
    await waitFor(() => expect(link).toHaveBeenCalledTimes(2));
    expect(link.mock.calls.map((x) => x[3])).toEqual([false, true]);
  });

  it('two rounds that fit the same day start on no round, and say to check the order (tournaments-15)', () => {
    const c = links.candidates[0]!;
    render(<LinkInbox data={{ ...links, candidates: [{ ...c, suggestion: { ...c.suggestion!, ambiguous: true } }] }} load="ready" phone={false} />);
    expect(screen.getByText('Two rounds that day, check the order')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Link round', hidden: true }) as HTMLButtonElement).disabled).toBe(true);
  });
});
