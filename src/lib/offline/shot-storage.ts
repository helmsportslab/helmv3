/**
 * Shot Storage Layer for Complete Offline Golf Round Tracking
 *
 * Extended IndexedDB storage specifically for shots, holes, and rounds
 * with enhanced sync status tracking and offline-first capabilities.
 *
 * Features:
 * - Complete round storage with holes and shots
 * - Individual shot queuing with sync status
 * - Hole-level aggregation and tracking
 * - Optimistic sync with conflict resolution support
 * - Exponential backoff retry metadata
 */

import type { GolfShot, GolfHole, GolfRound } from '@/lib/types/golf';
import type { Json } from '@/lib/types/database';
import type { EmergencySaveData } from '@/lib/utils/emergency-save';
import { logError } from '@/lib/error-logging';

// ============================================================================
// TYPES
// ============================================================================

export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'failed';

interface OfflineMetadata {
  _offline_id: string;
  _sync_status: SyncStatus;
  _created_offline: string; // ISO timestamp
  _retry_count: number;
  _last_retry?: string; // ISO timestamp
  _error_message?: string;
  _server_id?: string; // ID from server after sync
  _conflict_resolved?: boolean;
}

export interface OfflineShot extends Partial<GolfShot>, OfflineMetadata {
  hole_offline_id?: string;
  round_offline_id: string;
  shot_number: number;
  shot_type: string;
  club_type: string;
  result: string;
  distance_to_hole_before?: number | null;
  distance_to_hole_after?: number | null;
  shot_distance?: number | null;
  is_penalty?: boolean;
  penalty_type?: string | null;
  miss_direction?: string | null;
  lie_before?: string | null;
  distance_unit_before?: string | null;
  distance_unit_after?: string | null;
}

export interface OfflineHole extends Partial<GolfHole>, OfflineMetadata {
  round_offline_id: string;
  hole_number: number;
  par: number;
  yardage?: number | null;
  score?: number | null;
  putts?: number | null;
  fairway_hit?: boolean | null;
  green_in_regulation?: boolean | null;
  driving_distance?: number | null;
  approach_proximity?: number | null;
  first_putt_distance?: number | null;
  scramble_attempt?: boolean | null;
  scramble_made?: boolean | null;
  sand_save_attempt?: boolean | null;
  sand_save_made?: boolean | null;
}

export interface OfflineRound extends Partial<GolfRound>, OfflineMetadata {
  player_id: string;
  course_name: string;
  course_city?: string | null;
  course_state?: string | null;
  course_rating?: number | null;
  course_slope?: number | null;
  tees_played?: string | null;
  round_type: string;
  round_date: string;
  total_score?: number | null;
  total_to_par?: number | null;
  total_putts?: number | null;
  fairways_hit?: number | null;
  greens_in_regulation?: number | null;
  holes_to_play: number;
  current_hole?: number | null;
  status: string;
  draft_data?: Json | null;
}

export interface SyncResult {
  success: boolean;
  syncedRounds: number;
  syncedHoles: number;
  syncedShots: number;
  failedItems: number;
  errors: string[];
  /**
   * Set when the run was DECLINED rather than attempted — currently only
   * because a sync was already in flight.
   *
   * `success: false` alone could not distinguish "we tried and something
   * broke" from "we did not need to try", and callers rendered both as a
   * failure. A player mid-round therefore saw a red "Sync error — Sync
   * already in progress" toast describing the concurrency guard doing its job,
   * while the in-flight sync it deferred to was busy saving their shots
   * correctly. Nothing had failed and nothing was lost.
   */
  declined?: 'already-running';
}

/**
 * A complete, local-only round snapshot. This is deliberately separate from
 * the sync queue: a safety copy must never be mistaken for a server write and
 * replayed by the sync engine.
 */
export interface RoundRecoverySnapshot {
  key: string;
  roundId: string | null;
  timestamp: number;
  data: EmergencySaveData;
}

interface OfflineStats {
  pendingRounds: number;
  pendingHoles: number;
  pendingShots: number;
  failedItems: number;
  lastSyncAttempt: string | null;
  lastSuccessfulSync: string | null;
  storageUsed: number;
  storageQuota: number;
}

// ============================================================================
// CONSTANTS
// ============================================================================

const DB_NAME = 'golfhelm_offline_v2';
const DB_VERSION = 3;

// Store names
const SHOTS_STORE = 'offline_shots';
const HOLES_STORE = 'offline_holes';
const ROUNDS_STORE = 'offline_rounds';
const SYNC_META_STORE = 'sync_metadata';
const RECOVERY_SNAPSHOTS_STORE = 'round_recovery_snapshots';

// Retry configuration (exponential backoff)
const INITIAL_RETRY_DELAY_MS = 1000; // 1 second
const MAX_RETRY_DELAY_MS = 60000; // 60 seconds
export const MAX_RETRY_COUNT = 10;

