import { useCallback, useRef } from 'react';
import type { ShotRecord, HoleStats, RoundHole } from '@/lib/types/golf';
import { updateShot, deleteShot, type ShotUpdateData } from '@/app/golf/actions/shot-actions';
import { deriveLieAfter, calculateShotDistanceWithDirection } from '@/lib/utils/shot-helpers';
import { refusedPointWrite } from '@/lib/golf/round-session/point-write';
import { AROUND_GREEN_THRESHOLD_YARDS } from '@/lib/utils/golf-stats-calculator-shots';
import { relinkAfterDelete, relinkAfterEdit, relinkAfterInsert, teeShotType, typeAfterEdit } from '@/lib/golf/shot-chain-relink';
import { recordHelmBreadcrumb } from '@/lib/observability/client-breadcrumbs';
import { keepEnteredShots } from './use-penalty-handler';
import type { ShotTrackingState, ShotAction, EditFormData } from './use-shot-state-machine';

/** The fields a relink can change, as a point update: where the shot sits, and the type that follows from it. */
function relinkUpdateData(shot: ShotRecord): ShotUpdateData {
  const data: ShotUpdateData = {
    shot_type: shot.shotType,
    club_type: shot.clubType,
    lie_before: shot.lieBefore,
    distance_to_hole_before: shot.distanceToHoleBefore,
    distance_unit_before: shot.distanceUnitBefore,
    result: shot.result,
    lie_after: deriveLieAfter(shot),
    distance_to_hole_after: shot.distanceToHoleAfter,
    distance_unit_after: shot.distanceUnitAfter,
    shot_distance: shot.shotDistance,
  };
  if (shot.shotType === 'putting') data.putt_distance_feet = shot.puttDistanceFeet ?? null;
  if (shot.approachMissDirection) {
    data.approach_miss_direction = shot.approachMissDirection;
    data.approach_miss_lie_type = shot.approachMissLieType ?? null;
  }
  return data;
}

function persistRelinkedShots(history: readonly ShotRecord[], changed: readonly number[]): Promise<Array<string | null>> {
  return Promise.all(
    changed.flatMap(i => {
      const shot = history[i];
      const id = shot?.id;
      return id ? [refusedPointWrite(() => updateShot(id, relinkUpdateData(shot)))] : [];
    }),
  );
}

/** A new shot that starts where `at` starts, typed by that spot the way live entry types a shot (getShotTypeFromState). */
function forgottenShot(at: ShotRecord): ShotRecord {
  const { shotNumber, lieBefore, distanceToHoleBefore, distanceUnitBefore } = at;
  const putting = lieBefore === 'green';
  const yards = distanceUnitBefore === 'feet' ? distanceToHoleBefore / 3 : distanceToHoleBefore;
  return {
    shotNumber,
    shotType: putting ? 'putting' : yards < AROUND_GREEN_THRESHOLD_YARDS ? 'around_green' : 'approach',
    clubType: putting ? 'putter' : 'non_driver',
    lieBefore,
    distanceToHoleBefore,
    distanceUnitBefore,
    result: putting ? 'green' : 'rough',
    distanceToHoleAfter: distanceToHoleBefore,
    distanceUnitAfter: distanceUnitBefore,
    shotDistance: 0,
    isPenalty: false,
    puttDistanceFeet: putting ? Math.min(500, distanceUnitBefore === 'yards' ? distanceToHoleBefore * 3 : distanceToHoleBefore) : undefined,
  };
}

interface UseEditShotModalParams {
  state: ShotTrackingState;
  dispatch: React.Dispatch<ShotAction>;
  currentHole: RoundHole;
  currentHoleIndex: number;
  onAutoSave?: (shots: ShotRecord[], currentHoleIndex: number) => Promise<void>;
  /** `null` means an edit reopened a previously completed hole. */
  onHoleStatsUpdate?: (holeIndex: number, stats: HoleStats | null) => void | Promise<void>;
  calculateHoleStats: (shots: ShotRecord[], hole: RoundHole) => HoleStats;
  /** Shared with Undo so one local round cannot mutate the same shot twice. */
  shotMutationInFlightRef: React.MutableRefObject<boolean>;
}

