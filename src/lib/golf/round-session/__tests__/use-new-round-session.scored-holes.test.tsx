/**
 * The new-round engine's half of rounds-02 (an older phone never takes away scored holes) and rounds-10 (the lock save
 * keeps the course, tee and qualifier), through the real hook with every server action and browser store stubbed
 * (harness as `use-new-round-session.preservation.test.tsx`).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ShotRecord } from '@/lib/types/golf';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  savePartialRound: vi.fn(),
  deleteInProgressRound: vi.fn(),
  deleteOfflineRound: vi.fn(async () => {}),
  connected: true,
}));

vi.mock('next/navigation', () => {
  const searchParams = new URLSearchParams();
  return { useRouter: () => mocks.router, useSearchParams: () => searchParams };
});
vi.mock('@/app/golf/actions/round-submit', () => ({
  submitGolfRoundComprehensive: vi.fn(),
}));
vi.mock('@/app/golf/actions/round-partial', () => ({
  savePartialRound: (...args: unknown[]) => mocks.savePartialRound(...args),
  deleteInProgressRound: (...args: unknown[]) => mocks.deleteInProgressRound(...args),
}));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({
  getPlayerQualifiers: vi.fn(async () => ({ success: true, data: [] })),
  getNextQualifierRoundNumber: vi.fn(),
}));
vi.mock('@/app/golf/actions/saved-courses', () => ({
  getPlayerSavedCourses: vi.fn(async () => ({ success: true, data: [] })),
  getRecentCoursesForPlayer: vi.fn(async () => ({ success: true, data: [] })),
  savePlayerCourse: vi.fn(),
  touchSavedCourse: vi.fn(async () => ({ success: true })),
}));
vi.mock('@/app/golf/actions/course-library', () => ({ contributeCourseFromRound: vi.fn() }));
const staleness = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock('@/app/golf/actions/round-drafts', () => ({ checkRoundStaleness: (...args: unknown[]) => staleness.check(...args) }));
vi.mock('@/app/golf/actions/round-type', () => ({ updateRoundType: vi.fn() }));
vi.mock('@/hooks/golf/use-connection-status', () => ({
  useConnectionStatus: () => ({ isOnline: true, isConnected: mocks.connected, quality: 'excellent' }),
}));
vi.mock('@/hooks/golf/use-round-status-sync', () => ({ useRoundStatusSync: vi.fn() }));
vi.mock('@/stores/offline-sync-store', () => {
  const state = { updatePendingCount: vi.fn(async () => {}), setOnline: vi.fn(), setSlowConnection: vi.fn() };
  const status = { syncError: null, pendingCount: { total: 0 } };
  return {
    useOfflineSyncStore: Object.assign(() => state, { getState: () => state }),
    useOfflineSyncStatus: () => status,
  };
});
vi.mock('@/lib/offline/sync-engine', () => ({
  getSyncEngine: () => ({ registerCallback: vi.fn(), unregisterCallback: vi.fn(), start: vi.fn(), stop: vi.fn(), syncNow: vi.fn() }),
}));
vi.mock('@/lib/offline/indexed-db', () => ({
  saveOfflineRound: vi.fn(async () => {}),
  deleteOfflineRound: (...args: unknown[]) => mocks.deleteOfflineRound(...(args as [])),
}));
const beacon = vi.hoisted(() => ({ send: vi.fn((..._args: unknown[]) => true) }));
vi.mock('@/lib/offline/partial-save-beacon', () => ({ beaconPartialSave: (...args: unknown[]) => beacon.send(...args) }));
vi.mock('@/lib/offline/shot-storage', () => ({
  getRoundRecoverySnapshots: vi.fn(async () => []),
  saveRoundRecoverySnapshot: vi.fn(async () => {}),
  deleteRoundRecoverySnapshot: vi.fn(async () => {}),
  clearRoundRecoverySnapshotThrough: vi.fn(async () => {}),
}));
vi.mock('@/lib/recovery/use-active-work', () => ({ useActiveWork: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({
  logError: vi.fn(),
  isStaleServerActionError: () => false,
  softReloadForStaleServerAction: vi.fn(),
}));
vi.mock('@/lib/golf/new-round-setup-restore-signal', () => ({ reportRoundSetupRestoredAfterReload: vi.fn() }));
vi.mock('@/lib/golf/round-start-guard-signal', () => ({
  reportDuplicateCompletedRoundWarned: vi.fn(),
  reportRoundStartValidationBlocked: vi.fn(),
}));

import { useNewRoundSession, type NewRoundStartForm } from '@/lib/golf/round-session/use-new-round-session';
import { isAutoSaveHeld, type AutoSaveHeldError } from '@/hooks/golf/use-shot-state-machine';
import { emergencySave, loadEmergencySave } from '@/lib/utils/emergency-save';
import { ROUND_BEHIND_MESSAGE, ROUND_BEHIND_OPENED_MESSAGE } from '@/lib/golf/round-missing-recovery';
import { SAVED_ON_PHONE_MESSAGE } from '@/lib/golf/round-session/saved-on-phone';
import type { HoleStats } from '@/lib/types/golf';

const ports = { showToast: vi.fn(), hideMobileNav: vi.fn(), showMobileNav: vi.fn(), haptic: vi.fn() };
const holes = Array.from({ length: 18 }, (_, i) => ({ holeNumber: i + 1, par: 4, yardage: 400 + i }));
const form: NewRoundStartForm = {
  setup: {
    courseName: 'Pinehurst No. 2',
    courseCity: 'Pinehurst',
    courseState: 'NC',
    courseRating: '75.4',
    courseSlope: '135',
    teesPlayed: 'Blue',
    roundType: 'practice',
    roundDate: '2020-01-01',
  },
  qualifierId: null,
  qualifierRoundNumber: null,
  courseId: 'course-1',
  teeId: 'tee-1',
  holes,
  saveCourse: false,
};
const TEE: ShotRecord = {
  shotNumber: 1,
  shotType: 'tee',
  clubType: 'driver',
  lieBefore: 'tee',
  distanceToHoleBefore: 400,
  distanceUnitBefore: 'yards',
  result: 'fairway',
  distanceToHoleAfter: 150,
  distanceUnitAfter: 'yards',
  shotDistance: 250,
  isPenalty: false,
};
const created = { success: true, data: { roundId: 'round-1', updatedAt: '2026-09-30T12:00:00.000Z' } };

async function started() {
  const hook = renderHook(() => useNewRoundSession({ playerId: 'player-1', ports }));
  await act(async () => {
    await hook.result.current.start(form);
  });
  expect(hook.result.current.savedRoundIdRef.current).toBe('round-1');
  mocks.savePartialRound.mockClear();
  return hook;
}

async function autoSave(hook: Awaited<ReturnType<typeof started>>, shots: ShotRecord[]): Promise<unknown> {
  let thrown: unknown = null;
  await act(async () => {
    try {
      await hook.result.current.handleAutoSave(shots, 0);
    } catch (error) {
      thrown = error;
    }
  });
  return thrown;
}

const refused = { success: false, error: 'would_drop_scored_holes', code: 'would_drop_scored_holes', holes: [2], roundId: 'round-1' };
const statsFor = (holeNumber: number, score: number) =>
  ({ holeNumber, par: 4, yardage: 400, score, putts: 2, shots: [] }) as unknown as HoleStats;

beforeEach(() => {
  window.localStorage.clear();
  mocks.connected = true;
  mocks.savePartialRound.mockResolvedValue(created);
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
});
afterEach(() => {
  vi.clearAllMocks();
});

it('the lock save carries the course, the tee and a hole opened again', async () => {
  const hook = await started();
  act(() => hook.result.current.handleHoleStatsUpdate(1, statsFor(2, 4)));
  act(() => hook.result.current.handleHoleStatsUpdate(1, null));
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(beacon.send).toHaveBeenCalledTimes(1);
  expect(beacon.send.mock.calls[0]![0]).toMatchObject({ courseId: 'course-1', teeId: 'tee-1', reopenedHoles: [2] });
  expect(beacon.send.mock.calls[0]![0]).not.toHaveProperty('expectedUpdatedAt');
});

it('names an opened hole until a save that named it lands', async () => {
  const hook = await started();
  act(() => hook.result.current.handleHoleStatsUpdate(1, statsFor(2, 4)));
  act(() => hook.result.current.handleHoleStatsUpdate(1, null));
  await autoSave(hook, [TEE]);
  expect(mocks.savePartialRound.mock.calls.at(-1)![0].reopenedHoles).toEqual([2]);
  await autoSave(hook, [TEE, { ...TEE, shotNumber: 2 }]);
  expect(mocks.savePartialRound.mock.calls.at(-1)![0].reopenedHoles).toBeUndefined();
});

it('a refused save stops this phone writing, says why, and keeps its shots', async () => {
  const hook = await started();
  mocks.savePartialRound.mockResolvedValue(refused);
  const thrown = await autoSave(hook, [TEE]);
  expect(isAutoSaveHeld(thrown)).toBe(true);
  expect((thrown as AutoSaveHeldError).reason).toBe('blocked');
  expect(hook.result.current.error).toBe(ROUND_BEHIND_MESSAGE);
  expect(loadEmergencySave('round-1', 'player-1')?.inProgressShotsByHole[0]).toHaveLength(1);
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(beacon.send).not.toHaveBeenCalled();
});

it('a finished hole asks once and keeps the player on it: more signal would not change the answer', async () => {
  const hook = await started();
  mocks.savePartialRound.mockResolvedValue(refused);
  let done: boolean | undefined;
  await act(async () => { done = await hook.result.current.handleHoleComplete(0, statsFor(1, 4)); });
  expect(done).toBe(false);
  expect(mocks.savePartialRound).toHaveBeenCalledTimes(1);
  expect(hook.result.current.error).toBe(ROUND_BEHIND_MESSAGE);
  expect(hook.result.current.waitingHoles).toEqual([]);
});

it('a refused restore opens the saved round and keeps the copy on the phone', async () => {
  emergencySave({
    playerId: 'player-1',
    roundId: 'round-1',
    timestamp: Date.now(),
    setupData: form.setup,
    holes: holes.map((h) => ({ number: h.holeNumber, par: h.par, yardage: h.yardage, score: null })),
    completedHoleStats: [statsFor(1, 4)],
    inProgressShotsByHole: {},
    currentHoleIndex: 1,
  });
  mocks.savePartialRound.mockResolvedValue(refused);
  const hook = renderHook(() => useNewRoundSession({ playerId: 'player-1', ports }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(hook.result.current.newRoundRecoveryData).not.toBeNull();
  await act(async () => { await hook.result.current.handleRestoreRecovery(); });
  expect(mocks.router.push).toHaveBeenCalledWith(expect.stringMatching(/continue\/round-1$/));
  expect(ports.showToast).toHaveBeenCalledWith(ROUND_BEHIND_OPENED_MESSAGE, 'warning');
  expect(loadEmergencySave('round-1', 'player-1')).not.toBeNull();
});

// EAR-C38
it('hiding the page sends only a round the server may not have', async () => {
  const hide = () => act(() => { window.dispatchEvent(new Event('pagehide')); window.dispatchEvent(new Event('pageshow')); });
  const hook = await started();
  expect(await autoSave(hook, [TEE])).toBeNull();
  hide();
  hide();
  expect(beacon.send).not.toHaveBeenCalled();
  mocks.savePartialRound.mockRejectedValueOnce(new TypeError('Load failed'));
  await autoSave(hook, [TEE, { ...TEE, shotNumber: 2 }]);
  hide();
  expect(beacon.send).toHaveBeenCalledTimes(1);
});

// RND-C9
it('Save for later with no signal keeps the round on the phone and leaves', async () => {
  const hook = await started();
  await autoSave(hook, [TEE]);
  mocks.savePartialRound.mockRejectedValue(new TypeError('Load failed'));
  await act(async () => { await hook.result.current.handleSaveForLater(); });
  expect(mocks.router.push).toHaveBeenCalledTimes(1);
  expect(ports.showToast).toHaveBeenCalledExactlyOnceWith(SAVED_ON_PHONE_MESSAGE, 'info');
  const copy = loadEmergencySave('round-1', 'player-1');
  expect(copy?.inProgressShotsByHole[0]).toHaveLength(1);
  expect(copy?.setupData).toMatchObject({ courseId: 'course-1', teeId: 'tee-1' });
});

it('Save for later stays, and throws, when the server itself failed', async () => {
  const hook = await started();
  mocks.savePartialRound.mockRejectedValue(Object.assign(new Error('boom'), { digest: '1' }));
  await expect(act(() => hook.result.current.handleSaveForLater())).rejects.toThrow('boom');
  expect(mocks.router.push).not.toHaveBeenCalled();
});
