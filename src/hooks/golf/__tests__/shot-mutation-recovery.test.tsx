import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import type { RoundHole, ShotRecord } from '@/lib/types/golf';
import type { ShotAction, ShotTrackingState } from '../use-shot-state-machine';
import { useEditShotModal } from '../use-edit-shot-modal';
import { useUndoManager } from '../use-undo-manager';
import { endsWithErrantStrokePair } from '../use-penalty-handler';

const actionMocks = vi.hoisted(() => ({
  deleteShot: vi.fn(),
  updateShot: vi.fn(),
}));

vi.mock('@/app/golf/actions/shot-actions', () => ({
  deleteShot: (...args: unknown[]) => actionMocks.deleteShot(...args),
  updateShot: (...args: unknown[]) => actionMocks.updateShot(...args),
}));

const SHOT_ID = '11111111-1111-4111-8111-111111111111';

function makeShot(): ShotRecord {
  return {
    id: SHOT_ID,
    shotNumber: 1,
    shotType: 'tee',
    clubType: 'driver',
    lieBefore: 'tee',
    result: 'fairway',
    distanceToHoleBefore: 400,
    distanceUnitBefore: 'yards',
    distanceToHoleAfter: 150,
    distanceUnitAfter: 'yards',
    shotDistance: 250,
    isPenalty: false,
  } as ShotRecord;
}

function makeState(shot: ShotRecord): ShotTrackingState {
  return {
    shotHistory: [shot],
    editingShot: shot,
  } as ShotTrackingState;
}

function useDeleteHandlers(state: ShotTrackingState, dispatch: React.Dispatch<ShotAction>) {
  const shotMutationInFlightRef = useRef(false);
  const common = {
    state,
    dispatch,
    currentHole: {} as RoundHole,
    currentHoleIndex: 0,
    calculateHoleStats: vi.fn(),
    // The shared ref is intentionally passed to both entry points. The first
    // test is the regression that required the production hooks to honor it.
    shotMutationInFlightRef,
  };

  return {
    undo: useUndoManager(common as never).handleUndoLastShot,
    deleteFromEditor: useEditShotModal(common as never).handleDeleteShot,
  };
}

function useEditSaveHandler(state: ShotTrackingState, dispatch: React.Dispatch<ShotAction>) {
  const shotMutationInFlightRef = useRef(false);
  return useEditShotModal({
    state,
    dispatch,
    currentHole: {} as RoundHole,
    currentHoleIndex: 0,
    calculateHoleStats: vi.fn(),
    shotMutationInFlightRef,
  } as never).handleSaveEditedShot;
}

