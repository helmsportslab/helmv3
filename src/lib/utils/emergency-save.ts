/**
 * Emergency localStorage save for golf round data.
 *
 * This module provides SYNCHRONOUS localStorage writes that are guaranteed
 * to complete before the browser freezes the page (e.g. on app switch / phone lock).
 *
 * Used as a safety net in visibilitychange/pagehide handlers, where async
 * server actions (savePartialRound) may be killed by the browser.
 */

import type { TerminalRoundSubmissionData } from '@/app/golf/actions/round-drafts';
import type { HoleStats, ShotRecord, RoundHole } from '@/lib/types/golf';
import {
  clearRoundRecoverySnapshotThrough,
  deleteRoundRecoverySnapshot,
  saveRoundRecoverySnapshot,
} from '@/lib/offline/shot-storage';

const EMERGENCY_SAVE_PREFIX = 'golf_emergency_save';
const NON_RECOVERABLE_SUBMIT_ERROR_PATTERNS = [
  'already been completed',
  'already been submitted',
  'may have already been completed',
  'cannot submit round: hole',
  'total score appears invalid',
  'zero putts on every hole is not valid',
  'invalid round data',
  'qualifier not found',
  'you are not entered in this qualifier',
  'already submitted round',
  'exceeds the qualifier',
];
const RECOVERABLE_SUBMIT_ERROR_PATTERNS = [
  'data was preserved',
  'failed to submit round',
  'failed to save round',
  'timed out',
  'server error',
  'server action',
  'failed to fetch',
  // What an iPhone says instead of "Failed to fetch".
  'load failed',
  'internet connection',
  'network',
  'concurrent save',
  // The server proved the target row is gone. The round is re-created from
  // the local snapshot (src/lib/golf/round-missing-recovery.ts), so this is
  // the opposite of terminal — and until 2026-09-01 it matched neither list,
  // which is how the literal key reached the submit overlay.
  'round_missing',
  'could not be re-created',
];

export interface EmergencySaveData {
  /**
   * The authenticated golf-player record that created this local backup.
   * Recovery storage is shared by every account that signs in on the same
   * browser profile, so this is required to prevent one player's shots from
   * appearing in another player's recovery flow.
   */
  playerId: string;
  roundId: string | null;
  timestamp: number;
  setupData: {
    courseName: string;
    /** The catalog course and tee, when the round has them; a restore re-creates the round with both (audit 2026-10-31). */
    courseId?: string;
    teeId?: string;
    courseCity: string;
    courseState: string;
    courseRating: string;
    courseSlope: string;
    teesPlayed: string;
    roundType: 'practice' | 'tournament' | 'qualifier';
    roundDate: string;
    qualifierId?: string;
    qualifierRoundNumber?: number;
    /** Shotgun start: the hole position the round started on (play-order.ts). Omitted, hole 1. */
    startHole?: number;
  };
  holes: RoundHole[];
  completedHoleStats: HoleStats[];
  inProgressShotsByHole: Record<number, ShotRecord[]>;
  currentHoleIndex: number;
  holesPerRound?: 9 | 18;
  /** Hole numbers the player took the score off again: a restore must not bring the saved round's score back. */
  reopenedHoles?: number[];
  /** Present only when a completed round could not be submitted. */
  submissionIntent?: 'submit';
  /**
   * The exact terminal submission payload. This lets a recovered completed
   * round retain its course and qualifier identity instead of guessing it
   * from a partial local draft.
   */
  terminalSubmission?: TerminalRoundSubmissionData;
}

/**
 * The portion of a round that determines whether a local emergency copy has
 * anything the server does not already have. Deliberately excludes navigation
 * state and timestamps: neither is player-entered progress.
 */
export interface EmergencySaveProgress {
  holes: RoundHole[];
  completedHoleStats: HoleStats[];
  inProgressShotsByHole: Record<number, ShotRecord[]>;
}

type RecoverySnapshotOperation =
  | { type: 'save'; data: EmergencySaveData }
  | { type: 'clear'; roundId: string | null | undefined; playerId: string }
  | {
    type: 'clear-through';
    roundId: string | null | undefined;
    playerId: string;
    acknowledgedTimestamp: number;
  };