// Cleanup
const DATA_EXPIRY_DAYS = 30;

// ============================================================================
// DATABASE INITIALIZATION
// ============================================================================

let dbInstance: IDBDatabase | null = null;
let dbInitPromise: Promise<IDBDatabase> | null = null;

/**
 * Set once browser storage becomes unavailable for this tab — either an
 * `indexedDB.open()` failure or an exhausted read-transaction retry. Both are
 * device-level conditions from the app's perspective: retrying each recovery
 * read only repeats the same OS-level round-trip and can never be allowed to
 * block the server-backed Continue Round flow.
 * ("Internal error opening backing store", 5 production events from WebKit's
 * storage-eviction/quota quirks), not a stale-connection race. This is
 * distinct from `dbInstance`/`dbInitPromise`: those get reset and retried
 * (a closed connection or an in-flight open can resolve on the next call),
 * but a backing-store failure does not resolve mid-session — retrying only
 * repeats the same OS-level failure, at the same latency cost, producing the
 * same error every caller then had to independently catch and (in some
 * paths) log. Once set, `openShotDatabase()` fails FAST with the cached
 * error instead of re-attempting `indexedDB.open()`, so every consumer
 * (the offline-sync hook, the sync engine, `OfflineProvider`) degrades to
 * network-only for the rest of the tab's session — no retries, no repeated
 * "Internal error opening backing store" round-trips to the OS.
 */
let idbUnavailableThisSession = false;
let idbUnavailableError: Error | null = null;

/**
 * True once the device-level open failure has already been reported for this
 * session. Callers that keep their OWN unconditional `console.error` around a
 * `shot-storage.ts` read (e.g. `SyncEngine.loadSyncMetadata`/
 * `refreshPendingCount`, which run repeatedly — once per construction and
 * again on every auto-sync tick) should gate that log on this flag rather
 * than reporting the same known, already-logged condition again each time.
 */
export function isIdbUnavailableThisSession(): boolean {
  return idbUnavailableThisSession;
}

/**
 * Report the device-level open failure exactly once per session (module-level
 * flag survives remounts of whatever hook/component triggered it — the
 * production incident this fixes was 5 events from ONE user's ONE session,
 * each from a fresh mount retrying and re-logging the same unrecoverable
 * failure). `logError`'s own client-side throttle would eventually cap
 * repeats too, but only after up to 8 duplicate Sentry issues; this stops it
 * at exactly one, at 'low' severity (Sentry 'info' — expected on some
 * devices, not an application defect).
 */
function reportIdbUnavailableOnce(error: Error): void {
  if (idbUnavailableThisSession) return;
  idbUnavailableThisSession = true;
  idbUnavailableError = error;
  try {
    logError(error, { component: 'shot-storage', action: 'openShotDatabase' }, 'low');
  } catch {
    // Logging must never be the reason offline storage fails to degrade.
  }
}

function isClosingConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'InvalidStateError'
    || /(?:connection|database).*(?:closed|closing)|(?:closed|closing).*(?:connection|database)/i.test(error.message);
}

/**
 * Safari/WebKit can abort a just-created read transaction while a page is
 * resuming or another tab upgrades the database. Reads are safe to replay on
 * a fresh connection; writes deliberately are not, because replaying a write
 * after an ambiguous abort could duplicate player progress.
 */
function isRetryableReadTransactionError(error: unknown): boolean {
  const candidate = error as { name?: unknown; message?: unknown } | null;
  const name = typeof candidate?.name === 'string' ? candidate.name : '';
  const message = typeof candidate?.message === 'string' ? candidate.message : '';

  return name === 'AbortError'
    || name === 'InvalidStateError'
    || name === 'TransactionInactiveError'
    || (name === 'UnknownError' && /(?:without an in-progress transaction|transaction.*(?:aborted|inactive|finished))/i.test(message))
    || /(?:without an in-progress transaction|transaction.*(?:aborted|inactive|finished))/i.test(message);
}

function asIndexedDbError(error: unknown): Error {
  if (error instanceof Error) return error;
  const message = (error as { message?: unknown } | null)?.message;
  return new Error(typeof message === 'string' ? message : 'IndexedDB request failed without an error detail');
}

function resetShotDatabase(expected?: IDBDatabase): void {
  if (expected && dbInstance !== expected) return;
  dbInstance = null;
  dbInitPromise = null;
}

/**
 * Open or create the IndexedDB database with all stores
 */