describe('shot mutation recovery', () => {
  it('allows only one destructive shot mutation while an Undo request is pending', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    let resolveDelete: ((result: { success: true; data: undefined }) => void) | undefined;
    actionMocks.deleteShot.mockImplementationOnce(
      () => new Promise((resolve) => { resolveDelete = resolve; }),
    );

    const { result } = renderHook(() => useDeleteHandlers(makeState(shot), dispatch));

    let undoPromise: Promise<void>;
    let editorDeletePromise: Promise<void>;
    act(() => {
      undoPromise = result.current.undo();
      editorDeletePromise = result.current.deleteFromEditor();
    });

    expect(actionMocks.deleteShot).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: 'UNDO_START' });
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'EDIT_SAVE_START' });

    resolveDelete?.({ success: true, data: undefined });
    await act(async () => {
      await Promise.all([undoPromise!, editorDeletePromise!]);
    });
  });

  it('reconciles an already-absent server shot instead of leaving Undo blocked', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    actionMocks.deleteShot.mockResolvedValueOnce({
      success: false,
      error: 'Shot not found',
      code: 'shot_not_found',
    });

    const { result } = renderHook(() => useDeleteHandlers(makeState(shot), dispatch));

    await act(async () => {
      await result.current.undo();
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: 'UNDO_COMPLETE',
      payload: { newHistory: [] },
    });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_FAIL' }));
  });

  it('does not remove a shot when Undo cannot verify it on the server', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    actionMocks.deleteShot.mockResolvedValueOnce({
      success: false,
      error: 'Failed to verify shot. Please try again.',
    });

    const { result } = renderHook(() => useDeleteHandlers(makeState(shot), dispatch));

    await act(async () => {
      await result.current.undo();
    });

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_FAIL' }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_COMPLETE' }));
  });

  it('keeps the edited shot — with the edit applied — and persists it through the snapshot path when the server cannot find it by id (B1)', async () => {
    // Shot ids rotate on every full-snapshot save (save_partial_round_atomic /
    // submit_round_atomic DELETE-then-INSERT the round's holes and shots).
    // A point update against a stale id returning `shot_not_found` does NOT
    // mean the shot is gone — it means the id-keyed RPC cannot find it. The
    // pre-fix behavior here dropped the shot entirely (RECONCILE_MISSING_SHOT
    // with the shot filtered out) and never applied the edit, silently
    // erasing real, unedited shot data the next time a full snapshot saved.
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockResolvedValue(undefined);
    actionMocks.updateShot.mockResolvedValueOnce({
      success: false,
      error: 'Shot not found',
      code: 'shot_not_found',
    });
    const state = {
      ...makeState(shot),
      editFormData: {
        clubType: 'driver',
        lieBefore: 'tee',
        result: 'fairway',
        distanceToHoleBefore: '380',
        distanceUnitBefore: 'yards',
        distanceToHoleAfter: '150',
        distanceUnitAfter: 'yards',
        missDirection: null,
        puttBreak: null,
        puttSlope: null,
        isPenalty: false,
        penaltyType: null,
        puttMissTags: [],
        approachMissDirection: null,
        approachMissLieType: undefined,
      },
    } as ShotTrackingState;

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useEditShotModal({
        state,
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      } as never).handleSaveEditedShot;
    });

    await act(async () => {
      await result.current();
    });

    // The edit (distance changed to 380) is applied, not the shot dropped.
    expect(dispatch).toHaveBeenCalledWith({
      type: 'EDIT_SAVE_COMPLETE',
      payload: {
        updatedHistory: [expect.objectContaining({ id: SHOT_ID, distanceToHoleBefore: 380 })],
      },
    });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'RECONCILE_MISSING_SHOT' }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_ERROR' }));
    // The correction reaches the server through the full snapshot path —
    // the same mechanism New Round relies on for shots that never had an id.
    expect(onAutoSave).toHaveBeenCalledWith(
      [expect.objectContaining({ id: SHOT_ID, distanceToHoleBefore: 380 })],
      0,
    );
  });

  it('keeps the edit applied when the row is hidden rather than absent (RLS-hidden case, B1)', async () => {
    // The server cannot distinguish, from the client's point of view, between
    // "this row was really replaced by a rotated id" and "this row exists but
    // RLS hid it from this read" — both surface as the identical
    // `shot_not_found` result. The fix is intentionally code-path agnostic:
    // it must never guess which case it is and must never lose the edit for
    // either one.
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockResolvedValue(undefined);
    actionMocks.updateShot.mockResolvedValueOnce({
      success: false,
      error: 'Shot not found',
      code: 'shot_not_found',
    });
    const state = {
      ...makeState(shot),
      editFormData: {
        clubType: 'non_driver',
        lieBefore: 'fairway',
        result: 'green',
        distanceToHoleBefore: '150',
        distanceUnitBefore: 'yards',
        distanceToHoleAfter: '20',
        distanceUnitAfter: 'feet',
        missDirection: null,
        puttBreak: null,
        puttSlope: null,
        isPenalty: false,
        penaltyType: null,
        puttMissTags: [],
        approachMissDirection: null,
        approachMissLieType: undefined,
      },
    } as ShotTrackingState;

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useEditShotModal({
        state,
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      } as never).handleSaveEditedShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_COMPLETE' }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'RECONCILE_MISSING_SHOT' }));
    expect(onAutoSave).toHaveBeenCalledTimes(1);
  });

  it('keeps the local shot intact when the server could not verify it', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    actionMocks.updateShot.mockResolvedValueOnce({
      success: false,
      error: 'Failed to verify shot. Please try again.',
    });
    const state = {
      ...makeState(shot),
      editFormData: {
        clubType: 'driver', lieBefore: 'tee', result: 'fairway',
        distanceToHoleBefore: '400', distanceUnitBefore: 'yards',
        distanceToHoleAfter: '150', distanceUnitAfter: 'yards',
        missDirection: null, puttBreak: null, puttSlope: null,
        isPenalty: false, penaltyType: null, puttMissTags: [],
        approachMissDirection: null, approachMissLieType: undefined,
      },
    } as ShotTrackingState;

    const { result } = renderHook(() => useEditSaveHandler(state, dispatch));

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: 'EDIT_SAVE_ERROR',
      payload: 'Failed to verify shot. Please try again.',
    });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'RECONCILE_MISSING_SHOT' }));
  });

  it('clears the parent completed-hole slot when deleting the final holed shot', async () => {
    const shot: ShotRecord = { ...makeShot(), result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet' };
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onHoleStatsUpdate = vi.fn();
    const onAutoSave = vi.fn().mockResolvedValue(undefined);
    actionMocks.deleteShot.mockResolvedValueOnce({ success: true, data: undefined });

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useEditShotModal({
        state: makeState(shot),
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onHoleStatsUpdate,
        onAutoSave,
        shotMutationInFlightRef,
      }).handleDeleteShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(onHoleStatsUpdate).toHaveBeenCalledWith(0, null);
    expect(onAutoSave).toHaveBeenCalledWith([], 0);
  });

  it('applies a Delete the user asked for and persists it through the snapshot path when the id is stale (B1 regression)', async () => {
    // Unlike Edit, Delete's intent IS removal, so reconciling to "shot gone"
    // on shot_not_found is correct here — but it must still reach the server
    // through a full snapshot save, not stop at the local dispatch.
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockResolvedValue(undefined);
    actionMocks.deleteShot.mockResolvedValueOnce({
      success: false,
      error: 'Shot not found',
      code: 'shot_not_found',
    });

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useEditShotModal({
        state: makeState(shot),
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      }).handleDeleteShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith({ type: 'DELETE_COMPLETE', payload: { newHistory: [] } });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_ERROR' }));
    expect(onAutoSave).toHaveBeenCalledWith([], 0);
  });

  it('applies an Undo the user asked for and persists it through the snapshot path when the id is stale (B1 regression)', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockResolvedValue(undefined);
    actionMocks.deleteShot.mockResolvedValueOnce({
      success: false,
      error: 'Shot not found',
      code: 'shot_not_found',
    });

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useUndoManager({
        state: makeState(shot),
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      }).handleUndoLastShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith({ type: 'UNDO_COMPLETE', payload: { newHistory: [] } });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_FAIL' }));
    expect(onAutoSave).toHaveBeenCalledWith([], 0);
  });

  // Continue Round's `onAutoSave` (`handleAutoSave`) now AWAITS its server
  // save and rethrows an unhandled failure so `useShotStateMachine`'s own
  // circuit breaker can retry it (B3). That rejection now reaches these
  // handlers too, since they also `await onAutoSaveRef.current(...)`. The
  // local mutation and its synchronous device snapshot both already
  // succeeded by that point — only the background network save failed, and
  // the state machine is already tracking and retrying it. Treating that as
  // a FAILED mutation here would be wrong: it would reopen/error a shot edit
  // that the player already completed successfully.
  it('does not surface a background autosave rejection as a failed Edit (B3 x B1)', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockRejectedValue(new Error('Auto-save server error: retry'));
    actionMocks.updateShot.mockResolvedValueOnce({ success: true, data: undefined });
    const state = {
      ...makeState(shot),
      editFormData: {
        clubType: 'driver', lieBefore: 'tee', result: 'fairway',
        distanceToHoleBefore: '400', distanceUnitBefore: 'yards',
        distanceToHoleAfter: '150', distanceUnitAfter: 'yards',
        missDirection: null, puttBreak: null, puttSlope: null,
        isPenalty: false, penaltyType: null, puttMissTags: [],
        approachMissDirection: null, approachMissLieType: undefined,
      },
    } as ShotTrackingState;

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useEditShotModal({
        state,
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      } as never).handleSaveEditedShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_COMPLETE' }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_ERROR' }));
  });

  it('does not surface a background autosave rejection as a failed Delete (B3 x B1)', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockRejectedValue(new Error('Auto-save server error: retry'));
    actionMocks.deleteShot.mockResolvedValueOnce({ success: true, data: undefined });

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useEditShotModal({
        state: makeState(shot),
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      }).handleDeleteShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith({ type: 'DELETE_COMPLETE', payload: { newHistory: [] } });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_ERROR' }));
  });

  it('does not surface a background autosave rejection as a failed Undo (B3 x B1)', async () => {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockRejectedValue(new Error('Auto-save server error: retry'));
    actionMocks.deleteShot.mockResolvedValueOnce({ success: true, data: undefined });

    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      return useUndoManager({
        state: makeState(shot),
        dispatch,
        currentHole: {} as RoundHole,
        currentHoleIndex: 0,
        calculateHoleStats: vi.fn(),
        onAutoSave,
        shotMutationInFlightRef,
      }).handleUndoLastShot;
    });

    await act(async () => {
      await result.current();
    });

    expect(dispatch).toHaveBeenCalledWith({ type: 'UNDO_COMPLETE', payload: { newHistory: [] } });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_FAIL' }));
  });
});