const queuedRecoverySnapshotOperations: RecoverySnapshotOperation[] = [];
let recoverySnapshotDrain: Promise<void> | null = null;

function recoverySnapshotKey(roundId: string | null | undefined, playerId: string): string {
  return `${roundId ?? 'new'}:${playerId}`;
}

function emergencySaveStorageKey(roundId: string | null | undefined, playerId: string): string {
  // Server round IDs are globally unique. A pre-persistence new-round draft
  // has no such identity, so its key must include the account owner.
  return roundId
    ? `${EMERGENCY_SAVE_PREFIX}_${roundId}`
    : `${EMERGENCY_SAVE_PREFIX}_new_${playerId}`;
}

function startRecoverySnapshotDrain(): Promise<void> {
  if (recoverySnapshotDrain) return recoverySnapshotDrain;

  recoverySnapshotDrain = (async () => {
    while (queuedRecoverySnapshotOperations.length > 0) {
      const operation = queuedRecoverySnapshotOperations.shift();
      if (!operation) continue;

      try {
        if (operation.type === 'save') {
          await saveRoundRecoverySnapshot(operation.data);
        } else if (operation.type === 'clear') {
          await deleteRoundRecoverySnapshot(operation.roundId, operation.playerId);
        } else {
          await clearRoundRecoverySnapshotThrough(
            operation.roundId,
            operation.playerId,
            operation.acknowledgedTimestamp,
          );
        }
      } catch {
        // localStorage is the synchronous primary fallback. IndexedDB failures
        // are intentionally non-fatal and are already rate-limited by the
        // storage layer when a browser backing store is unavailable.
      }
    }
  })().finally(() => {
    recoverySnapshotDrain = null;
    if (queuedRecoverySnapshotOperations.length > 0) {
      void startRecoverySnapshotDrain();
    }
  });

  return recoverySnapshotDrain;
}

/**
 * IndexedDB cannot be awaited from pagehide, but it can still mirror the
 * latest synchronous localStorage snapshot while the page is alive. Coalesce
 * repeated shot edits so a slow browser writes the newest state, not a noisy
 * queue of stale copies.
 */
function queueRecoverySnapshot(data: EmergencySaveData): void {
  const key = recoverySnapshotKey(data.roundId, data.playerId);
  const previous = queuedRecoverySnapshotOperations.at(-1);
  // Consecutive edits of the same round are safely coalesced, but a clear is
  // an ordering barrier: a later write must happen after that clear so a new
  // shot can never be erased by an older submit/delete cleanup.
  if (
    previous?.type === 'save'
    && recoverySnapshotKey(previous.data.roundId, previous.data.playerId) === key
  ) {
    previous.data = data;
  } else {
    queuedRecoverySnapshotOperations.push({ type: 'save', data });
  }
  void startRecoverySnapshotDrain();
}

function clearQueuedRecoverySnapshot(
  roundId: string | null | undefined,
  playerId: string,
): Promise<void> {
  queuedRecoverySnapshotOperations.push({ type: 'clear', roundId, playerId });
  return startRecoverySnapshotDrain().catch(() => {
    // The localStorage clear below is still authoritative when IndexedDB is
    // unavailable. Never surface a cache-cleanup failure to a golfer.
  });
}

function clearQueuedRecoverySnapshotThrough(
  roundId: string | null | undefined,
  playerId: string,
  acknowledgedTimestamp: number,
): void {
  queuedRecoverySnapshotOperations.push({
    type: 'clear-through',
    roundId,
    playerId,
    acknowledgedTimestamp,
  });
  void startRecoverySnapshotDrain();
}

/**
 * Compare persisted progress independent of server-generated shot IDs and
 * object key order. This is intentionally strict about every other field:
 * when there is any doubt that local data differs, recovery remains available.
 */
export function isEmergencySaveEquivalentToProgress(
  emergencySaveData: EmergencySaveData,
  serverProgress: EmergencySaveProgress,
): boolean {
  return canonicalizeProgress({
    holes: emergencySaveData.holes,
    completedHoleStats: emergencySaveData.completedHoleStats,
    inProgressShotsByHole: emergencySaveData.inProgressShotsByHole,
  }) === canonicalizeProgress(serverProgress);
}

