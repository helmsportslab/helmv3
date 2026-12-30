import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { LiveRound } from '../LiveRound';
import type { ChTourLiveSnapshot, ChTourRoundStatus } from '../types';
import '../../../__tests__/dialog-polyfill';

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: nav.refresh, push: nav.push, replace: vi.fn() }) }));
const calls = vi.hoisted(() => [] as string[]);
const setStatus = vi.hoisted(() => vi.fn());
const publish = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/tournaments', () => ({ enterTournamentScore: vi.fn(), setTournamentRoundStatus: setStatus, publishTournamentLineup: publish }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => toast, useDelayedToast: () => () => () => {} }));

const fx = tourFixture('ready').live;
const at = (status: ChTourRoundStatus, lineup: Partial<ChTourLiveSnapshot['event']['lineup']> = {}): ChTourLiveSnapshot => ({
  ...fx,
  round: { ...fx.round, status },
  event: { ...fx.event, lineup: { ...fx.event.lineup, ...lineup } },
});
const draw = (d: ChTourLiveSnapshot) => render(<LiveRound data={d} load="ready" phone={false} />);

beforeEach(() => {
  calls.length = 0;
  nav.refresh.mockReset();
  toast.mockReset();
  setStatus.mockReset().mockImplementation(async (_id: string, to: string) => (calls.push(to), { success: true, data: null }));
  publish.mockReset().mockImplementation(async () => (calls.push('publish'), { success: true, data: { publishedAt: '2026-10-19T12:00:00Z' } }));
});
afterEach(cleanup);

/**
 * tournaments-05: going live locks the lineup, but players only see a published one, so a round could start with nobody
 * told they were playing. tournaments-04: finishing closes every card, so a player still out lost what they typed next.
 */
describe('Go live', () => {
  it('a published lineup starts at once', async () => {
    draw(at('upcoming'));
    fireEvent.click(screen.getByRole('button', { name: 'Go live' }));
    await waitFor(() => expect(calls).toEqual(['live']));
  });

  it.each([
    ['never published', { publishedAt: null, status: 'draft' as const }],
    ['set to go out later', { publishedAt: null, publishAt: '2026-10-19T23:00:00Z', status: 'scheduled' as const }],
    ['changed since it went out', { unpublished: true }],
  ])('a lineup %s asks once, then publishes and starts, in that order', async (_name, lineup) => {
    draw(at('upcoming', lineup));
    fireEvent.click(screen.getByRole('button', { name: 'Go live' }));
    const ask = await screen.findByRole('alertdialog');
    expect(calls).toEqual([]);
    expect(ask).toHaveTextContent(/Players can’t see/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Publish and start' }));
    await waitFor(() => expect(calls).toEqual(['publish', 'live']));
    expect(publish).toHaveBeenCalledWith(fx.event.id);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('a refused publish starts nothing and says why', async () => {
    publish.mockResolvedValue({ success: false, error: 'Set the lineup first.' });
    draw(at('upcoming', { publishedAt: null, status: 'draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go live' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publish and start' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16071', body: 'Set the lineup first.' })));
    expect(calls).toEqual([]);
  });

  it('a start refused after the lineup went out says the lineup is out, and re-reads the page', async () => {
    setStatus.mockResolvedValue({ success: false, error: 'Start or finish the rounds in order.' });
    draw(at('upcoming', { publishedAt: null, status: 'draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go live' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publish and start' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16071', body: 'The lineup is published, but the round didn’t start. Start or finish the rounds in order.' })));
    expect(nav.refresh).toHaveBeenCalled();
  });
});

describe('Finish round', () => {
  const total = (d: ChTourLiveSnapshot, set: (playerId: string) => number | null): ChTourLiveSnapshot => ({
    ...d,
    event: { ...d.event, playerRounds: d.event.playerRounds.map((p) => (p.roundNumber === d.round.number ? { ...p, total: set(p.playerId), status: 'ok' as const } : p)) },
  });

  it('names who is still out, how far along, and that their cards stop saving', async () => {
    const out = fx.lanes[0]!;
    const none = fx.lanes[1]!;
    const base = at('live');
    const d = total({ ...base, lanes: base.lanes.map((l) => (l.playerId === out.playerId ? { ...l, status: 'ok', thru: 14 } : l.playerId === none.playerId ? { ...l, status: 'ok', thru: null } : l)) }, (id) => (id === out.playerId || id === none.playerId ? null : 72));
    draw(d);
    fireEvent.click(screen.getByRole('button', { name: 'Finish round' }));
    const dialog = await screen.findByRole('dialog');
    const name = (id: string) => fx.players.find((p) => p.id === id)!.name;
    expect(dialog).toHaveTextContent(`${name(out.playerId)} (thru 14)`);
    expect(dialog).toHaveTextContent(`${name(none.playerId)} (no score yet)`);
    expect(dialog).toHaveTextContent('Their cards stop saving');
  });

  it('with every score in, says only how to correct one later', async () => {
    const d = total(at('live'), () => 72);
    const scored = new Set(d.event.playerRounds.filter((p) => p.roundNumber === d.round.number).map((p) => p.playerId));
    draw({ ...d, lanes: d.lanes.filter((l) => scored.has(l.playerId)) });
    fireEvent.click(screen.getByRole('button', { name: 'Finish round' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('To correct a score after this, reopen the round.');
    expect(dialog).not.toHaveTextContent(/Still out/);
  });
});

describe('A round’s reason', () => {
  it('stays written when the server refuses its words', async () => {
    setStatus.mockResolvedValueOnce({ success: false, code: 'language', error: 'Those words aren’t allowed.' });
    draw(at('final'));
    fireEvent.click(screen.getByRole('button', { name: /^Reopen/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Typed reason' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Reopen/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ body: 'Those words aren’t allowed.' })));
    expect((within(screen.getByRole('dialog')).getByLabelText('Reason') as HTMLTextAreaElement).value).toBe('Typed reason');
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