// RND-C8: a saved shot used to need the server before the phone would change it.
describe('changing a saved shot with no signal', () => {
  const EDIT_FORM = {
    clubType: 'driver', lieBefore: 'tee', result: 'fairway',
    distanceToHoleBefore: '380', distanceUnitBefore: 'yards',
    distanceToHoleAfter: '150', distanceUnitAfter: 'yards',
    missDirection: null, puttBreak: null, puttSlope: null,
    isPenalty: false, penaltyType: null, puttMissTags: [],
    approachMissDirection: null, approachMissLieType: undefined,
  };

  function setup() {
    const shot = makeShot();
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const onAutoSave = vi.fn().mockResolvedValue(undefined);
    const state = { ...makeState(shot), editFormData: EDIT_FORM } as ShotTrackingState;
    const { result } = renderHook(() => {
      const shotMutationInFlightRef = useRef(false);
      const params = {
        state, dispatch, currentHole: {} as RoundHole, currentHoleIndex: 0,
        calculateHoleStats: vi.fn(), onAutoSave, shotMutationInFlightRef,
      };
      return { undo: useUndoManager(params).handleUndoLastShot, ...useEditShotModal(params) };
    });
    return { result, dispatch, onAutoSave };
  }

  beforeEach(() => {
    actionMocks.deleteShot.mockReset();
    actionMocks.updateShot.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('undoes the shot on the phone and queues a full save', async () => {
    actionMocks.deleteShot.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { result, dispatch, onAutoSave } = setup();
    await act(async () => { await result.current.undo(); });
    expect(dispatch).toHaveBeenCalledWith({ type: 'UNDO_COMPLETE', payload: { newHistory: [] } });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_FAIL' }));
    expect(onAutoSave).toHaveBeenCalledWith([], 0);
  });

  it('applies the edit on the phone and queues a full save', async () => {
    actionMocks.updateShot.mockRejectedValueOnce(new TypeError('Load failed'));
    const { result, dispatch, onAutoSave } = setup();
    await act(async () => { await result.current.handleSaveEditedShot(); });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'EDIT_SAVE_ERROR' }));
    expect(onAutoSave).toHaveBeenCalledWith([expect.objectContaining({ id: SHOT_ID, distanceToHoleBefore: 380 })], 0);
  });

  it('deletes the shot on the phone and queues a full save', async () => {
    actionMocks.deleteShot.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { result, dispatch, onAutoSave } = setup();
    await act(async () => { await result.current.handleDeleteShot(); });
    expect(dispatch).toHaveBeenCalledWith({ type: 'DELETE_COMPLETE', payload: { newHistory: [] } });
    expect(onAutoSave).toHaveBeenCalledWith([], 0);
  });

  it('goes ahead when the player is signed out: the round is kept on the phone', async () => {
    actionMocks.deleteShot.mockResolvedValueOnce({ success: false, error: 'You must be signed in to delete shots' });
    const { result, dispatch } = setup();
    await act(async () => { await result.current.undo(); });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_COMPLETE' }));
  });

  it('does not ask the server at all when the phone knows it is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { result, dispatch } = setup();
    await act(async () => { await result.current.undo(); });
    expect(actionMocks.deleteShot).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_COMPLETE' }));
  });

  it('stops waiting on a request that never answers', async () => {
    vi.useFakeTimers();
    actionMocks.deleteShot.mockReturnValueOnce(new Promise(() => undefined));
    const { result, dispatch } = setup();
    await act(async () => {
      const undo = result.current.undo();
      await vi.advanceTimersByTimeAsync(3000);
      await undo;
    });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'UNDO_COMPLETE' }));
  });
});

