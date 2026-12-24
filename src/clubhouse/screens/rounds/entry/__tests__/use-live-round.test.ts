// @vitest-environment jsdom
/** What the Lock Screen card says from the round on this phone (use-live-round.ts). */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const card = vi.hoisted(() => ({ show: vi.fn(async () => {}), end: vi.fn(async () => {}) }));
vi.mock('@/lib/native/live-round', () => ({ showLiveRound: card.show, endLiveRound: card.end }));

import { liveRoundOf, useLiveRound } from '../use-live-round';
import type { ChRoundSession } from '../session';

const hole = (number: number, par: number, score: number | null) => ({ number, par, yardage: 0, score });
const session = (over: Partial<ChRoundSession> = {}) =>
  ({
    round: { course: 'Finley GC' },
    holes: [hole(1, 4, 5), hole(2, 3, 2), hole(3, 5, null)],
    currentHoleIndex: 2,
    completedRoundId: null,
    onHoleComplete: vi.fn(async () => true),
    ...over,
  }) as unknown as ChRoundSession;

beforeEach(() => {
  card.show.mockClear();
  card.end.mockClear();
});

describe('liveRoundOf', () => {
  it('adds up the scored holes and names the hole being played', () => {
    expect(liveRoundOf(session(), 'r1', { at: 5, unsaved: 1 }, 'playing')).toMatchObject({ hole: 3, par: 5, toPar: 0, thru: 2, strokes: 7, savedAt: 5, unsaved: 1 });
  });

  it('lists recent holes in the order played after a shotgun start', () => {
    expect(liveRoundOf(session({ startHole: 2 }), 'r1', { at: 0, unsaved: 0 }, 'playing').recent.map((h) => h.hole)).toEqual([2, 1]);
  });
});

describe('useLiveRound', () => {
  it('passes the hole save through and counts one that did not reach the server', async () => {
    const onHoleComplete = vi.fn(async () => false);
    const { result } = renderHook(() => useLiveRound(session({ onHoleComplete }), 'r1'));
    expect(card.show).toHaveBeenCalledWith(expect.objectContaining({ unsaved: 0 }), { open: true });
    await act(async () => {
      expect(await result.current.onHoleComplete(2, { score: 4 } as never)).toBe(false);
    });
    expect(onHoleComplete).toHaveBeenCalledWith(2, { score: 4 });
    expect(card.show).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: 1 }), { open: false });
  });

  it('ends the card as posted once the round posts, and does nothing before the round has an id', () => {
    renderHook(() => useLiveRound(session(), null));
    expect(card.show).not.toHaveBeenCalled();
    renderHook(() => useLiveRound(session({ completedRoundId: 'r1' }), 'r1'));
    expect(card.end).toHaveBeenCalledWith({ final: expect.objectContaining({ phase: 'posted' }) });
  });
});
