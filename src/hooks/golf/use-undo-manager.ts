import { useCallback, useRef } from 'react';
import type { ShotRecord, HoleStats, RoundHole } from '@/lib/types/golf';
import { deleteShot } from '@/app/golf/actions/shot-actions';
import { refusedPointWrite } from '@/lib/golf/round-session/point-write';
import type { ShotTrackingState, ShotAction } from './use-shot-state-machine';
import { endsWithErrantStrokePair } from './use-penalty-handler';

interface UseUndoManagerParams {
  state: ShotTrackingState;
  dispatch: React.Dispatch<ShotAction>;
  currentHole: RoundHole;
  currentHoleIndex: number;
  onAutoSave?: (shots: ShotRecord[], currentHoleIndex: number) => Promise<void>;
  /** `null` means the undo reopened a previously completed hole. */
  onHoleStatsUpdate?: (holeIndex: number, stats: HoleStats | null) => void | Promise<void>;
  calculateHoleStats: (shots: ShotRecord[], hole: RoundHole) => HoleStats;
  /** Shared with Edit Shot so one local round cannot mutate the same shot twice. */
  shotMutationInFlightRef: React.MutableRefObject<boolean>;
}

export function useUndoManager({
  state,
  dispatch,
  currentHole,
  currentHoleIndex,
  onAutoSave,
  onHoleStatsUpdate,
  calculateHoleStats,
  shotMutationInFlightRef,
}: UseUndoManagerParams) {
  // Refs to avoid stale closures in async callbacks
  const stateRef = useRef(state);
  stateRef.current = state;
  const currentHoleRef = useRef(currentHole);
  currentHoleRef.current = currentHole;
  const currentHoleIndexRef = useRef(currentHoleIndex);
  currentHoleIndexRef.current = currentHoleIndex;
  const onAutoSaveRef = useRef(onAutoSave);
  onAutoSaveRef.current = onAutoSave;
  const onHoleStatsUpdateRef = useRef(onHoleStatsUpdate);
  onHoleStatsUpdateRef.current = onHoleStatsUpdate;

  const handleUndoLastShot = useCallback(async () => {
    const shotHistory = stateRef.current.shotHistory;
    if (shotHistory.length === 0) return;
    if (shotMutationInFlightRef.current) return;

    shotMutationInFlightRef.current = true;
    dispatch({ type: 'UNDO_START' });

    try {
      // One Penalty tap can write two rows (the un-entered errant stroke and
      // its stroke-and-distance penalty); one Undo lifts both. Newest first,
      // so a failure part-way leaves a card that still parses.
      const rows = endsWithErrantStrokePair(shotHistory) ? 2 : 1;
      const doomed = shotHistory.slice(-rows).reverse();

      for (const shot of doomed) {
        if (!shot.id) continue;
        const { id } = shot;
        // Only a server that answered and said no stops the undo. With no
        // signal, or a stale local id, the shot comes off here and the full
        // save below carries the hole without it.
        if ((await refusedPointWrite(() => deleteShot(id))) !== null) {
          dispatch({ type: 'UNDO_FAIL', payload: 'Server failed to delete the shot. Your data is safe — please try again.' });
          return;
        }
      }

      // Read latest shotHistory from ref after async operation
      const newHistory = stateRef.current.shotHistory.slice(0, -rows);
      dispatch({ type: 'UNDO_COMPLETE', payload: { newHistory } });

      // Keep a reopened hole out of the parent completed-scorecard data. The
      // next auto-save will carry its remaining shots as in-progress progress.
      const isStillComplete = newHistory.length > 0 && newHistory[newHistory.length - 1]?.result === 'hole';
      if (onHoleStatsUpdateRef.current) {
        const holeStats = isStillComplete
          ? calculateHoleStats(newHistory, currentHoleRef.current)
          : null;
        await onHoleStatsUpdateRef.current(currentHoleIndexRef.current, holeStats);
      }

      if (onAutoSaveRef.current) {
        try {
          await onAutoSaveRef.current(newHistory, currentHoleIndexRef.current);
        } catch {
          // `onAutoSave` (Continue Round's `handleAutoSave`) now awaits its
          // server save and rethrows an unhandled failure so
          // `useShotStateMachine`'s own circuit breaker can retry it (B3).
          // The undo itself and its synchronous device snapshot already
          // succeeded — only the background network save failed, and the
          // state machine is already tracking and retrying it. Reopening the
          // undo confirmation over that would be a phantom failure.
        }
      }
    } catch (error) {
      console.error('Error undoing shot:', error instanceof Error ? error.message : String(error));
      dispatch({ type: 'UNDO_FAIL', payload: 'A network error occurred while undoing the shot. Check your connection and try again.' });
    } finally {
      shotMutationInFlightRef.current = false;
    }
  }, [dispatch, calculateHoleStats, shotMutationInFlightRef]);

  return { handleUndoLastShot };
}