/**
 * True when the server already holds at least as much progress as the device
 * copy, hole by hole: every hole the copy finished is finished on the server,
 * and every hole the copy has shots on is finished there or has at least as
 * many shots. Only then may a server timestamp newer than the copy retire it.
 *
 * A device clock against the server's `updated_at` alone is not proof
 * (swap audit R-7): a shot recorded at T1 is written to the copy at T1, while
 * the autosave built BEFORE that shot commits at T1+ε. On reload the copy
 * looked older than the server and was deleted with the newer shot in it.
 */
export function isEmergencySaveCoveredByProgress(
  emergencySaveData: EmergencySaveData,
  serverProgress: EmergencySaveProgress,
): boolean {
  const serverFinished = (index: number) => serverProgress.completedHoleStats[index]?.score != null;
  const finishedCovered = (emergencySaveData.completedHoleStats ?? []).every(
    (stats, index) => stats?.score == null || serverFinished(index),
  );
  if (!finishedCovered) return false;
  return Object.entries(emergencySaveData.inProgressShotsByHole ?? {}).every(([key, shots]) => {
    const index = Number(key);
    if (!Array.isArray(shots) || shots.length === 0) return true;
    return serverFinished(index) || (serverProgress.inProgressShotsByHole[index]?.length ?? 0) >= shots.length;
  });
}

const DISCARDED_ROUNDS_KEY = 'golf_discarded_rounds_v1';
const DISCARDED_ROUNDS_LIMIT = 50;

