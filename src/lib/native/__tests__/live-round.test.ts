// @vitest-environment jsdom
/** The round's Lock Screen card (lib/native/live-round.ts): silent without the capability, one card, ended honestly. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ has: true, call: vi.fn() }));
vi.mock('../helm-shell', () => ({ hasShellCapability: () => shell.has, shellBridge: () => ({ call: shell.call }) }));

import { endLiveRound, liveRoundState, showLiveRound, type LiveRound } from '../live-round';

const round: LiveRound = {
  roundId: 'r1',
  course: 'Finley GC',
  holeCount: 18,
  phase: 'playing',
  hole: 7,
  par: 4,
  toPar: -1,
  thru: 6,
  strokes: 23,
  recent: [1, 2, 3, 4, 5, 6].map((hole) => ({ hole, strokes: 4, par: 4 })),
  savedAt: 1_700_000_000_000,
  unsaved: 0,
};
const methods = () => shell.call.mock.calls.map((c) => c[0]);

beforeEach(() => {
  localStorage.clear();
  shell.has = true;
  shell.call.mockReset().mockImplementation(async (method: string) => (method === 'live.start' ? { id: 'activity-1' } : undefined));
});

describe('live round', () => {
  it('sends the keys the card reads, with the last five holes', () => {
    expect(liveRoundState(round)).toEqual({
      kind: 'round',
      title: 'Finley GC',
      values: { roundId: 'r1', holes: 18, phase: 'playing', hole: 7, par: 4, toPar: -1, thru: 6, strokes: 23, recent: '2:4:4,3:4:4,4:4:4,5:4:4,6:4:4', savedAt: 1_700_000_000_000, unsaved: 0 },
    });
  });

  it('does nothing on the web or a build without it', async () => {
    shell.has = false;
    await showLiveRound(round, { open: true });
    await endLiveRound();
    expect(shell.call).not.toHaveBeenCalled();
  });

  it('starts when the round is opened and updates the same card after', async () => {
    await showLiveRound(round, { open: true });
    await showLiveRound({ ...round, hole: 8 });
    expect(methods()).toEqual(['live.start', 'live.update']);
    expect(shell.call.mock.calls[1]![1]).toMatchObject({ id: 'activity-1', state: { values: { hole: 8 } } });
  });

  it('does not bring back a card on a later hole when there is none', async () => {
    await showLiveRound(round);
    expect(shell.call).not.toHaveBeenCalled();
  });

  it('removes the last round’s card before starting another', async () => {
    await showLiveRound(round, { open: true });
    await showLiveRound({ ...round, roundId: 'r2' }, { open: true });
    expect(methods()).toEqual(['live.start', 'live.end', 'live.start']);
    expect(shell.call.mock.calls[1]![1]).toEqual({ id: 'activity-1' });
  });

  it('ends with how the round finished, or at once, and only the card that round owns', async () => {
    await showLiveRound(round, { open: true });
    await endLiveRound({ roundId: 'other' });
    expect(methods()).toEqual(['live.start']);
    await endLiveRound({ final: { ...round, phase: 'posted' } });
    expect(shell.call.mock.calls[1]![1]).toMatchObject({ id: 'activity-1', final: { values: { phase: 'posted' } } });
    await endLiveRound();
    expect(methods()).toEqual(['live.start', 'live.end']);
  });

  it('keeps going when the phone refuses (Live Activities off)', async () => {
    shell.call.mockRejectedValueOnce(new Error('denied'));
    await expect(showLiveRound(round, { open: true })).resolves.toBeUndefined();
    await showLiveRound(round, { open: true });
    expect(methods()).toEqual(['live.start', 'live.start']);
  });
});
