/**
 * rounds-05: the sender is one engine for the whole app, and the shell owns it. New round used to stop it on the way out,
 * and nothing started it again, so a round queued after that waited until the app was reopened. The shell, New round, the
 * engine, the store and the device's round store are the real ones here; only the server and the phone's extras are stubbed.
 */
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installFakeIndexedDB, databases, type Row } from '@/lib/offline/__fixtures__/fake-indexeddb';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  saveRoundDraft: vi.fn(async () => ({ success: true, data: { roundId: 'server-1', lastAutoSave: '2026-12-22T00:00:00.000Z' } })),
}));
vi.mock('next/navigation', () => {
  const searchParams = new URLSearchParams();
  return { useRouter: () => mocks.router, useSearchParams: () => searchParams };
});

vi.mock('@/app/golf/actions/round-submit', () => ({
  submitGolfRoundComprehensive: vi.fn(),
}));
vi.mock('@/app/golf/actions/round-partial', () => ({
  savePartialRound: vi.fn(),
  deleteInProgressRound: vi.fn(),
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
vi.mock('@/app/golf/actions/course-library', () => ({
  contributeCourseFromRound: vi.fn(),
}));
vi.mock('@/app/golf/actions/round-drafts', () => ({ checkRoundStaleness: vi.fn(), saveRoundDraft: mocks.saveRoundDraft }));
vi.mock('@/app/golf/actions/round-type', () => ({ updateRoundType: vi.fn() }));
vi.mock('@/hooks/golf/use-connection-status', () => ({
  useConnectionStatus: () => ({ isOnline: true, isConnected: true, quality: 'excellent' }),
}));
vi.mock('@/hooks/golf/use-round-status-sync', () => ({ useRoundStatusSync: vi.fn() }));
vi.mock('@/lib/recovery/use-active-work', () => ({ useActiveWork: vi.fn() }));
vi.mock('@/hooks/golf/use-service-worker', () => ({ useServiceWorker: () => ({ registration: null }) }));

import { OfflineSync } from '../shell/OfflineSync';
import { useNewRoundSession } from '@/lib/golf/round-session/use-new-round-session';
import { saveOfflineRound } from '@/lib/offline/indexed-db';
import { getSyncEngine } from '@/lib/offline/sync-engine';
import { setSyncSessionPlayer } from '@/lib/offline/session-player';

const ports = { showToast: vi.fn(), hideMobileNav: vi.fn(), showMobileNav: vi.fn(), haptic: vi.fn() };

beforeEach(() => {
  databases.clear();
  installFakeIndexedDB();
  setSyncSessionPlayer('player-1');
  vi.useFakeTimers();
});
afterEach(() => {
  getSyncEngine().stopAutoSync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('still sends a round queued after New round was opened and closed', async () => {
  const shell = render(<OfflineSync />);
  await act(() => vi.advanceTimersByTimeAsync(100));

  const newRound = renderHook(() => useNewRoundSession({ playerId: 'player-1', ports }));
  await act(() => vi.advanceTimersByTimeAsync(100));
  newRound.unmount();

  await saveOfflineRound({ id: 'later', playerId: 'player-1', draftData: { step: 'tracking' } });
  expect(mocks.saveRoundDraft).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(61_000));

  expect(mocks.saveRoundDraft).toHaveBeenCalledTimes(1);
  const row = databases.get('golfhelm_offline')!.stores.get('offline_rounds')!.rows.get('later') as Row;
  expect(row.syncStatus).toBe('synced');
  shell.unmount();
});
