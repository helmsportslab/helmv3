/**
 * An older phone never takes away holes scored on another one, and the lock save keeps the round's links (rounds-02,
 * rounds-10), through the real continue engine with every server action and browser store stubbed (harness as
 * `use-continue-round-session.preservation.test.tsx`).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HoleStats, ShotRecord } from '@/lib/types/golf';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  savePartialRound: vi.fn(),
  submitGolfRoundComprehensive: vi.fn(),
  deleteInProgressRound: vi.fn(),
  deleteOfflineRound: vi.fn(async () => {}),
}));

vi.mock('next/navigation', () => ({ useRouter: () => mocks.router }));
vi.mock('@/app/golf/actions/round-partial', () => ({
  savePartialRound: (...args: unknown[]) => mocks.savePartialRound(...args),
  deleteInProgressRound: (...args: unknown[]) => mocks.deleteInProgressRound(...args),
}));
vi.mock('@/app/golf/actions/round-submit', () => ({
  submitGolfRoundComprehensive: (...args: unknown[]) => mocks.submitGolfRoundComprehensive(...args),
}));
const staleness = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock('@/app/golf/actions/round-drafts', () => ({ checkRoundStaleness: (...args: unknown[]) => staleness.check(...args) }));
vi.mock('@/app/golf/actions/round-type', () => ({ updateRoundType: vi.fn() }));
vi.mock('@/hooks/golf/use-round-status-sync', () => ({ useRoundStatusSync: vi.fn() }));
vi.mock('@/stores/offline-sync-store', () => {
  const status = { isOnline: true, isSyncing: false, pendingCount: { total: 0 }, syncError: null };
  const state = { updatePendingCount: vi.fn(async () => {}) };
  return { useOfflineSyncStatus: () => status, useOfflineSyncStore: { getState: () => state } };
});
vi.mock('@/lib/offline/indexed-db', () => ({
  saveOfflineRound: vi.fn(async () => {}),
  deleteOfflineRound: (...args: unknown[]) => mocks.deleteOfflineRound(...(args as [])),
}));
const beacon = vi.hoisted(() => ({ send: vi.fn((..._args: unknown[]) => true) }));
vi.mock('@/lib/offline/partial-save-beacon', () => ({ beaconPartialSave: (...args: unknown[]) => beacon.send(...args) }));
vi.mock('@/lib/offline/shot-storage', () => ({
  getRoundRecoverySnapshot: vi.fn(async () => null),
  getRoundRecoverySnapshots: vi.fn(async () => []),
  saveRoundRecoverySnapshot: vi.fn(async () => {}),
  deleteRoundRecoverySnapshot: vi.fn(async () => {}),
  clearRoundRecoverySnapshotThrough: vi.fn(async () => {}),
}));
vi.mock('@/lib/observability/client-breadcrumbs', () => ({ recordHelmBreadcrumb: vi.fn() }));
vi.mock('@/lib/recovery/use-active-work', () => ({ useActiveWork: vi.fn() }));

import { emergencySave, loadEmergencySave } from '@/lib/utils/emergency-save';
import { isAutoSaveHeld, type AutoSaveHeldError } from '@/hooks/golf/use-shot-state-machine';
import { ROUND_BEHIND_MESSAGE } from '@/lib/golf/round-missing-recovery';
import { SAVED_ON_PHONE_MESSAGE } from '@/lib/golf/round-session/saved-on-phone';
import { useRoundStatusSync } from '@/hooks/golf/use-round-status-sync';
import {
  useContinueRoundSession,
  type ContinueRoundSessionOptions,
  type ContinueRoundSessionProps,
} from '@/lib/golf/round-session/use-continue-round-session';

const ports = { showToast: vi.fn() };

const setupData: ContinueRoundSessionProps['setupData'] = {
  courseName: 'Pinehurst No. 2',
  courseCity: '',
  courseState: '',
  courseRating: '',
  courseSlope: '',
  teesPlayed: 'Blue',
  roundType: 'practice',
  roundDate: '2020-01-01',
};
const holes = [
  { number: 1, par: 4, yardage: 400, score: null },
  { number: 2, par: 3, yardage: 170, score: null },
];

const shot = (n: number, result: ShotRecord['result'] = 'fairway'): ShotRecord => ({
  shotNumber: n,
  shotType: n === 1 ? 'tee' : 'approach',
  clubType: n === 1 ? 'driver' : 'non_driver',
  lieBefore: n === 1 ? 'tee' : 'fairway',
  distanceToHoleBefore: 400 - (n - 1) * 150,
  distanceUnitBefore: 'yards',
  result,
  distanceToHoleAfter: 400 - n * 150,
  distanceUnitAfter: 'yards',
  shotDistance: 150,
  isPenalty: false,
});
const statsFor = (holeNumber: number, score: number) =>
  ({ holeNumber, par: 4, yardage: 400, score, putts: 2, shots: [] }) as unknown as HoleStats;

function render(options: Partial<ContinueRoundSessionProps & ContinueRoundSessionOptions> = {}) {
  return renderHook(() =>
    useContinueRoundSession({
      roundId: 'round-1',
      playerId: 'player-1',
      setupData,
      holes,
      completedHoleStats: [],
      startHoleIndex: 0,
      ports,
      ...options,
    }),
  );
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });

/** The rejection `handleAutoSave` ended with, or null when it resolved. */
async function autoSave(hook: ReturnType<typeof render>, shots: ShotRecord[], holeIndex = 0): Promise<unknown> {
  let thrown: unknown = null;
  await act(async () => {
    try {
      await hook.result.current.handleAutoSave(shots, holeIndex);
    } catch (error) {
      thrown = error;
    }
  });
  return thrown;
}