async function openShotDatabase(): Promise<IDBDatabase> {
  if (idbUnavailableThisSession) {
    throw idbUnavailableError ?? new Error('IndexedDB unavailable this session');
  }

  // Return existing instance if available and connection is still open
  if (dbInstance) {
    try {
      // `objectStoreNames` remains readable on a closing connection in real
      // browsers, so it is not a liveness check. Transaction creation is the
      // first operation IndexedDB rejects with InvalidStateError.
      dbInstance.transaction(SYNC_META_STORE, 'readonly');
      return dbInstance;
    } catch (error) {
      if (!isClosingConnectionError(error)) throw error;
      // Connection is stale/closed, reset and reopen
      resetShotDatabase(dbInstance);
    }
  }

  // Return pending promise if initialization is in progress
  if (dbInitPromise) {
    return dbInitPromise;
  }

  dbInitPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      dbInitPromise = null;
      const error = new Error(`Failed to open IndexedDB: ${request.error?.message}`);
      reportIdbUnavailableOnce(error);
      reject(error);
    };

    request.onsuccess = () => {
      const opened = request.result;
      dbInstance = opened;

      // IDBDatabase.onerror receives an Event whose target is the failed
      // IDBRequest. A read transaction can be invalidated by WebKit while an
      // app is resuming; the caller retries that read below. Do not turn that
      // recoverable browser condition into a console.error/Sentry issue.
      opened.onerror = (event) => {
        const requestError = (event.target as IDBRequest | null)?.error;
        const error = asIndexedDbError(requestError);
        if (isRetryableReadTransactionError(error)) {
          resetShotDatabase(opened);
          return;
        }
        reportIdbUnavailableOnce(error);
      };

      // Handle version change (another tab upgraded the DB)
      opened.onversionchange = () => {
        opened.close();
        resetShotDatabase(opened);
      };

      resolve(opened);
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      const oldVersion = event.oldVersion;

      // Create or upgrade stores
      if (oldVersion < 1) {
        // Shots store
        if (!db.objectStoreNames.contains(SHOTS_STORE)) {
          const shotsStore = db.createObjectStore(SHOTS_STORE, { keyPath: '_offline_id' });
          shotsStore.createIndex('round_offline_id', 'round_offline_id', { unique: false });
          shotsStore.createIndex('hole_offline_id', 'hole_offline_id', { unique: false });
          shotsStore.createIndex('_sync_status', '_sync_status', { unique: false });
          shotsStore.createIndex('_created_offline', '_created_offline', { unique: false });
          shotsStore.createIndex('shot_number', 'shot_number', { unique: false });
        }

        // Holes store
        if (!db.objectStoreNames.contains(HOLES_STORE)) {
          const holesStore = db.createObjectStore(HOLES_STORE, { keyPath: '_offline_id' });
          holesStore.createIndex('round_offline_id', 'round_offline_id', { unique: false });
          holesStore.createIndex('hole_number', 'hole_number', { unique: false });
          holesStore.createIndex('_sync_status', '_sync_status', { unique: false });
          holesStore.createIndex('_created_offline', '_created_offline', { unique: false });
        }

        // Rounds store
        if (!db.objectStoreNames.contains(ROUNDS_STORE)) {
          const roundsStore = db.createObjectStore(ROUNDS_STORE, { keyPath: '_offline_id' });
          roundsStore.createIndex('player_id', 'player_id', { unique: false });
          roundsStore.createIndex('_sync_status', '_sync_status', { unique: false });
          roundsStore.createIndex('_created_offline', '_created_offline', { unique: false });
          roundsStore.createIndex('round_date', 'round_date', { unique: false });
        }

        // Sync metadata store
        if (!db.objectStoreNames.contains(SYNC_META_STORE)) {
          db.createObjectStore(SYNC_META_STORE, { keyPath: 'key' });
        }
      }

      // Version 2 upgrades
      if (oldVersion < 2) {
        // Add any new indexes or stores for v2
        // For now, v2 is structurally the same as v1
      }

      // Version 3: a local-only, complete snapshot for active rounds. This is
      // never read by the sync queue; it survives an interrupted foreground
      // save and gives recovery a second durable browser store alongside the
      // synchronous localStorage snapshot.
      if (oldVersion < 3 && !db.objectStoreNames.contains(RECOVERY_SNAPSHOTS_STORE)) {
        const recoveryStore = db.createObjectStore(RECOVERY_SNAPSHOTS_STORE, { keyPath: 'key' });
        recoveryStore.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
  });

  return dbInitPromise;
}

