/**
 * every-page-01, the round part: a finished round that can't be sent keeps the player on the round, with the card that
 * says it is safe, through the real hook with every server action and browser store stubbed (harness as
 * `use-continue-round-session.ports.test.tsx`, for a new round).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  savePartialRound: vi.fn(),
  submitGolfRoundComprehensive: vi.fn(),
  deleteInProgressRound: vi.fn(),
  saveOfflineRound: vi.fn(async (..._args: unknown[]) => {}),
  deleteOfflineRound: vi.fn(async (..._args: unknown[]) => {}),
  connected: true,
}));

vi.mock('next/navigation', () => {
  const searchParams = new URLSearchParams();
  return { useRouter: () => mocks.router, useSearchParams: () => searchParams };
});
vi.mock('@/app/golf/actions/round-submit', () => ({
  submitGolfRoundComprehensive: (...args: unknown[]) => mocks.submitGolfRoundComprehensive(...args),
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
  saveOfflineRound: (...args: unknown[]) => mocks.saveOfflineRound(...args),
  deleteOfflineRound: (...args: unknown[]) => mocks.deleteOfflineRound(...args),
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
import { LEGACY_ROUND_ROUTES } from '@/lib/golf/round-session/routes';
import { loadEmergencySave } from '@/lib/utils/emergency-save';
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
const created = { success: true, data: { roundId: 'round-1', updatedAt: '2026-09-30T12:00:00.000Z' } };
const stats = holes.map((h) => ({ holeNumber: h.holeNumber, par: 4, yardage: h.yardage, score: 4, putts: 2, shots: [] })) as unknown as HoleStats[];
const SAVED = 'Your round is saved on this device. Send it again when you have a signal.';

async function started() {
  const hook = renderHook(() => useNewRoundSession({ playerId: 'player-1', ports }));
  await act(async () => {
    await hook.result.current.start(form);
  });
  expect(hook.result.current.savedRoundIdRef.current).toBe('round-1');
  return hook;
}
const submit = (hook: Awaited<ReturnType<typeof started>>) =>
  act(async () => {
    await hook.result.current.handleRoundSubmit(stats);
  });
const queuedIds = () => mocks.saveOfflineRound.mock.calls.map((call) => (call[0] as { id: string }).id);

beforeEach(() => {
  window.localStorage.clear();
  mocks.savePartialRound.mockResolvedValue(created);
  mocks.submitGolfRoundComprehensive.mockReset();
});
afterEach(() => {
  vi.clearAllMocks();
});

it('stays on the round with the saved line when there is no signal', async () => {
  const hook = await started();
  // What an iPhone says.
  mocks.submitGolfRoundComprehensive.mockRejectedValue(new TypeError('Load failed'));
  await submit(hook);
  expect(mocks.router.push).not.toHaveBeenCalled();
  expect(hook.result.current.step).toBe('submitting');
  expect(hook.result.current.error).toBe(SAVED);
  expect(queuedIds()).toEqual(['round-1']);
});

it('posts on the next try and drops the copy it had kept', async () => {
  const hook = await started();
  mocks.submitGolfRoundComprehensive.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await submit(hook);
  mocks.submitGolfRoundComprehensive.mockResolvedValue({ success: true, data: { roundId: 'round-1' } });
  await submit(hook);
  expect(hook.result.current.completedRoundId).toBe('round-1');
  expect(mocks.deleteOfflineRound).toHaveBeenCalledWith('round-1');
});

it('keeps one copy, not one for every try, when the round has no id yet', async () => {
  const hook = await started();
  hook.result.current.savedRoundIdRef.current = null;
  mocks.submitGolfRoundComprehensive.mockRejectedValue(new TypeError('Failed to fetch'));
  await submit(hook);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await submit(hook);
  const [first, second] = queuedIds();
  expect(first).toMatch(/^pending_submit_/);
  expect(second).toBe(first);
});

it('opens the round when the phone had already sent it by itself, so it is never posted twice', async () => {
  const hook = await started();
  mocks.submitGolfRoundComprehensive.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await submit(hook);
  mocks.submitGolfRoundComprehensive.mockResolvedValue({ success: false, error: 'This round has already been submitted. It cannot be submitted again.' });
  await submit(hook);
  expect(mocks.submitGolfRoundComprehensive.mock.calls.map((call) => call[1])).toEqual(['round-1', 'round-1']);
  expect(mocks.router.replace).toHaveBeenCalledWith(LEGACY_ROUND_ROUTES.round('round-1'));
  // Nothing is left for the sender to try again and call unsaved.
  expect(mocks.deleteOfflineRound).toHaveBeenCalledWith('round-1');
  expect(hook.result.current.completedRoundId).toBeNull();
});

/** RND-C17: nine of 18 scored, then the player finishes the round as nine holes. */
async function withNine() {
  const hook = await started();
  await act(async () => {
    hook.result.current.setCompletedHoleStats(stats.slice(0, 9));
  });
  return hook;
}
const sentRounds = () => mocks.submitGolfRoundComprehensive.mock.calls.map((call) => call[0] as { finishAsNine?: boolean; holes: HoleStats[] });

it('finishes a round early as nine holes: the nine are sent, marked as the player\u2019s choice', async () => {
  const hook = await withNine();
  expect(hook.result.current.nineToFinish).toMatchObject({ first: 1, strokes: 36, toPar: 0 });
  mocks.submitGolfRoundComprehensive.mockResolvedValue({ success: true, data: { roundId: 'round-1' } });
  await act(async () => {
    await hook.result.current.handleFinishAsNine();
  });
  expect(sentRounds()[0]).toMatchObject({ finishAsNine: true });
  expect(sentRounds()[0]!.holes).toHaveLength(9);
  expect(hook.result.current.completedRoundId).toBe('round-1');
});

it('a nine that can\u2019t be sent is never sent by the phone on its own: Try again sends it, Go back keeps all 18 open', async () => {
  const hook = await withNine();
  mocks.submitGolfRoundComprehensive.mockRejectedValue(new TypeError('Load failed'));
  await act(async () => {
    await hook.result.current.handleFinishAsNine();
  });
  expect(hook.result.current.error).toBe(SAVED);
  expect(queuedIds()).toEqual([]);
  const copy = loadEmergencySave('round-1', 'player-1')!;
  expect(copy.holes).toHaveLength(18);
  expect(copy.submissionIntent).toBeUndefined();
  await act(async () => hook.result.current.handleSubmitRetry());
  expect(sentRounds().map((r) => [r.finishAsNine, r.holes.length])).toEqual([[true, 9], [true, 9]]);
  act(() => hook.result.current.handleSubmitGoBack());
  expect(hook.result.current.step).toBe('tracking');
  expect(hook.result.current.completedHoleStats).toHaveLength(9);
  // The full round, once it is played, posts as 18.
  await submit(hook);
  expect(sentRounds().at(-1)!.finishAsNine).toBeUndefined();
  expect(hook.result.current.finishingNine).toBeNull();
});