function copy(timestamp: number, over: Partial<Parameters<typeof emergencySave>[0]> = {}) {
  emergencySave({
    playerId: 'player-1',
    roundId: 'round-1',
    timestamp,
    setupData,
    holes,
    completedHoleStats: [],
    inProgressShotsByHole: { 0: [shot(1), shot(2)] },
    currentHoleIndex: 0,
    ...over,
  });
}

const saved = { success: true, data: { roundId: 'round-1', updatedAt: '2026-09-30T12:00:00.000Z' } };

const refused = { success: false, error: 'would_drop_scored_holes', code: 'would_drop_scored_holes', holes: [2], roundId: 'round-1' };
const lastPayload = () => mocks.savePartialRound.mock.calls.at(-1)![0] as { reopenedHoles?: number[] };

beforeEach(() => {
  window.localStorage.clear();
  mocks.savePartialRound.mockResolvedValue(saved);
  staleness.check.mockResolvedValue({ success: true, data: { isStale: false } });
});
afterEach(() => {
  vi.clearAllMocks();
});

describe('holes opened again on this phone are named', () => {
  it('names a scored hole once it is opened, until a save that named it lands', async () => {
    const hook = render({ completedHoleStats: [statsFor(1, 4), statsFor(2, 3)] });
    await flush();
    act(() => hook.result.current.handleHoleStatsUpdate(1, null));
    expect(await autoSave(hook, [shot(1)], 1)).toBeNull();
    expect(lastPayload().reopenedHoles).toEqual([2]);

    expect(await autoSave(hook, [shot(1), shot(2)], 1)).toBeNull();
    expect(lastPayload().reopenedHoles).toBeUndefined();
  });

  it('keeps the name when the save fails, and drops it when the hole is scored again', async () => {
    const hook = render({ completedHoleStats: [statsFor(1, 4), statsFor(2, 3)] });
    await flush();
    act(() => hook.result.current.handleHoleStatsUpdate(1, null));
    mocks.savePartialRound.mockResolvedValueOnce({ success: false, error: 'busy' });
    await autoSave(hook, [shot(1)], 1);
    await autoSave(hook, [shot(1), shot(2)], 1);
    expect(lastPayload().reopenedHoles).toEqual([2]);

    act(() => hook.result.current.handleHoleStatsUpdate(1, null));
    act(() => hook.result.current.handleHoleStatsUpdate(1, statsFor(2, 5)));
    await act(async () => { await hook.result.current.handleSaveForLater(); });
    expect(lastPayload().reopenedHoles).toBeUndefined();
  });

  it('never names a hole that had no score', async () => {
    const hook = render();
    await flush();
    act(() => hook.result.current.handleHoleStatsUpdate(1, null));
    await autoSave(hook, [shot(1)], 1);
    expect(lastPayload().reopenedHoles).toBeUndefined();
  });

  it('the lock save names it too, and carries the qualifier', async () => {
    const hook = render({
      completedHoleStats: [statsFor(1, 4), statsFor(2, 3)],
      setupData: { ...setupData, roundType: 'qualifier', qualifierId: 'q-1', qualifierRoundNumber: 2, teeId: 'tee-1' },
    });
    await flush();
    act(() => hook.result.current.handleHoleStatsUpdate(1, null));
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(beacon.send).toHaveBeenCalledTimes(1);
    expect(beacon.send.mock.calls[0]![0]).toMatchObject({
      reopenedHoles: [2], qualifierId: 'q-1', qualifierRoundNumber: 2, teeId: 'tee-1',
    });
  });
});