/**
 * Run `runOnTransaction` against a freshly-created transaction, reopening once
 * when another tab closed/upgraded the cached connection between
 * `openShotDatabase()` and `db.transaction()`.
 *
 * THE BUG THIS REPLACES (production, Capacitor-iOS): the previous shape —
 * `const transaction = await openShotTransaction(...)`, THEN place a request
 * on it inside a separately-constructed `new Promise(...)` — returned an
 * already-created `IDBTransaction` across an `await`, and every caller placed
 * its first request on it a FULL PROMISE-RESOLUTION LATER. An IndexedDB
 * transaction auto-commits once its request queue goes empty; Safari/WebKit
 * is measurably stricter than Chromium about how many microtask ticks it
 * tolerates between "transaction created" and "first request queued" before
 * treating it as finished. Two ticks — one for `openShotDatabase()`'s own
 * promise, one for the wrapper's — was consistently enough on-device to
 * auto-commit before the first `.get()`/`.getAll()` ran, throwing "Attempt to
 * get a record from database without an in-progress transaction" (and the
 * verbatim "Failed to get sync metadata" from `getSyncMetadata` below).
 * Never reproduced in Chrome devtools, which is exactly what an
 * engine-specific commit-timing gap looks like.
 *
 * THE FIX: resolve the database handle first — that await is safe, no
 * transaction exists yet to go stale — then create the transaction AND place
 * every request on it SYNCHRONOUSLY inside `runOnTransaction`, in the same
 * microtask as `db.transaction(...)`. Transaction setup is retried, and an
 * explicit inactive/aborted read request gets one fresh-connection retry.
 * Writes are never replayed after `runOnTransaction` starts, so they remain
 * unambiguous and cannot duplicate player progress.
 */
async function withShotTransaction<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  runOnTransaction: (transaction: IDBTransaction) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const db = await openShotDatabase();
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(stores, mode);
    } catch (error) {
      if (attempt > 0 || !isClosingConnectionError(error)) throw error;
      resetShotDatabase(db);
      continue;
    }
    try {
      return await runOnTransaction(transaction);
    } catch (error) {
      if (mode === 'readonly' && attempt === 0 && isRetryableReadTransactionError(error)) {
        resetShotDatabase(db);
        continue;
      }

      // An exhausted readonly retry means browser recovery is unavailable for
      // this tab. Preserve all existing local rows, switch callers to the
      // server-backed flow, and report the condition once at low severity.
      if (mode === 'readonly' && isRetryableReadTransactionError(error)) {
        reportIdbUnavailableOnce(asIndexedDbError(error));
      }
      throw error;
    }
  }
  throw new Error('Failed to open IndexedDB transaction');
}

// ============================================================================
// SHOT OPERATIONS
// ============================================================================

/**
 * Update an existing offline shot
 */
export async function updateOfflineShot(
  offlineId: string,
  updates: Partial<OfflineShot>
): Promise<OfflineShot> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(SHOTS_STORE, 'readwrite');
    const store = transaction.objectStore(SHOTS_STORE);

    const getRequest = store.get(offlineId);

    getRequest.onsuccess = () => {
      const existing = getRequest.result as OfflineShot | undefined;
      if (!existing) {
        reject(new Error('Shot not found'));
        return;
      }

      const updated: OfflineShot = { ...existing, ...updates };
      const putRequest = store.put(updated);

      putRequest.onsuccess = () => resolve(updated);
      putRequest.onerror = () => reject(new Error('Failed to update shot'));
    };

    getRequest.onerror = () => reject(new Error('Failed to get shot'));
  });
}

/**
 * Get all pending shots
 */
export async function getPendingShots(): Promise<OfflineShot[]> {
  return withShotTransaction(SHOTS_STORE, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const store = transaction.objectStore(SHOTS_STORE);
    const index = store.index('_sync_status');
    const request = index.getAll('pending');

    request.onsuccess = () => {
      const shots = request.result as OfflineShot[];
      shots.sort((a, b) =>
        new Date(a._created_offline).getTime() - new Date(b._created_offline).getTime()
      );
      resolve(shots);
    };

    request.onerror = () => reject(new Error(`Failed to get pending shots: ${request.error?.message || 'unknown error'}`));
  }));
}

/**
 * Mark a shot as synced
 */
export async function markShotSynced(offlineId: string, serverId?: string): Promise<void> {
  await updateOfflineShot(offlineId, {
    _sync_status: 'synced',
    _server_id: serverId,
  });
}

/**
 * Mark a shot as failed
 */
export async function markShotFailed(offlineId: string, errorMessage: string): Promise<void> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(SHOTS_STORE, 'readwrite');
    const store = transaction.objectStore(SHOTS_STORE);
    const getRequest = store.get(offlineId);

    getRequest.onsuccess = () => {
      const shot = getRequest.result as OfflineShot | undefined;
      if (!shot) {
        reject(new Error('Shot not found'));
        return;
      }

      shot._sync_status = 'failed';
      shot._error_message = errorMessage;
      shot._retry_count = (shot._retry_count || 0) + 1;
      shot._last_retry = new Date().toISOString();

      store.put(shot);
    };

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to mark shot as failed'));
  });
}

// ============================================================================
// HOLE OPERATIONS
// ============================================================================

/**
 * Update an existing offline hole
 */
