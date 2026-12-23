'use client';

import { useEffect } from 'react';
import { getSyncEngine } from '@/lib/offline/sync-engine';
import { isUnansweredSyncError } from '@/lib/offline/sync-failure';
import { useOfflineSyncStore } from '@/stores/offline-sync-store';
import { useServiceWorker } from '@/hooks/golf/use-service-worker';
import { chReport } from '../lib/track';
import { CH_UPDATE_CHECK_MS, announceNewVersion } from '../lib/new-version';

/**
 * Starts the offline sync engine for the whole Clubhouse session, as the
 * Fairway shell's OfflineProvider does. Without it the engine ran only while a
 * round screen was open, so a round, hole or shot queued offline waited until
 * the player opened a round again. No UI: the store it feeds drives
 * Clubhouse's own offline banner and round screens.
 *
 * It also registers the service worker (public/sw.js), which only Fairway's
 * OfflineProvider used to do: the offline page, the cached dashboard pages and
 * the Background Sync wake-up. The hook turns the worker's SYNC_REQUESTED
 * message into the `sw-sync-requested` event handled below. Production builds
 * only; in development the hook unregisters any worker instead.
 */
export function OfflineSync() {
  // A new worker installing over the one in control is a new deploy: NewVersionPrompt offers the reload (lib/new-version.ts).
  const { registration } = useServiceWorker({ immediate: true, onUpdateAvailable: announceNewVersion });
  // The browser looks for a new worker on a full page load, which a long-open Clubhouse tab rarely does: ask again when the page
  // comes back into view and every half hour, quietly (an offline check simply fails).
  useEffect(() => {
    if (!registration) return;
    let last = Date.now();
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < CH_UPDATE_CHECK_MS) return;
      last = Date.now();
      registration.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, CH_UPDATE_CHECK_MS);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
    };
  }, [registration]);
  useEffect(() => {
    const engine = getSyncEngine();
    const waiting = new Set<string>();
    engine.setCallbacks({
      // Mirror the engine's state; calling startSync() here would re-enter the
      // engine's concurrency guard (see OfflineProvider).
      onSyncStart: () => useOfflineSyncStore.getState().markSyncStarted(),
      onSyncProgress: () => {},
      onSyncComplete: (result) => {
        useOfflineSyncStore.getState().completeSync(result.syncedRounds + result.syncedHoles + result.syncedShots > 0);
      },
      onSyncError: (error) => {
        // The whole pass failed (the engine caught it): the banner shows it, and it is reported once per pass.
        chReport(error, { surface: 'offline-sync', action: 'sync.failed', severity: 'low' });
        useOfflineSyncStore.getState().failSync(error.message);
      },
      // A queued round, hole or shot that fails to sync used to leave no server signal, so a round stranded on a phone was
      // invisible (swap audit §18). Every failure is reported; the one that ends the retries is high severity.
      // One with no signal is tried again for as long as it takes, so it is reported once, not on every try (rounds-06).
      onItemFailed: (type, offlineId, error) => {
        if (isUnansweredSyncError(error)) {
          if (waiting.has(offlineId)) return;
          waiting.add(offlineId);
        }
        const final = error === 'Max sync attempts reached';
        chReport(new Error(`Offline ${type} sync failed: ${error}`), {
          surface: 'offline-sync',
          action: final ? 'sync.gaveUp' : 'sync.itemFailed',
          severity: final ? 'high' : 'low',
          extra: { itemType: type, offlineId },
        });
      },
    });
    let cancelled = false;
    engine
      .initialize()
      .then(async () => {
        if (cancelled) return;
        useOfflineSyncStore.getState().setReady(true);
        await useOfflineSyncStore.getState().refreshPendingCounts();
      })
      .catch((err: unknown) => {
        // The engine retries on the next reconnect; a round screen still syncs on its own. Reported: queued rounds wait until then.
        chReport(err, { surface: 'offline-sync', action: 'initialize', severity: 'low' });
      });
    const onSwSync = () => {
      // syncAll catches its own failures and reports them through onSyncError above; this only keeps a surprise quiet.
      engine.syncAll().catch(() => {});
    };
    window.addEventListener('sw-sync-requested', onSwSync);
    // Opened again from the background: send what is waiting now, not on the next tick.
    const onVisible = () => {
      if (document.visibilityState === 'visible') engine.wake();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('sw-sync-requested', onSwSync);
      engine.stopAutoSync();
    };
  }, []);
  return null;
}