describe('a save refused because the saved round has more holes', () => {
  it('stops this phone writing, says why, and keeps its shots', async () => {
    const hook = render();
    await flush();
    mocks.savePartialRound.mockResolvedValue(refused);
    const thrown = await autoSave(hook, [shot(1)]);
    expect(isAutoSaveHeld(thrown)).toBe(true);
    expect((thrown as AutoSaveHeldError).reason).toBe('blocked');
    expect(hook.result.current.error).toBe(ROUND_BEHIND_MESSAGE);
    expect(loadEmergencySave('round-1', 'player-1')?.inProgressShotsByHole[0]).toHaveLength(1);

    await autoSave(hook, [shot(1), shot(2)]);
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(mocks.savePartialRound).toHaveBeenCalledTimes(1);
    expect(beacon.send).not.toHaveBeenCalled();
  });

  it('a finished hole asks once and does not leave the hole as saved', async () => {
    const hook = render();
    await flush();
    mocks.savePartialRound.mockResolvedValue(refused);
    let done: boolean | undefined;
    await act(async () => { done = await hook.result.current.handleHoleComplete(0, statsFor(1, 4)); });
    expect(done).toBe(false);
    expect(mocks.savePartialRound).toHaveBeenCalledTimes(1);
    expect(hook.result.current.error).toBe(ROUND_BEHIND_MESSAGE);
  });

  it('says so when the answer comes after the player went on, and sends nothing more', async () => {
    vi.useFakeTimers();
    try {
      const hook = render();
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      let answer: (value: unknown) => void = () => {};
      mocks.savePartialRound.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
      let done: boolean | undefined;
      await act(async () => {
        const finishing = hook.result.current.handleHoleComplete(0, statsFor(1, 4));
        await vi.advanceTimersByTimeAsync(5_000);
        done = await finishing;
      });
      expect(done).toBe(true);
      expect(hook.result.current.waitingHoles).toEqual([0]);

      await act(async () => { answer(refused); await vi.advanceTimersByTimeAsync(0); });
      expect(hook.result.current.error).toBe(ROUND_BEHIND_MESSAGE);

      // The hole that waits is not sent again, and the next one is not taken as if it only waited for signal.
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      await act(async () => { done = await hook.result.current.handleHoleComplete(1, statsFor(2, 3)); });
      expect(done).toBe(false);
      expect(mocks.savePartialRound).toHaveBeenCalledTimes(1);
      expect(loadEmergencySave('round-1', 'player-1')?.completedHoleStats[0]?.score).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Save for later stays on the round', async () => {
    const hook = render();
    await flush();
    mocks.savePartialRound.mockResolvedValue(refused);
    await act(async () => { await hook.result.current.handleSaveForLater(); });
    expect(mocks.router.push).not.toHaveBeenCalled();
    expect(ports.showToast).toHaveBeenCalledTimes(1);
    expect(ports.showToast).toHaveBeenCalledWith(ROUND_BEHIND_MESSAGE, 'error');
  });
});

describe('restoring this phone\'s copy', () => {
  it('keeps the holes the saved round has and the copy does not', async () => {
    copy(Date.now(), { completedHoleStats: [statsFor(1, 5)], inProgressShotsByHole: { 1: [shot(1)] } });
    const scoredHoles = [{ ...holes[0]!, score: 4 }, { ...holes[1]!, score: 3 }];
    const hook = render({ holes: scoredHoles, completedHoleStats: [statsFor(1, 4), statsFor(2, 3)] });
    await flush();
    act(() => hook.result.current.handleRestoreRecovery());
    expect(hook.result.current.completedHoleStats.map((s) => s?.score)).toEqual([5, 3]);
    expect(hook.result.current.holes[1]!.score).toBe(3);
    expect(hook.result.current.inProgressShotsByHole[1]).toBeUndefined();
  });

  it('keeps a hole the player reopened open, with its shots', async () => {
    copy(Date.now(), { completedHoleStats: [statsFor(1, 4)], inProgressShotsByHole: { 1: [shot(1), shot(2)] }, reopenedHoles: [2] });
    const scoredHoles = [{ ...holes[0]!, score: 4 }, { ...holes[1]!, score: 3 }];
    const hook = render({ holes: scoredHoles, completedHoleStats: [statsFor(1, 4), statsFor(2, 3)] });
    await flush();
    act(() => hook.result.current.handleRestoreRecovery());
    expect(hook.result.current.completedHoleStats[1]).toBeUndefined();
    expect(hook.result.current.inProgressShotsByHole[1]).toHaveLength(2);
  });

  it('writes the reopened hole into the phone copy', async () => {
    const scoredHoles = [{ ...holes[0]!, score: 4 }, { ...holes[1]!, score: null }];
    const hook = render({ holes: scoredHoles, completedHoleStats: [statsFor(1, 4)] });
    await flush();
    act(() => hook.result.current.handleHoleStatsUpdate(0, null));
    mocks.savePartialRound.mockRejectedValue(new TypeError('Load failed'));
    await autoSave(hook, [shot(1)]);
    expect(loadEmergencySave('round-1', 'player-1')?.reopenedHoles).toEqual([1]);
  });
});

// EAR-C38: hiding the page sends the round only when the server may not have it.
describe('hiding the page', () => {
  const hide = () => act(() => { window.dispatchEvent(new Event('pagehide')); window.dispatchEvent(new Event('pageshow')); });

  it('sends nothing when the last save landed and nothing changed, and always sends after a new shot', async () => {
    const hook = render();
    await flush();
    hide();
    expect(beacon.send).toHaveBeenCalledTimes(1);
    expect(await autoSave(hook, [shot(1)])).toBeNull();
    hide();
    hide();
    expect(beacon.send).toHaveBeenCalledTimes(1);
    mocks.savePartialRound.mockRejectedValueOnce(new TypeError('Load failed'));
    await autoSave(hook, [shot(1), shot(2)]);
    hide();
    expect(beacon.send).toHaveBeenCalledTimes(2);
    expect(loadEmergencySave('round-1', 'player-1')?.inProgressShotsByHole[0]).toHaveLength(2);
  });

  it('sends again until the server shows the lock send landed, then stops', async () => {
    const first = render();
    await flush();
    hide();
    hide();
    expect(beacon.send).toHaveBeenCalledTimes(2);
    first.unmount();
    vi.clearAllMocks();
    render();
    await flush();
    hide();
    const sync = vi.mocked(useRoundStatusSync).mock.calls.at(-1)![0];
    await act(async () => { await sync.onRoundStale?.({ currentUpdatedAt: '2026-09-30T13:00:00.000Z', status: 'in_progress' }); });
    hide();
    expect(beacon.send).toHaveBeenCalledTimes(1);
  });
});

// RND-C9: every shot is on the phone, so no signal is no reason to hold the player on the round.
it('Save for later with no signal keeps the round on the phone and leaves', async () => {
  const hook = render();
  await flush();
  await autoSave(hook, [shot(1), shot(2)]);
  mocks.savePartialRound.mockRejectedValue(new TypeError('Load failed'));
  act(() => hook.result.current.setShowExitModal(true));
  await act(async () => { await hook.result.current.handleSaveForLater(); });
  expect(mocks.router.push).toHaveBeenCalledTimes(1);
  expect(hook.result.current.showExitModal).toBe(false);
  expect(ports.showToast).toHaveBeenCalledExactlyOnceWith(SAVED_ON_PHONE_MESSAGE, 'info');
  expect(loadEmergencySave('round-1', 'player-1')?.inProgressShotsByHole[0]).toHaveLength(2);
});

it('Save for later stays, and says so, when the server itself failed', async () => {
  const hook = render();
  await flush();
  mocks.savePartialRound.mockRejectedValue(Object.assign(new Error('boom'), { digest: '1' }));
  await act(async () => { await hook.result.current.handleSaveForLater(); });
  expect(mocks.router.push).not.toHaveBeenCalled();
  expect(ports.showToast).toHaveBeenCalledWith('Failed to save round. Please try again.', 'error');
});