export async function updateOfflineHole(
  offlineId: string,
  updates: Partial<OfflineHole>
): Promise<OfflineHole> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(HOLES_STORE, 'readwrite');
    const store = transaction.objectStore(HOLES_STORE);
    const getRequest = store.get(offlineId);

    getRequest.onsuccess = () => {
      const existing = getRequest.result as OfflineHole | undefined;
      if (!existing) {
        reject(new Error('Hole not found'));
        return;
      }

      const updated: OfflineHole = { ...existing, ...updates };
      const putRequest = store.put(updated);

      putRequest.onsuccess = () => resolve(updated);
      putRequest.onerror = () => reject(new Error('Failed to update hole'));
    };

    getRequest.onerror = () => reject(new Error('Failed to get hole'));
  });
}

/**
 * Get all pending holes
 */
export async function getPendingHoles(): Promise<OfflineHole[]> {
  return withShotTransaction(HOLES_STORE, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const store = transaction.objectStore(HOLES_STORE);
    const index = store.index('_sync_status');
    const request = index.getAll('pending');

    request.onsuccess = () => {
      const holes = request.result as OfflineHole[];
      holes.sort((a, b) =>
        new Date(a._created_offline).getTime() - new Date(b._created_offline).getTime()
      );
      resolve(holes);
    };

    request.onerror = () => reject(new Error(`Failed to get pending holes: ${request.error?.message || 'unknown error'}`));
  }));
}

/**
 * Mark a hole as synced
 */
export async function markHoleSynced(offlineId: string, serverId?: string): Promise<void> {
  await updateOfflineHole(offlineId, {
    _sync_status: 'synced',
    _server_id: serverId,
  });
}

/**
 * Mark a hole as failed
 */
export async function markHoleFailed(offlineId: string, errorMessage: string): Promise<void> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(HOLES_STORE, 'readwrite');
    const store = transaction.objectStore(HOLES_STORE);
    const getRequest = store.get(offlineId);

    getRequest.onsuccess = () => {
      const hole = getRequest.result as OfflineHole | undefined;
      if (!hole) {
        reject(new Error('Hole not found'));
        return;
      }

      hole._sync_status = 'failed';
      hole._error_message = errorMessage;
      hole._retry_count = (hole._retry_count || 0) + 1;
      hole._last_retry = new Date().toISOString();

      store.put(hole);
    };

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to mark hole as failed'));
  });
}

// ============================================================================
// ROUND OPERATIONS
// ============================================================================

/**
 * Update an existing offline round
 */
export async function updateOfflineRound(
  offlineId: string,
  updates: Partial<OfflineRound>
): Promise<OfflineRound> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(ROUNDS_STORE, 'readwrite');
    const store = transaction.objectStore(ROUNDS_STORE);
    const getRequest = store.get(offlineId);

    getRequest.onsuccess = () => {
      const existing = getRequest.result as OfflineRound | undefined;
      if (!existing) {
        reject(new Error('Round not found'));
        return;
      }

      const updated: OfflineRound = { ...existing, ...updates };
      const putRequest = store.put(updated);

      putRequest.onsuccess = () => resolve(updated);
      putRequest.onerror = () => reject(new Error('Failed to update round'));
    };

    getRequest.onerror = () => reject(new Error('Failed to get round'));
  });
}

/**
 * Get all pending rounds
 */
export async function getPendingRounds(): Promise<OfflineRound[]> {
  return withShotTransaction(ROUNDS_STORE, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const store = transaction.objectStore(ROUNDS_STORE);
    const index = store.index('_sync_status');
    const request = index.getAll('pending');

    request.onsuccess = () => {
      const rounds = request.result as OfflineRound[];
      rounds.sort((a, b) =>
        new Date(a._created_offline).getTime() - new Date(b._created_offline).getTime()
      );
      resolve(rounds);
    };

    request.onerror = () => reject(new Error(`Failed to get pending rounds: ${request.error?.message || 'unknown error'}`));
  }));
}

/**
 * Rows in `store` whose `_sync_status` equals `status`, oldest-first.
 *
 * The `getPending*` readers above are the 'pending' case, written out
 * longhand. This backs the `getFailed*` readers below.
 *
 * WHY getFailed* EXISTS: `SyncEngine.retryFailed()` — the only path that can
 * resurrect an item whose sync failed — used to call `getPending*()` and then
 * filter for `_sync_status === 'failed'`. Every row those readers return is
 * 'pending' by construction (they query `index.getAll('pending')`), so that
 * predicate could never match and NOTHING was ever requeued. Because
 * `markRoundFailed` flips status to 'failed', and the pending queries exclude
 * 'failed', one failed sync stranded a round in IndexedDB permanently and the
 * player's "Retry sync" button did nothing. See retry-failed.test.ts.
 */