export function useEditShotModal({
  state,
  dispatch,
  currentHole,
  currentHoleIndex,
  onAutoSave,
  onHoleStatsUpdate,
  calculateHoleStats,
  shotMutationInFlightRef,
}: UseEditShotModalParams) {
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

  const handleEditShot = useCallback((shot: ShotRecord) => {
    const formData: EditFormData = {
      clubType: shot.clubType,
      lieBefore: shot.lieBefore,
      result: shot.result,
      distanceToHoleBefore: String(shot.distanceToHoleBefore),
      distanceUnitBefore: shot.distanceUnitBefore,
      distanceToHoleAfter: String(shot.distanceToHoleAfter),
      distanceUnitAfter: shot.distanceUnitAfter,
      missDirection: shot.missDirection || null,
      puttBreak: shot.puttBreak || null,
      puttSlope: shot.puttSlope || null,
      isPenalty: shot.isPenalty,
      penaltyType: shot.penaltyType || null,
      puttMissTags: shot.puttMissTags || [],
      approachMissDirection: shot.approachMissDirection || null,
      approachMissLieType: shot.approachMissLieType || undefined,
    };
    dispatch({ type: 'OPEN_EDIT_MODAL', payload: { shot, formData } });
  }, [dispatch]);

  /**
   * Add a forgotten shot before a recorded one (RND-C13): the sheet opens on a new shot that starts where the recorded one
   * starts today, with its result and distance still to answer.
   */
  const handleInsertBefore = useCallback((next: ShotRecord) => {
    const { lieBefore, distanceToHoleBefore, distanceUnitBefore } = next;
    const putting = lieBefore === 'green';
    const shot = forgottenShot(next);
    dispatch({
      type: 'OPEN_EDIT_MODAL',
      payload: {
        shot,
        inserting: true,
        formData: {
          clubType: shot.clubType,
          lieBefore,
          result: shot.result,
          resultPicked: false,
          distanceToHoleBefore: String(distanceToHoleBefore),
          distanceUnitBefore,
          distanceToHoleAfter: '',
          distanceUnitAfter: putting ? 'feet' : 'yards',
          missDirection: null,
          puttBreak: null,
          puttSlope: null,
          isPenalty: false,
          penaltyType: null,
          puttMissTags: [],
          approachMissDirection: null,
          approachMissLieType: undefined,
        },
      },
    });
  }, [dispatch]);

  const handleCloseEditModal = useCallback(() => {
    dispatch({ type: 'CLOSE_EDIT_MODAL' });
  }, [dispatch]);

  /** After a shot was changed or added: the hole's score, then the full save. */
  const carryHole = useCallback(async (updatedHistory: ShotRecord[]) => {
    // Keep the parent scorecard coherent for BOTH outcomes. An edit can turn
    // the final holed shot back into an in-progress shot; retaining the old
    // completed stat in that case would make a partial save contain a
    // contradictory score and shot map for one hole.
    const isStillComplete = updatedHistory.length > 0 && updatedHistory[updatedHistory.length - 1]?.result === 'hole';
    if (onHoleStatsUpdateRef.current) {
      const holeStats = isStillComplete
        ? calculateHoleStats(updatedHistory, currentHoleRef.current)
        : null;
      await onHoleStatsUpdateRef.current(currentHoleIndexRef.current, holeStats);
    }

    if (onAutoSaveRef.current) {
      try {
        await onAutoSaveRef.current(updatedHistory, currentHoleIndexRef.current);
      } catch {
        // `onAutoSave` (Continue Round's `handleAutoSave`) now awaits its
        // server save and rethrows an unhandled failure so
        // `useShotStateMachine`'s own circuit breaker can retry it (B3).
        // That rejection reaches here too, but the edit itself and its
        // synchronous device snapshot already succeeded by this point —
        // only the background network save failed, and the state machine
        // is already tracking and retrying it. Do not reopen or error a
        // shot edit the player already completed successfully.
      }
    }
  }, [calculateHoleStats]);

  const handleSaveEditedShot = useCallback(async () => {
    const { editingShot, editFormData, insertingShot } = stateRef.current;
    if (!editingShot || !editFormData) return;
    if (shotMutationInFlightRef.current) return;

    shotMutationInFlightRef.current = true;
    dispatch({ type: 'EDIT_SAVE_START' });

    try {
      const parsedBefore = parseFloat(editFormData.distanceToHoleBefore);
      const parsedAfter = editFormData.result === 'hole' ? 0 : parseFloat(editFormData.distanceToHoleAfter);

      if (!Number.isFinite(parsedBefore) || parsedBefore < 0) {
        dispatch({ type: 'EDIT_SAVE_ERROR', payload: 'Distance before must be a valid positive number' });
        return;
      }
      if (editFormData.result !== 'hole' && (!Number.isFinite(parsedAfter) || parsedAfter < 0)) {
        dispatch({ type: 'EDIT_SAVE_ERROR', payload: 'Distance after must be a valid positive number' });
        return;
      }

      const beforeInYards = editFormData.distanceUnitBefore === 'feet' ? parsedBefore / 3 : parsedBefore;
      const afterInYards = editFormData.distanceUnitAfter === 'feet' ? parsedAfter / 3 : parsedAfter;
      const newShotDistance = Math.round(calculateShotDistanceWithDirection(beforeInYards, afterInYards, editFormData.missDirection));

      const isPuttingShot = editingShot.shotType === 'putting';
      const isApproachType = editingShot.shotType === 'approach' || editingShot.shotType === 'around_green';
      const puttDistanceFeet = isPuttingShot
        ? Math.min(500, Math.max(0, editFormData.distanceUnitBefore === 'yards' ? parsedBefore * 3 : parsedBefore))
        : undefined;

      const editedShot: ShotRecord = {
        ...editingShot,
        clubType: editFormData.clubType,
        lieBefore: editFormData.lieBefore,
        result: editFormData.result,
        distanceToHoleBefore: parsedBefore,
        distanceUnitBefore: editFormData.distanceUnitBefore,
        distanceToHoleAfter: parsedAfter,
        distanceUnitAfter: editFormData.distanceUnitAfter,
        shotDistance: newShotDistance,
        missDirection: editFormData.missDirection || undefined,
        puttBreak: editFormData.puttBreak || undefined,
        puttSlope: editFormData.puttSlope || undefined,
        puttDistanceFeet: isPuttingShot ? puttDistanceFeet : editingShot.puttDistanceFeet,
        isPenalty: editFormData.isPenalty,
        penaltyType: editFormData.isPenalty ? (editFormData.penaltyType as ShotRecord['penaltyType']) : undefined,
        puttMissTags: isPuttingShot ? editFormData.puttMissTags : undefined,
        approachMissDirection: isApproachType ? (editFormData.approachMissDirection || undefined) : undefined,
        approachMissLieType: isApproachType ? editFormData.approachMissLieType : undefined,
      };

      // A start moved across 50 yards, or on or off the green, is a different kind of shot (strokes gained and putts follow).
      const updatedShot = typeAfterEdit(editedShot, editingShot, teeShotType(stateRef.current.shotHistory, currentHoleRef.current.par));

      if (insertingShot) {
        // The miss is filed on the shot the way live entry files it (handleNextShot).
        const missDirection = (isPuttingShot ? updatedShot.puttMissTags?.join('_') : updatedShot.approachMissDirection) || undefined;
        const added: ShotRecord = {
          ...updatedShot,
          missDirection,
          shotDistance: Math.round(calculateShotDistanceWithDirection(beforeInYards, afterInYards, isPuttingShot ? null : missDirection ?? null)),
        };
        // No row on the server yet, and every later number moves: the full save below writes the hole as it now stands.
        const insertedAt = editingShot.shotNumber - 1;
        const beforeInsert = stateRef.current.shotHistory;
        const relinkedInsert = relinkAfterInsert(beforeInsert, insertedAt, added, currentHoleRef.current.par);
        const history = keepEnteredShots(beforeInsert, relinkedInsert.history, (i) => (i <= insertedAt ? i : i - 1));
        dispatch({ type: 'EDIT_SAVE_COMPLETE', payload: { updatedHistory: history } });
        recordHelmBreadcrumb('golf.shot', 'shot-insert', { action: 'insert', result: 'success' });
        await carryHole(history);
        return;
      }

      // Update in database if shot has an ID
      if (editingShot.id) {
        const isPutt = updatedShot.shotType === 'putting';
        const hasGreenMiss = updatedShot.shotType === 'approach' || updatedShot.shotType === 'around_green';
        const updateData: ShotUpdateData = {
          shot_type: updatedShot.shotType,
          club_type: updatedShot.clubType,
          lie_before: editFormData.lieBefore,
          result: editFormData.result,
          distance_to_hole_before: parsedBefore,
          distance_unit_before: editFormData.distanceUnitBefore,
          distance_to_hole_after: parsedAfter,
          distance_unit_after: editFormData.distanceUnitAfter,
          shot_distance: updatedShot.shotDistance,
          miss_direction: updatedShot.missDirection ?? null,
          putt_break: updatedShot.puttBreak ?? null,
          putt_slope: updatedShot.puttSlope ?? null,
          putt_distance_feet: isPutt ? updatedShot.puttDistanceFeet ?? null : null,
          putt_made: isPutt ? editFormData.result === 'hole' : null,
          lie_after: deriveLieAfter(updatedShot),
          is_penalty: editFormData.isPenalty,
          penalty_type: editFormData.isPenalty ? editFormData.penaltyType : null,
          putt_miss_tags: isPutt ? updatedShot.puttMissTags ?? [] : null,
          approach_miss_direction: hasGreenMiss ? updatedShot.approachMissDirection ?? null : null,
          approach_miss_lie_type: hasGreenMiss ? updatedShot.approachMissLieType ?? null : null,
        };

        const { id } = editingShot;
        const refused = await refusedPointWrite(() => updateShot(id, updateData));
        // `shot_not_found` on the Continue route means the id-keyed point
        // update could not find a matching row — either because a prior
        // full-snapshot save rotated every shot id on this hole, or because
        // the row is momentarily invisible under RLS. Both are indistinguishable
        // from here, and neither means the shot itself is gone: it means the
        // point-update path cannot be trusted for it. The old behavior treated
        // this as proof of deletion and dropped the shot (with the edit never
        // applied) — a silent data-loss bug, since the next full snapshot save
        // would then persist the round WITHOUT this real, unedited shot. Do not
        // return here: fall through and apply the edit locally exactly as the
        // success path does, then let the snapshot save below (`onAutoSave`)
        // persist it — the same path New Round always uses, since its shots
        // never carry a server id to begin with. No signal goes the same way
        // (RND-C8): only a server that answered and said no stops the edit.
        if (refused !== null) {
          dispatch({ type: 'EDIT_SAVE_ERROR', payload: refused });
          return;
        }
      }

      // Apply the edit to the latest history (read from ref to avoid a stale
      // closure), then relink the neighbouring rows so the hole still chains:
      // the next shot starts where this one now ends, and a moved start moves
      // the previous shot's end (shot-chain-relink.ts).
      const beforeEdit = stateRef.current.shotHistory;
      const editedHistory = beforeEdit.map(s =>
        (editingShot.id ? s.id === editingShot.id : s.shotNumber === editingShot.shotNumber)
          ? updatedShot : s
      );
      const editedIdx = editedHistory.findIndex(s =>
        editingShot.id ? s.id === editingShot.id : s.shotNumber === editingShot.shotNumber
      );
      const relinked = editedIdx >= 0
        ? relinkAfterEdit(editedHistory, editedIdx, editingShot, currentHoleRef.current.par)
        : { history: editedHistory, changed: [] };
      const updatedHistory = keepEnteredShots(beforeEdit, relinked.history);

      // Persist every relinked row before releasing the shared mutation gate.
      // A later Undo must not delete a shot while one of these writes is
      // still targeting it.
      const relinkResults = await persistRelinkedShots(updatedHistory, relinked.changed);
      // Same stale-id/RLS reasoning as the primary update above: a relink
      // write that cannot find its row by id is not a reason to abandon the
      // whole edit, because the full snapshot save below carries every
      // shot's corrected position regardless of point-update outcome.
      if (relinkResults.some((refused) => refused !== null)) {
        dispatch({ type: 'EDIT_SAVE_ERROR', payload: 'Could not save all shot distance updates. Please try again.' });
        return;
      }

      dispatch({ type: 'EDIT_SAVE_COMPLETE', payload: { updatedHistory } });
      recordHelmBreadcrumb('golf.shot', 'shot-edit-save', { action: 'edit', result: 'success' });

      await carryHole(updatedHistory);
    } catch (error) {
      console.error('Error updating shot:', error instanceof Error ? error.message : String(error));
      dispatch({ type: 'EDIT_SAVE_ERROR', payload: 'An unexpected error occurred' });
    } finally {
      shotMutationInFlightRef.current = false;
    }
  }, [dispatch, carryHole, shotMutationInFlightRef]);

  const handleDeleteShot = useCallback(async () => {
    const { editingShot } = stateRef.current;
    if (!editingShot) return;
    if (shotMutationInFlightRef.current) return;

    shotMutationInFlightRef.current = true;
    dispatch({ type: 'EDIT_SAVE_START' });

    try {
      if (editingShot.id) {
        const { id } = editingShot;
        const refused = await refusedPointWrite(() => deleteShot(id));
        // The row may already have been deleted by a concurrent local action
        // or an earlier request whose response was lost. Reconcile this
        // client's stale history, but never retry or bypass server auth. With
        // no signal the full save below carries the hole without this shot.
        if (refused !== null) {
          dispatch({ type: 'EDIT_SAVE_ERROR', payload: refused });
          return;
        }
      }

      // Read latest shotHistory from ref after async operation
      const latestHistory = stateRef.current.shotHistory;
      const removedIdx = latestHistory.findIndex(s =>
        editingShot.id ? s.id === editingShot.id : s.shotNumber === editingShot.shotNumber
      );
      const remaining = latestHistory
        .filter(s => editingShot.id ? s.id !== editingShot.id : s.shotNumber !== editingShot.shotNumber)
        .map((s, idx) => ({ ...s, shotNumber: idx + 1 }));
      // The shot after the deleted one now starts where the shot before it
      // ended. Best effort: the snapshot save below carries the relinked rows
      // even when a point update cannot find its row.
      const relinked = removedIdx >= 0 ? relinkAfterDelete(remaining, removedIdx, currentHoleRef.current.par) : { history: remaining, changed: [] };
      const newHistory = keepEnteredShots(latestHistory, relinked.history, (i) => (i < removedIdx ? i : i + 1));
      await persistRelinkedShots(newHistory, relinked.changed);

      dispatch({ type: 'DELETE_COMPLETE', payload: { newHistory } });

      // Deleting the final holed shot reopens the hole. Clear the parent
      // scorecard slot before the next auto-save replays the remaining shots.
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
          // See the matching comment in handleSaveEditedShot above — a
          // background save rejection (B3) is not a failed deletion.
        }
      }
    } catch (error) {
      console.error('Error deleting shot:', error instanceof Error ? error.message : String(error));
      dispatch({ type: 'EDIT_SAVE_ERROR', payload: 'An unexpected error occurred' });
    } finally {
      shotMutationInFlightRef.current = false;
    }
  }, [dispatch, calculateHoleStats, shotMutationInFlightRef]);

  return {
    handleEditShot,
    handleCloseEditModal,
    handleInsertBefore,
    handleSaveEditedShot,
    handleDeleteShot,
  };
}