function readDiscardedRounds(): Record<string, number> {
  try {
    const raw = localStorage.getItem(DISCARDED_ROUNDS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * Remember on this device that the player discarded `roundId` (swap audit
 * R-4). A save from another tab, or a queued submission, whose round comes
 * back `round_missing` must not re-create a round the player threw away; the
 * row is hard-deleted, so the server cannot tell a discard from a lost row.
 * Device-scoped: another phone still re-creates (no server tombstone).
 */
export function markRoundDiscarded(roundId: string, playerId: string): void {
  try {
    const entries = Object.entries({ ...readDiscardedRounds(), [`${playerId}:${roundId}`]: Date.now() })
      .sort(([, left], [, right]) => right - left)
      .slice(0, DISCARDED_ROUNDS_LIMIT);
    localStorage.setItem(DISCARDED_ROUNDS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Best effort: the discarding tab's own ref still guards its saves.
  }
}

/** Whether this device discarded `roundId` for `playerId` (see markRoundDiscarded). */
export function wasRoundDiscarded(roundId: string | null | undefined, playerId: string | null | undefined): boolean {
  if (!roundId || !playerId) return false;
  return readDiscardedRounds()[`${playerId}:${roundId}`] != null;
}

/** The storage key, for a `storage` event listener in another tab. */
export const DISCARDED_ROUNDS_STORAGE_KEY = DISCARDED_ROUNDS_KEY;

/**
 * Remove an emergency save only when it is no newer than the snapshot the
 * server has acknowledged. A pagehide or later edit may have written a newer
 * copy while an async save was in flight; that copy must remain recoverable.
 */
export function clearEmergencySaveThrough(
  roundId: string | null | undefined,
  playerId: string,
  acknowledgedTimestamp: number,
): void {
  const current = loadEmergencySave(roundId, playerId);
  if (!current || current.timestamp <= acknowledgedTimestamp) {
    try {
      localStorage.removeItem(emergencySaveStorageKey(roundId, playerId));
    } catch {
      // A browser storage failure must not prevent the IndexedDB comparison
      // below from preserving any newer recovery copy.
    }
  }
  clearQueuedRecoverySnapshotThrough(roundId, playerId, acknowledgedTimestamp);
}

/**
 * C5: fired at most once per browser session when the synchronous
 * localStorage backup has failed even after compacting old saves.
 *
 * `emergencySave` has 13 call sites across both round screens, and none of
 * them checked its boolean return value — a device whose localStorage is
 * full (a shared kiosk near its quota) or unavailable (private browsing that
 * has since filled its allotment) silently lost its FAST local safety net
 * on every shot, with nothing telling the player. The independent
 * IndexedDB mirror (`queueRecoverySnapshot`, above) is unaffected by this —
 * it runs unconditionally on every call regardless of localStorage's
 * outcome — but it is deliberately slower and best-effort, and the player
 * deserves to know the fast path specifically is down. A listener (both
 * round screens) shows a one-time toast; this module only decides WHETHER
 * to notify, never how.
 */
export const EMERGENCY_SAVE_DEGRADED_EVENT = 'golf:emergency-save-degraded';

let hasNotifiedEmergencySaveDegraded = false;

function notifyEmergencySaveDegraded(): void {
  if (hasNotifiedEmergencySaveDegraded) return;
  hasNotifiedEmergencySaveDegraded = true;
  if (typeof window === 'undefined') return;
  try {
    // A plain `Event` rather than `CustomEvent` — no payload is needed, and
    // this keeps the source independent of whether the runtime's global
    // `CustomEvent` constructor is available (Node's is version-gated;
    // `Event`/`EventTarget` are the longer-standing baseline).
    window.dispatchEvent(new Event(EMERGENCY_SAVE_DEGRADED_EVENT));
  } catch {
    // Non-critical — the IndexedDB mirror above already ran regardless.
  }
}

/** Test-only: the "at most once per session" flag is module state. */
export function resetEmergencySaveDegradedNoticeForTests(): void {
  hasNotifiedEmergencySaveDegraded = false;
}

/**
 * Synchronously save round data to localStorage.
 * This is safe to call in visibilitychange/pagehide handlers because
 * localStorage.setItem is synchronous and completes before the page freezes.
 */
export function emergencySave(data: EmergencySaveData): boolean {
  // Start the independent browser-database mirror before the local write. The
  // promise is deliberately not awaited: localStorage must remain synchronous
  // for phone lock/app-switch safety, while the mirror protects against quota
  // pressure or a later localStorage eviction.
  queueRecoverySnapshot(data);

  try {
    const key = emergencySaveStorageKey(data.roundId, data.playerId);
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    // localStorage may be full or unavailable (private browsing) — try compacting
    try {
      // Remove old emergency saves to free space, then retry
      cleanupOldEmergencySaves();
      const key = emergencySaveStorageKey(data.roundId, data.playerId);
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      notifyEmergencySaveDegraded();
      return false;
    }
  }
}

/**
 * Load the most recent emergency save for a given round (or new round).
 */
export function loadEmergencySave(
  roundId: string | null | undefined,
  playerId: string,
  options?: { allowLegacyServerSnapshot?: boolean },
): EmergencySaveData | null {
  try {
    const key = emergencySaveStorageKey(roundId, playerId);
    const data = localStorage.getItem(key);
    if (!data) return null;
    const parsed = JSON.parse(data) as EmergencySaveData;
    if (Number.isFinite(parsed.timestamp) && parsed.playerId === playerId) {
      return parsed;
    }

    // Backups made before player ownership was recorded can only be restored
    // after the server has verified that the signed-in player owns this exact
    // server round. That keeps pre-upgrade shots recoverable without exposing
    // an unowned shared-device draft in the general recovery flow.
    if (
      options?.allowLegacyServerSnapshot
      && roundId
      && parsed.roundId === roundId
      && Number.isFinite(parsed.timestamp)
      && !parsed.playerId
    ) {
      return { ...parsed, playerId };
    }
    // A shared browser profile may contain a valid recovery snapshot for a
    // different player. It is not this account's data, but it is still that
    // player's only local recovery copy, so never delete it while filtering.
    if (!Number.isFinite(parsed.timestamp)) localStorage.removeItem(key);
    return null;
  } catch {
    return null;
  }
}

/**
 * Load the freshest emergency save from this browser.
 *
 * A round can receive a server ID after its first successful auto-save. If a
 * later child write fails, the emergency copy is keyed by that ID rather than
 * `_new`; after the server row is unavailable, recovery must still be able to
 * find that local copy. Callers restore it as a fresh round unless they have
 * independently confirmed that the server round still exists.
 */
export function loadLatestEmergencySave(playerId: string): EmergencySaveData | null {
  try {
    let latest: EmergencySaveData | null = null;
    const keys: string[] = [];

    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(`${EMERGENCY_SAVE_PREFIX}_`)) keys.push(key);
    }

    // Snapshot keys before removing malformed entries. Mutating localStorage
    // during indexed iteration shifts the following item into the current
    // slot and otherwise skips a valid, recoverable save.
    for (const key of keys) {

      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;

        const parsed = JSON.parse(raw) as EmergencySaveData;
        if (!Number.isFinite(parsed.timestamp)) {
          localStorage.removeItem(key);
          continue;
        }

        // This browser can be used by more than one golfer. Hide another
        // account's snapshot without making that player's shots unrecoverable.
        if (parsed.playerId !== playerId) continue;
        // A round discarded on this device is not offered back (a stale tab can write its copy after the discard).
        if (wasRoundDiscarded(parsed.roundId, playerId)) continue;

        if (!latest || parsed.timestamp > latest.timestamp) {
          latest = parsed;
        }
      } catch {
        // Skip malformed saves. Do not let one corrupt key hide another
        // recoverable round on the same device.
      }
    }

    return latest;
  } catch {
    return null;
  }
}

/**
 * Move a device snapshot from a round id the server no longer has to the id
 * that replaced it.
 *
 * A re-create writes the same full snapshot under a NEW round id, but every
 * emergency save so far was keyed by the OLD one. Clearing "through" the new
 * id therefore cleared nothing, and because keys never expire the dead-id copy
 * later surfaced as recoverable — pointing restore back at the dead id.
 *
 * Anything newer than the acknowledged save is re-keyed under the new id so
 * it stays recoverable; anything the server already has is simply dropped.
 * Player-scoped like every other read here: another account's snapshot under
 * the same id is left alone.
 */
export function migrateEmergencySave(
  fromRoundId: string | null | undefined,
  toRoundId: string,
  playerId: string,
  acknowledgedTimestamp: number,
): void {
  const current = loadEmergencySave(fromRoundId, playerId);
  if (!current) return;
  if (current.timestamp > acknowledgedTimestamp) {
    emergencySave({ ...current, roundId: toRoundId });
  }
  clearEmergencySave(fromRoundId, playerId);
}

/**
 * Clear emergency save for a given round.
 */
export function clearEmergencySave(
  roundId: string | null | undefined,
  playerId: string,
): void {
  void clearQueuedRecoverySnapshot(roundId, playerId);
  try {
    localStorage.removeItem(emergencySaveStorageKey(roundId, playerId));
  } catch {
    // Ignore
  }
}

function canonicalizeProgress(progress: EmergencySaveProgress): string {
  return JSON.stringify(canonicalize(progress));
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        // Database reads attach stable server IDs to shots. IDs do not change
        // the golfer's progress and must not make an otherwise identical
        // fallback look newer than the server. Nor does `strokeAdded`, which
        // only the device keeps.
        .filter(([key, nestedValue]) => key !== 'id' && key !== 'strokeAdded' && nestedValue !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nestedValue]) => [key, canonicalize(nestedValue)]),
    );
  }

  return value;
}

/**
 * Heuristic for submit failures that say nothing against the round: it is kept
 * on the device in full, to be sent again.
 */
export function isRecoverableRoundSubmitError(message?: string): boolean {
  if (typeof message !== 'string' || message.trim().length === 0) {
    return true;
  }

  const normalized = message.toLowerCase();
  if (NON_RECOVERABLE_SUBMIT_ERROR_PATTERNS.some(pattern => normalized.includes(pattern))) {
    return false;
  }

  return RECOVERABLE_SUBMIT_ERROR_PATTERNS.some(pattern => normalized.includes(pattern));
}

/**
 * Remove only malformed emergency saves. Active rounds do not expire: a
 * golfer's unfinished shots remain recoverable until the player completes or
 * deletes the round (or explicitly clears browser storage).
 */
function cleanupOldEmergencySaves(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(EMERGENCY_SAVE_PREFIX)) {
        try {
          const raw = localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (!Number.isFinite(parsed.timestamp)) {
              keysToRemove.push(key);
            }
          }
        } catch {
          keysToRemove.push(key);
        }
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}