async function getByStatus<T extends OfflineMetadata>(
  store: string,
  status: SyncStatus
): Promise<T[]> {
  return withShotTransaction(store, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const objectStore = transaction.objectStore(store);
    const index = objectStore.index('_sync_status');
    const request = index.getAll(status);

    request.onsuccess = () => {
      const rows = request.result as T[];
      rows.sort((a, b) =>
        new Date(a._created_offline).getTime() - new Date(b._created_offline).getTime()
      );
      resolve(rows);
    };

    request.onerror = () => reject(new Error(`Failed to get ${status} rows from ${store}: ${request.error?.message || 'unknown error'}`));
  }));
}

/** Rounds whose last sync attempt failed — the retry candidates. */
export async function getFailedRounds(): Promise<OfflineRound[]> {
  return getByStatus<OfflineRound>(ROUNDS_STORE, 'failed');
}

/** Holes whose last sync attempt failed — the retry candidates. */
export async function getFailedHoles(): Promise<OfflineHole[]> {
  return getByStatus<OfflineHole>(HOLES_STORE, 'failed');
}

/** Shots whose last sync attempt failed — the retry candidates. */
export async function getFailedShots(): Promise<OfflineShot[]> {
  return getByStatus<OfflineShot>(SHOTS_STORE, 'failed');
}

/**
 * Mark a round as synced
 */
export async function markRoundSynced(offlineId: string, serverId?: string): Promise<void> {
  await updateOfflineRound(offlineId, {
    _sync_status: 'synced',
    _server_id: serverId,
  });
}

/**
 * Mark a round as failed
 */
export async function markRoundFailed(offlineId: string, errorMessage: string, refused = true): Promise<void> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(ROUNDS_STORE, 'readwrite');
    const store = transaction.objectStore(ROUNDS_STORE);
    const getRequest = store.get(offlineId);

    getRequest.onsuccess = () => {
      const round = getRequest.result as OfflineRound | undefined;
      if (!round) {
        reject(new Error('Round not found'));
        return;
      }

      round._sync_status = 'failed';
      round._error_message = errorMessage;
      // Only a refusal uses up the tries: no signal says nothing about the round (rounds-06).
      round._retry_count = (round._retry_count || 0) + (refused ? 1 : 0);
      round._last_retry = new Date().toISOString();

      store.put(round);
    };

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to mark round as failed'));
  });
}

// ============================================================================
// LOCAL-ONLY ROUND RECOVERY SNAPSHOTS
// ============================================================================

function recoverySnapshotKey(
  roundId: string | null | undefined,
  playerId?: string,
): string {
  // New-round drafts have no server UUID, so their durable cache identity
  // must include the player. Keep the legacy key form only for explicit
  // cleanup of pre-owner snapshots; new writes always include playerId.
  if (!playerId) return `round:${roundId ?? 'new'}`;
  return `round:${roundId ?? 'new'}:${playerId}`;
}

/**
 * Mirror the latest full progress snapshot to the v2 browser database.
 *
 * The record intentionally has no sync status. It is a recovery journal, not
 * a draft for the sync engine to replay; foreground and completed-hole saves
 * remain the only server-write paths.
 */
export async function saveRoundRecoverySnapshot(data: EmergencySaveData): Promise<void> {
  const snapshot: RoundRecoverySnapshot = {
    key: recoverySnapshotKey(data.roundId, data.playerId),
    roundId: data.roundId,
    timestamp: data.timestamp,
    data,
  };

  await withShotTransaction(RECOVERY_SNAPSHOTS_STORE, 'readwrite', (transaction) => new Promise<void>((resolve, reject) => {
    const request = transaction.objectStore(RECOVERY_SNAPSHOTS_STORE).put(snapshot);
    request.onerror = () => reject(new Error('Failed to save round recovery snapshot'));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to save round recovery snapshot'));
    transaction.onabort = () => reject(new Error('Round recovery snapshot transaction aborted'));
  }));
}

/** Return the newest local snapshot for one in-progress round, if any. */
export async function getRoundRecoverySnapshot(
  roundId: string | null | undefined,
  playerId: string,
  options?: { allowLegacyServerSnapshot?: boolean },
): Promise<RoundRecoverySnapshot | null> {
  return withShotTransaction(RECOVERY_SNAPSHOTS_STORE, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const store = transaction.objectStore(RECOVERY_SNAPSHOTS_STORE);
    const request = store.get(recoverySnapshotKey(roundId, playerId));
    request.onsuccess = () => {
      const ownedSnapshot = request.result as RoundRecoverySnapshot | undefined;
      if (ownedSnapshot || !options?.allowLegacyServerSnapshot || !roundId) {
        resolve(ownedSnapshot ?? null);
        return;
      }

      // Pre-owner snapshots were keyed only by their globally unique server
      // round ID. The caller must have already verified ownership server-side
      // before opting into this compatibility path.
      const legacyRequest = store.get(recoverySnapshotKey(roundId));
      legacyRequest.onsuccess = () => {
        const legacySnapshot = legacyRequest.result as RoundRecoverySnapshot | undefined;
        if (
          !legacySnapshot
          || legacySnapshot.roundId !== roundId
          || legacySnapshot.data.playerId
        ) {
          resolve(null);
          return;
        }
        resolve({
          ...legacySnapshot,
          key: recoverySnapshotKey(roundId, playerId),
          data: { ...legacySnapshot.data, playerId },
        });
      };
      legacyRequest.onerror = () => reject(new Error('Failed to get legacy round recovery snapshot'));
    };
    request.onerror = () => reject(new Error('Failed to get round recovery snapshot'));
  }));
}