describe('the kind of shot is saved with a changed start', () => {
  const NEXT_ID = '22222222-2222-4222-8222-222222222222';
  const PUTT_ID = '33333333-3333-4333-8333-333333333333';
  const hole = (): ShotRecord[] => [
    makeShot(),
    { ...makeShot(), id: SHOT_ID.replace(/1/g, '4'), shotNumber: 2, shotType: 'approach', clubType: 'non_driver', lieBefore: 'fairway', distanceToHoleBefore: 150, result: 'rough', distanceToHoleAfter: 60, shotDistance: 90 },
    { ...makeShot(), id: NEXT_ID, shotNumber: 3, shotType: 'approach', clubType: 'non_driver', lieBefore: 'rough', distanceToHoleBefore: 60, result: 'green', distanceToHoleAfter: 6, distanceUnitAfter: 'feet', shotDistance: 58 },
    { ...makeShot(), id: PUTT_ID, shotNumber: 4, shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 6, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 2, puttDistanceFeet: 6 },
  ];

  /** Opens `shotNumber` in the edit sheet with `change` typed in, saves it, and returns what was sent and kept. */
  async function save(shotNumber: number, change: Record<string, unknown>, shotHistory = hole(), insertingShot = false) {
    actionMocks.updateShot.mockReset();
    actionMocks.updateShot.mockResolvedValue({ success: true, data: undefined });
    const shot = insertingShot ? { ...shotHistory[shotNumber - 1]!, id: undefined, missDirection: undefined } : shotHistory[shotNumber - 1]!;
    const state = {
      shotHistory,
      insertingShot,
      editingShot: shot,
      editFormData: {
        clubType: shot.clubType, lieBefore: shot.lieBefore, result: shot.result,
        distanceToHoleBefore: String(shot.distanceToHoleBefore), distanceUnitBefore: shot.distanceUnitBefore,
        distanceToHoleAfter: String(shot.distanceToHoleAfter), distanceUnitAfter: shot.distanceUnitAfter,
        missDirection: null, puttBreak: null, puttSlope: null, isPenalty: false, penaltyType: null, puttMissTags: [],
        approachMissDirection: null, approachMissLieType: undefined, ...change,
      },
    } as unknown as ShotTrackingState;
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    const { result } = renderHook(() => useEditSaveHandler(state, dispatch));
    await act(async () => { await result.current(); });
    const sent = Object.fromEntries(actionMocks.updateShot.mock.calls.map(([id, data]) => [id, data]));
    const done = dispatch.mock.calls.map(([a]) => a).find((a) => a.type === 'EDIT_SAVE_COMPLETE');
    return { sent, kept: (done as { payload: { updatedHistory: ShotRecord[] } }).payload.updatedHistory };
  }

  it('sends the next shot as around the green when the shot before it is corrected to finish inside 50 yards', async () => {
    const { sent, kept } = await save(2, { distanceToHoleAfter: '30' });
    expect(sent[NEXT_ID]).toMatchObject({ shot_type: 'around_green', distance_to_hole_before: 30 });
    expect(kept[2]).toMatchObject({ shotType: 'around_green', distanceToHoleBefore: 30 });
  });

  it('sends the changed shot itself as around the green when its own start is corrected to inside 50 yards', async () => {
    const { sent, kept } = await save(3, { distanceToHoleBefore: '30' });
    expect(sent[NEXT_ID]).toMatchObject({ shot_type: 'around_green', distance_to_hole_before: 30 });
    expect(kept[2]).toMatchObject({ shotType: 'around_green' });
  });

  it('sends a putt that was really a chip as one, without its putt details', async () => {
    const { sent, kept } = await save(4, { lieBefore: 'rough', distanceToHoleBefore: '10', distanceUnitBefore: 'yards', puttBreak: 'straight' });
    expect(sent[PUTT_ID]).toMatchObject({ shot_type: 'around_green', club_type: 'non_driver', putt_distance_feet: null, putt_made: null, putt_break: null, putt_miss_tags: null });
    expect(kept[3]).toMatchObject({ shotType: 'around_green' });
  });

  it('sends the same kind of shot when only its finish changed', async () => {
    const { sent } = await save(3, { distanceToHoleAfter: '8' });
    expect(sent[NEXT_ID]).toMatchObject({ shot_type: 'approach' });
    expect(sent[PUTT_ID]).toMatchObject({ shot_type: 'putting', putt_distance_feet: 8 });
  });

  it('sends a replayed tee shot as a tee shot when the hole now starts with its penalty', async () => {
    const [tee, , next, putt] = hole();
    const afterDelete: ShotRecord[] = [
      { ...tee!, id: SHOT_ID.replace(/1/g, '5'), shotNumber: 1, shotType: 'penalty', isPenalty: true, penaltyType: 'ob', result: 'penalty', distanceToHoleAfter: 400, shotDistance: 0 },
      { ...tee!, shotNumber: 2, distanceToHoleAfter: 60, shotDistance: 340 },
      next!, putt!,
    ];

    const { sent, kept } = await save(2, { distanceToHoleBefore: '390' }, afterDelete);

    expect(sent[SHOT_ID]).toMatchObject({ shot_type: 'tee', distance_to_hole_before: 390 });
    expect(kept.filter((s) => s.shotType === 'penalty')).toHaveLength(1);
  });

  describe('Undo keeps a shot the player entered when the edit sheet makes it look like the Penalty tap wrote it', () => {
    const entered = (shot: Partial<ShotRecord>): ShotRecord => ({ ...makeShot(), id: undefined, shotType: 'approach', clubType: 'non_driver', ...shot });
    const penalty = (type: 'water' | 'ob', at: Partial<ShotRecord>): ShotRecord =>
      entered({ shotType: 'penalty', result: 'penalty', shotDistance: 0, isPenalty: true, penaltyType: type, ...at });

    it('after the shot behind a water penalty is moved to the rough', async () => {
      const rows = [
        entered({ shotNumber: 1, shotType: 'tee', result: 'other', distanceToHoleAfter: 180, shotDistance: 220 }),
        penalty('water', { shotNumber: 2, lieBefore: 'other', distanceToHoleBefore: 180, distanceToHoleAfter: 180 }),
        entered({ shotNumber: 3, lieBefore: 'other', distanceToHoleBefore: 180, result: 'fairway', distanceToHoleAfter: 60, shotDistance: 120 }),
      ];
      const { kept } = await save(3, { lieBefore: 'rough' }, rows);
      expect(kept[1]).toMatchObject({ lieBefore: 'rough', strokeAdded: false });
      expect(endsWithErrantStrokePair(kept.slice(0, 2))).toBe(false);
    });

    it('after the shot before an out-of-bounds penalty is changed to one that went nowhere', async () => {
      const rows = [
        entered({ shotNumber: 1, shotType: 'tee', result: 'other', distanceToHoleAfter: 180, shotDistance: 220 }),
        penalty('ob', { shotNumber: 2, lieBefore: 'tee', distanceToHoleBefore: 400, distanceToHoleAfter: 400 }),
      ];
      const { kept } = await save(1, { distanceToHoleAfter: '400' }, rows);
      expect(kept[0]).toMatchObject({ result: 'other', shotDistance: 0 });
      expect(endsWithErrantStrokePair(kept)).toBe(false);
    });

    it('after a forgotten shot is put in before it, and still lifts a pair the tap wrote', async () => {
      const tee = entered({ shotNumber: 1, shotType: 'tee', result: 'fairway', distanceToHoleAfter: 200, shotDistance: 200 });
      const forgotten = { result: 'fairway', distanceToHoleAfter: '180' };
      const own = [
        tee,
        entered({ shotNumber: 2, lieBefore: 'fairway', distanceToHoleBefore: 200, result: 'other', distanceToHoleAfter: 180, shotDistance: 20 }),
        penalty('ob', { shotNumber: 3, lieBefore: 'fairway', distanceToHoleBefore: 200, distanceToHoleAfter: 200 }),
      ];
      const { kept } = await save(2, forgotten, own, true);
      expect(kept[2]).toMatchObject({ distanceToHoleBefore: 180, distanceToHoleAfter: 180, shotDistance: 0 });
      expect(endsWithErrantStrokePair(kept)).toBe(false);

      const tapped = [
        tee,
        entered({ shotNumber: 2, lieBefore: 'fairway', distanceToHoleBefore: 200, result: 'fairway', distanceToHoleAfter: 150, shotDistance: 50 }),
        entered({ shotNumber: 3, lieBefore: 'fairway', distanceToHoleBefore: 150, result: 'other', distanceToHoleAfter: 150, shotDistance: 0 }),
        penalty('ob', { shotNumber: 4, lieBefore: 'fairway', distanceToHoleBefore: 150, distanceToHoleAfter: 150 }),
        entered({ shotNumber: 5, lieBefore: 'fairway', distanceToHoleBefore: 150, result: 'green', distanceToHoleAfter: 5, shotDistance: 145 }),
      ];
      const { kept: after } = await save(2, forgotten, tapped, true);
      expect(after).toHaveLength(6);
      expect(endsWithErrantStrokePair(after.slice(0, 5))).toBe(true);
    });

    it('after an earlier shot is deleted and the ones behind it move', async () => {
      const rows = [
        entered({ shotNumber: 1, shotType: 'tee', result: 'fairway', distanceToHoleAfter: 180, shotDistance: 220 }),
        entered({ shotNumber: 2, lieBefore: 'fairway', distanceToHoleBefore: 180, result: 'fairway', distanceToHoleAfter: 160, shotDistance: 20 }),
        entered({ shotNumber: 3, lieBefore: 'fairway', distanceToHoleBefore: 160, result: 'other', distanceToHoleAfter: 180, shotDistance: 0 }),
        penalty('ob', { shotNumber: 4, lieBefore: 'fairway', distanceToHoleBefore: 160, distanceToHoleAfter: 160 }),
      ];
      const dispatch = vi.fn<React.Dispatch<ShotAction>>();
      const { result } = renderHook(() => useDeleteHandlers({ shotHistory: rows, editingShot: rows[1] } as unknown as ShotTrackingState, dispatch));
      await act(async () => { await result.current.deleteFromEditor(); });
      const done = dispatch.mock.calls.map(([a]) => a).find((a) => a.type === 'DELETE_COMPLETE');
      const kept = (done as { payload: { newHistory: ShotRecord[] } }).payload.newHistory;
      expect(kept[1]).toMatchObject({ distanceToHoleBefore: 180, distanceToHoleAfter: 180, shotDistance: 0 });
      expect(endsWithErrantStrokePair(kept)).toBe(false);
    });
  });
});

