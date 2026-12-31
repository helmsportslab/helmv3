import '../../../__tests__/dialog-polyfill';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A total that looks like a slip is asked about once, and a cleared score or official results can be taken back. */
const m = vi.hoisted(() => ({ enter: vi.fn(), link: vi.fn(), mark: vi.fn(), toast: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: m.refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments', () => ({ enterTournamentScore: m.enter, linkTournamentRound: m.link, markTournament: m.mark, setTournamentRoundStatus: vi.fn(), publishTournamentLineup: vi.fn(), saveTournamentField: vi.fn(), substituteTournamentPlayer: vi.fn() }));
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => m.toast, useDelayedToast: () => () => () => {} }));

import { tourFixture } from '../../../preview/fixtures-tournaments';
import { HoleSheet } from '../HoleSheet';
import { LiveRound } from '../LiveRound';
import { useOfficial } from '../round-actions';
import { unusualTotal } from '../score-entry';
import type { ChTourScoreSheet } from '../types';

const live = tourFixture('live').live;
const lane = live.lanes[0]!;
const SAVED: ChTourScoreSheet = { total: 74, front: 36, back: 38, status: 'ok', wdAfterHole: null, note: 'Sore wrist', roundId: null };

beforeEach(() => {
  localStorage.clear();
  for (const f of Object.values(m)) f.mockReset();
  for (const f of [m.enter, m.link, m.mark]) f.mockResolvedValue({ success: true, data: null });
});
afterEach(cleanup);

function open(saved: ChTourScoreSheet) {
  render(<LiveRound data={{ ...live, scoreSheets: { [lane.playerId]: saved } }} load="ready" phone={false} />);
  fireEvent.click(within(document.querySelector(`[data-ch-lane="${lane.playerId}"]`) as HTMLElement).getByRole('button', { name: /score for/ }));
  return within(screen.getByRole('dialog'));
}
const undo = async () => {
  await waitFor(() => expect(m.toast).toHaveBeenCalledWith(expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) })));
  const said = m.toast.mock.calls.map((c) => c[0]).find((t) => t.action?.label === 'Undo');
  await act(async () => said.action.run());
  return said;
};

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

describe('an unusual total', () => {
  it('is under 55 or over 130 on eighteen holes, about half that on nine, and never a withdrawal', () => {
    const at = (total: number, holes: 9 | 18 = 18, status: 'ok' | 'wd' = 'ok') => unusualTotal({ total, status }, holes);
    expect([27, 54, 55, 130, 131, 172].map((t) => at(t))).toEqual([true, true, false, false, true, true]);
    expect([27, 28, 65, 66].map((t) => at(t, 9))).toEqual([true, false, false, true]);
    expect(at(27, 18, 'wd')).toBe(false);
  });

  it('asks once, then saves on a yes', async () => {
    const d = open({ ...SAVED, front: null, back: null });
    fireEvent.change(d.getByLabelText(/^Round total/), { target: { value: '172' } });
    fireEvent.click(d.getByRole('button', { name: 'Save score' }));
    expect((await d.findByRole('alert')).textContent).toContain('Is 172 right?');
    expect(m.enter).not.toHaveBeenCalled();
    fireEvent.click(d.getByRole('button', { name: 'Save 172' }));
    await waitFor(() => expect(m.enter).toHaveBeenCalledTimes(1));
    expect(m.enter.mock.calls[0]![2]).toEqual({ total: 172 });
  });

  it('typing another number answers it', async () => {
    const d = open({ ...SAVED, front: null, back: null });
    const total = d.getByLabelText(/^Round total/);
    fireEvent.change(total, { target: { value: '27' } });
    fireEvent.click(d.getByRole('button', { name: 'Save score' }));
    await d.findByRole('alert');
    fireEvent.change(total, { target: { value: '72' } });
    expect(d.queryByRole('alert')).toBeNull();
    fireEvent.click(d.getByRole('button', { name: 'Save score' }));
    await waitFor(() => expect(m.enter).toHaveBeenCalledTimes(1));
  });
});

describe('Undo', () => {
  it('brings back a cleared score with its nines and note, over an empty row only', async () => {
    fireEvent.click(open(SAVED).getByRole('button', { name: 'Clear score' }));
    expect((await undo()).title).toMatch(/score is cleared$/);
    await waitFor(() => expect(m.enter).toHaveBeenCalledTimes(2));
    expect(m.enter.mock.calls[1]!.slice(1)).toEqual([lane.playerId, { total: 74, front: 36, back: 38, status: 'ok', wdAfterHole: null, note: 'Sore wrist' }, { seen: null }]);
  });

  it('links an unlinked round again, and writes nothing else for a plain finished one', async () => {
    fireEvent.click(open({ ...SAVED, front: null, back: null, note: null, roundId: 'g1' }).getByRole('button', { name: 'Unlink round' }));
    expect((await undo()).title).toMatch(/round is unlinked$/);
    await waitFor(() => expect(m.link).toHaveBeenCalledWith(live.round.roundEventId, lane.playerId, 'g1'));
    expect(m.enter).toHaveBeenCalledTimes(1);
  });

  it('takes official results back to final', async () => {
    const event = { ...tourFixture('ready').home.events.find((e) => e.status === 'complete')!, trust: 'final' as const };
    render(<OfficialKey event={event} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark official' }));
    await undo();
    await waitFor(() => expect(m.mark).toHaveBeenLastCalledWith(event.id, 'reopened', expect.stringMatching(/\S/)));
  });
});

describe('the hole sheet', () => {
  it('offers any higher score behind More', () => {
    render(<HoleSheet open onClose={vi.fn()} name="Sam Example" roundEventId="r" playerId="p" date="2026-11-07" roundLabel="round 1" holes={[{ n: 1, par: 4, strokes: null }, { n: 2, par: 4, strokes: null }]} />);
    expect(screen.queryByRole('button', { name: /^10/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More, 9 strokes or higher' }));
    expect(screen.getByRole('button', { name: /^10\s*6 over par$/ })).toBeInTheDocument();
  });
});

describe('the live page’s words', () => {
  it('shows no counting rule for match play', () => {
    const show = (kind: typeof live.event.format.kind) => render(<LiveRound data={{ ...live, event: { ...live.event, format: { ...live.event.format, kind } } }} load="ready" phone={false} />).container.textContent;
    expect(show('5c4')).toMatch(/4 of 5 count/);
    cleanup();
    expect(show('match')).not.toMatch(/of 5 count/);
  });

  it('a finished round with too few scores says how many cards are missing', () => {
    const lineup = live.lanes.filter((l) => l.role === 'lineup').map((l) => l.playerId);
    const [a, b, ...rest] = lineup;
    const event = { ...live.event, playerRounds: rest.map((playerId) => ({ ...live.event.playerRounds[0]!, playerId, roundNumber: live.round.number, status: 'ok' as const, total: 72 })) };
    const team = { ...live.team, kind: 'incomplete' as const, counting: [], dropped: [...rest, a!, b!], missing: [a!, b!], short: 0 };
    const { container } = render(<LiveRound data={{ ...live, event, team, round: { ...live.round, status: 'final' }, lanes: live.lanes.map((l) => ({ ...l, status: 'ok' })) }} load="ready" phone={false} />);
    expect(container.querySelector('[data-ch-live-team]')?.textContent).toContain(`Finished, 2 cards missing. Only ${rest.length} can count, no team score.`);
  });
});