/** Return every local recovery snapshot, newest first. */
export async function getRoundRecoverySnapshots(): Promise<RoundRecoverySnapshot[]> {
  return withShotTransaction(RECOVERY_SNAPSHOTS_STORE, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const request = transaction.objectStore(RECOVERY_SNAPSHOTS_STORE).getAll();
    request.onsuccess = () => {
      const snapshots = request.result as RoundRecoverySnapshot[];
      snapshots.sort((left, right) => right.timestamp - left.timestamp);
      resolve(snapshots);
    };
    request.onerror = () => reject(new Error('Failed to get round recovery snapshots'));
  }));
}

/** Delete a local recovery snapshot after a confirmed submit/delete. */
export async function deleteRoundRecoverySnapshot(
  roundId: string | null | undefined,
  playerId?: string,
): Promise<void> {
  await withShotTransaction(RECOVERY_SNAPSHOTS_STORE, 'readwrite', (transaction) => new Promise<void>((resolve, reject) => {
    const store = transaction.objectStore(RECOVERY_SNAPSHOTS_STORE);
    const request = store.delete(recoverySnapshotKey(roundId, playerId));
    // A confirmed save/delete against an authenticated server round can also
    // remove the legacy unowned key for that same globally unique round.
    if (roundId && playerId) store.delete(recoverySnapshotKey(roundId));
    request.onerror = () => reject(new Error('Failed to delete round recovery snapshot'));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to delete round recovery snapshot'));
    transaction.onabort = () => reject(new Error('Round recovery snapshot delete aborted'));
  }));
}

/**
 * Clear a snapshot only when the server has acknowledged that exact version
 * or something newer. A concurrent newer local write must win this race.
 */
export async function clearRoundRecoverySnapshotThrough(
  roundId: string | null | undefined,
  playerId: string,
  acknowledgedTimestamp: number,
): Promise<void> {
  await withShotTransaction(RECOVERY_SNAPSHOTS_STORE, 'readwrite', (transaction) => new Promise<void>((resolve, reject) => {
    const store = transaction.objectStore(RECOVERY_SNAPSHOTS_STORE);
    const clearIfAcknowledged = (key: string) => {
      const getRequest = store.get(key);
      getRequest.onsuccess = () => {
        const current = getRequest.result as RoundRecoverySnapshot | undefined;
        if (!current || current.timestamp > acknowledgedTimestamp) return;
        const deleteRequest = store.delete(key);
        deleteRequest.onerror = () => reject(new Error('Failed to clear acknowledged recovery snapshot'));
      };
      getRequest.onerror = () => reject(new Error('Failed to read round recovery snapshot'));
    };

    clearIfAcknowledged(recoverySnapshotKey(roundId, playerId));
    // The legacy key is only possible for a persisted server round. An
    // acknowledgement for that round is an authoritative, scoped cleanup.
    if (roundId) clearIfAcknowledged(recoverySnapshotKey(roundId));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to clear acknowledged recovery snapshot'));
    transaction.onabort = () => reject(new Error('Round recovery snapshot clear aborted'));
  }));
}

// ============================================================================
// SYNC METADATA OPERATIONS
// ============================================================================

interface SyncMetadata {
  key: string;
  value: unknown;
}

/**
 * Set a sync metadata value
 */
export async function setSyncMetadata(key: string, value: unknown): Promise<void> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(SYNC_META_STORE, 'readwrite');
    const store = transaction.objectStore(SYNC_META_STORE);
    store.put({ key, value });

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to set sync metadata'));
  });
}

/**
 * Get a sync metadata value
 */
export async function getSyncMetadata<T>(key: string): Promise<T | null> {
  return withShotTransaction(SYNC_META_STORE, 'readonly', (transaction) => new Promise((resolve, reject) => {
    const store = transaction.objectStore(SYNC_META_STORE);
    const request = store.get(key);

    request.onsuccess = () => {
      const result = request.result as SyncMetadata | undefined;
      resolve(result ? (result.value as T) : null);
    };

    request.onerror = () => reject(new Error('Failed to get sync metadata'));
  }));
}

// ============================================================================
// AGGREGATE OPERATIONS
// ============================================================================

/**
 * Get offline stats for the current state
 */