describe('undo of a Penalty tap that wrote an errant stroke', () => {
  const PENALTY_ID = '22222222-2222-4222-8222-222222222222';
  const ERRANT_ID = '33333333-3333-4333-8333-333333333333';

  function fairwayDrive(): ShotRecord {
    return makeShot();
  }
  function errantFromFairway(): ShotRecord {
    return {
      id: ERRANT_ID,
      shotNumber: 2,
      shotType: 'approach',
      clubType: 'non_driver',
      lieBefore: 'fairway',
      result: 'other',
      distanceToHoleBefore: 150,
      distanceUnitBefore: 'yards',
      distanceToHoleAfter: 150,
      distanceUnitAfter: 'yards',
      shotDistance: 0,
      isPenalty: false,
    };
  }
  function obPenaltyFromFairway(): ShotRecord {
    return {
      id: PENALTY_ID,
      shotNumber: 3,
      shotType: 'penalty',
      clubType: 'non_driver',
      lieBefore: 'fairway',
      result: 'penalty',
      distanceToHoleBefore: 150,
      distanceUnitBefore: 'yards',
      distanceToHoleAfter: 150,
      distanceUnitAfter: 'yards',
      shotDistance: 0,
      isPenalty: true,
      penaltyType: 'ob',
    };
  }

  it('lifts both rows — penalty first — and restores the fairway position', async () => {
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    actionMocks.deleteShot.mockReset();
    actionMocks.deleteShot.mockResolvedValue({ success: true, data: undefined });
    const state = { shotHistory: [fairwayDrive(), errantFromFairway(), obPenaltyFromFairway()] } as ShotTrackingState;
    const { result } = renderHook(() => useDeleteHandlers(state, dispatch));

    await act(async () => {
      await result.current.undo();
    });

    expect(actionMocks.deleteShot.mock.calls.map((c) => c[0])).toEqual([PENALTY_ID, ERRANT_ID]);
    const complete = dispatch.mock.calls.find(([a]) => a.type === 'UNDO_COMPLETE')?.[0];
    expect(complete).toBeDefined();
    if (complete?.type === 'UNDO_COMPLETE') {
      expect(complete.payload.newHistory.map((s) => s.id)).toEqual([SHOT_ID]);
    }
  });

  it('lifts only the penalty when the "other" shot was entered by the player', async () => {
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    actionMocks.deleteShot.mockReset();
    actionMocks.deleteShot.mockResolvedValue({ success: true, data: undefined });
    // A player-entered OB drive carries where the ball actually went.
    const entered: ShotRecord = { ...errantFromFairway(), distanceToHoleAfter: 20, shotDistance: 130 };
    const state = { shotHistory: [fairwayDrive(), entered, obPenaltyFromFairway()] } as ShotTrackingState;
    const { result } = renderHook(() => useDeleteHandlers(state, dispatch));

    await act(async () => {
      await result.current.undo();
    });

    expect(actionMocks.deleteShot.mock.calls.map((c) => c[0])).toEqual([PENALTY_ID]);
    const complete = dispatch.mock.calls.find(([a]) => a.type === 'UNDO_COMPLETE')?.[0];
    if (complete?.type === 'UNDO_COMPLETE') {
      expect(complete.payload.newHistory.map((s) => s.id)).toEqual([SHOT_ID, ERRANT_ID]);
    }
  });

  it('keeps the errant stroke on the card when the penalty delete fails', async () => {
    const dispatch = vi.fn<React.Dispatch<ShotAction>>();
    actionMocks.deleteShot.mockReset();
    actionMocks.deleteShot.mockResolvedValueOnce({ success: false, code: 'network' });
    const state = { shotHistory: [fairwayDrive(), errantFromFairway(), obPenaltyFromFairway()] } as ShotTrackingState;
    const { result } = renderHook(() => useDeleteHandlers(state, dispatch));

    await act(async () => {
      await result.current.undo();
    });

    expect(actionMocks.deleteShot).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls.some(([a]) => a.type === 'UNDO_FAIL')).toBe(true);
    expect(dispatch.mock.calls.some(([a]) => a.type === 'UNDO_COMPLETE')).toBe(false);
  });
});