export async function getOfflineStats(): Promise<OfflineStats> {
  // Fetch pending items with graceful fallbacks - one failure shouldn't crash stats
  const [pendingRounds, pendingHoles, pendingShots] = await Promise.all([
    getPendingRounds().catch(() => [] as OfflineRound[]),
    getPendingHoles().catch(() => [] as OfflineHole[]),
    getPendingShots().catch(() => [] as OfflineShot[]),
  ]);

  // Also count rounds stranded in the legacy v1 database by saveOfflineRound
  // (failed-submit recovery writes there). Without this, a round that fails to
  // submit on a flaky connection shows zero pending in the badge. Graceful
  // fallback: a v1 failure must never crash v2 stats.
  const legacyPendingRounds = await import('./indexed-db')
    .then((m) => m.getPendingRoundCount())
    .catch(() => 0);

  // Count failed items
  const getFailedCount = async (store: string): Promise<number> =>
    withShotTransaction(store, 'readonly', (transaction) => new Promise((resolve) => {
      const objectStore = transaction.objectStore(store);
      const index = objectStore.index('_sync_status');
      const request = index.count('failed');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(0);
    }));

  const [failedRounds, failedHoles, failedShots] = await Promise.all([
    getFailedCount(ROUNDS_STORE),
    getFailedCount(HOLES_STORE),
    getFailedCount(SHOTS_STORE),
  ]);

  const lastSyncAttempt = await getSyncMetadata<string>('lastSyncAttempt');
  const lastSuccessfulSync = await getSyncMetadata<string>('lastSuccessfulSync');

  // Get storage estimate
  let storageUsed = 0;
  let storageQuota = 0;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      storageUsed = estimate.usage || 0;
      storageQuota = estimate.quota || 0;
    } catch {
      // Ignore storage estimate errors
    }
  }

  return {
    pendingRounds: pendingRounds.length + legacyPendingRounds,
    pendingHoles: pendingHoles.length,
    pendingShots: pendingShots.length,
    failedItems: failedRounds + failedHoles + failedShots,
    lastSyncAttempt,
    lastSuccessfulSync,
    storageUsed,
    storageQuota,
  };
}

/**
 * Clear all synced data older than expiry threshold
 */
export async function clearSyncedData(): Promise<{ cleared: number }> {
  const db = await openShotDatabase();
  const expiryDate = new Date();
  expiryDate.setDate(expiryDate.getDate() - DATA_EXPIRY_DAYS);
  const expiryTimestamp = expiryDate.toISOString();

  const clearStore = (storeName: string): Promise<number> => {
    return new Promise((resolve) => {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const index = store.index('_sync_status');
      const request = index.openCursor('synced');
      let count = 0;

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          const item = cursor.value;
          if (item._created_offline < expiryTimestamp) {
            cursor.delete();
            count++;
          }
          cursor.continue();
        }
      };

      transaction.oncomplete = () => resolve(count);
      transaction.onerror = () => resolve(0);
    });
  };

  const [clearedRounds, clearedHoles, clearedShots] = await Promise.all([
    clearStore(ROUNDS_STORE),
    clearStore(HOLES_STORE),
    clearStore(SHOTS_STORE),
  ]);

  const clearedCount = clearedRounds + clearedHoles + clearedShots;

  return { cleared: clearedCount };
}

/**
 * Clear all offline data
 */
export async function clearAllOfflineData(): Promise<void> {
  const db = await openShotDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      [ROUNDS_STORE, HOLES_STORE, SHOTS_STORE, SYNC_META_STORE, RECOVERY_SNAPSHOTS_STORE],
      'readwrite'
    );

    transaction.objectStore(ROUNDS_STORE).clear();
    transaction.objectStore(HOLES_STORE).clear();
    transaction.objectStore(SHOTS_STORE).clear();
    transaction.objectStore(SYNC_META_STORE).clear();
    transaction.objectStore(RECOVERY_SNAPSHOTS_STORE).clear();

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error('Failed to clear offline data'));
  });
}

/**
 * Check if IndexedDB is available
 */
export async function isOfflineStorageAvailable(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') {
    return false;
  }

  try {
    await openShotDatabase();
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// RETRY HELPERS
// ============================================================================

/**
 * Calculate exponential backoff delay
 */
function calculateRetryDelay(retryCount: number): number {
  const delay = INITIAL_RETRY_DELAY_MS * Math.pow(2, retryCount);
  return Math.min(delay, MAX_RETRY_DELAY_MS);
}

/**
 * Check if an item should be retried
 */
export function shouldRetry(retryCount: number, lastRetry?: string): boolean {
  if (retryCount >= MAX_RETRY_COUNT) {
    return false;
  }

  if (!lastRetry) {
    return true;
  }

  const delay = calculateRetryDelay(retryCount);
  const nextRetryTime = new Date(lastRetry).getTime() + delay;

  return Date.now() >= nextRetryTime;
}

// ============================================================================
// EXPORTS
// ============================================================================
