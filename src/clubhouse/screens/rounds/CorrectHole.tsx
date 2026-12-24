'use client';

import { useCallback, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flag, FlagTriangleRight, Pencil, TriangleAlert, Undo2 } from 'lucide-react';
import { correctPostedHole, loadHoleForCorrection } from '@/app/golf/actions/round-correction';
import { useDistanceUnits } from '@/hooks/golf/use-distance-units';
import { useEditShotModal } from '@/hooks/golf/use-edit-shot-modal';
import { computeInitialState, shotReducer, type EditFormData } from '@/hooks/golf/use-shot-state-machine';
import { addMissedPenalty, penaltyFits, type MissedPenaltyType } from '@/lib/golf/round-correction/missed-penalty';
import { keepSavedBreaks } from '@/lib/golf/round-correction/saved-breaks';
import type { CorrectableHole } from '@/lib/golf/round-correction/types';
import type { ShotRecord } from '@/lib/types/golf';
import { deriveHoleCounts } from '@/lib/golf/round-entry-validation';
import { calculateHoleStats } from '@/lib/utils/shot-helpers';
import { friendlyReason, useAction } from '../../lib/use-action';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { SkelLine } from '../../ui/States';
import { PENALTY_OPTIONS, shotLine, shotTitle } from './track/labels';
import { lieClass } from './track/parts';
import { Choice, Choices, EditShotSheet } from './track/sheets';

const NOT_LOADED = 'The hole didn’t load';

/** The last shot on the card has to go in, or the hole has no score to save. */
const isPlayedOut = (shots: readonly ShotRecord[]) => shots[shots.length - 1]?.result === 'hole';

/**
 * RND-C18: "Correct this hole" on the player's own posted round, and the sheet behind it: the hole's shots as they were
 * posted, each one to change, delete or put a forgotten shot in front of, and a penalty that was missed. A practice round
 * changes on Save; one that counts in a qualifier or a tournament goes to the coach, and its score waits for the yes.
 *
 * Changes stay in the sheet if it is closed and opened again, until they are saved or put back.
 */
export function CorrectHole({ roundId, hole, waits }: { roundId: string; hole: number; waits: boolean }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<CorrectableHole | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadHoleForCorrection({ roundId, holeNumber: hole }).catch(() => ({ success: false as const, error: NOT_LOADED }));
    setLoading(false);
    if (res.success) {
      setLoaded(res.hole);
      setFailed(null);
    } else setFailed(res.error);
  }, [roundId, hole]);

  const close = () => setOpen(false);
  return (
    <>
      <div className="ch-rv-fix">
        <Button
          data-ctl="CTL-P011-209"
          size="sm"
          variant="ghost"
          leftIcon={Pencil}
          onClick={() => {
            setOpen(true);
            if (!loaded && !loading) void load();
          }}
        >
          Correct this hole
        </Button>
      </div>
      {loaded ? (
        <CorrectionSheet
          roundId={roundId}
          hole={loaded}
          waits={waits}
          open={open}
          onClose={close}
          onSaved={() => {
            close();
            setLoaded(null);
          }}
          onReload={() => {
            setLoaded(null);
            void load();
          }}
        />
      ) : (
        <Modal open={open} onClose={close} title={`Correct hole ${hole}`} icon={Flag} code="CH-11525">
          {failed && !loading ? (
            <InlineNotice code="CH-11225" title={NOT_LOADED} body={failed === NOT_LOADED ? 'Nothing on the round has changed.' : `${failed}.`} onRetry={() => void load()} />
          ) : (
            <div data-ch-code="CH-11415" role="status" aria-label={`Loading hole ${hole}`}>
              <SkelLine line={24} bar={14} width="82%" />
              <SkelLine line={24} bar={14} width="68%" />
              <SkelLine line={24} bar={14} width="74%" />
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

function CorrectionSheet({ roundId, hole, waits, open, onClose, onSaved, onReload }: { roundId: string; hole: CorrectableHole; waits: boolean; open: boolean; onClose: () => void; onSaved: () => void; onReload: () => void }) {
  const router = useRouter();
  const { distancePref } = useDistanceUnits();
  const roundHole = { number: hole.number, par: hole.par, yardage: hole.yardage ?? 0, score: null };
  const [state, dispatch] = useReducer(shotReducer, null, () => computeInitialState(hole.shots, hole.shots.length + 1, roundHole.yardage));
  const shotMutationInFlightRef = useRef(false);
  // The posted shots come without row ids, so these handlers change the sheet's own copy and write nothing.
  const edit = useEditShotModal({ state, dispatch, currentHole: roundHole, currentHoleIndex: hole.number - 1, calculateHoleStats, shotMutationInFlightRef });
  const [penalty, setPenalty] = useState(false);
  // Another device corrected the hole after this sheet opened: these shots can't be saved over it.
  const [stale, setStale] = useState(false);

  const shots = state.shotHistory;
  const before = hole.score;
  const after = deriveHoleCounts(shots).score;
  // Posted with fewer shots than strokes: the score is counted from the shots once this saves, so it can't drop for a shot
  // that was never saved. The database holds the same line.
  const saved = deriveHoleCounts(hole.shots).score;
  const missing = saved < before ? Math.max(0, before - after) : 0;
  const changed = JSON.stringify(shots) !== JSON.stringify(hole.shots);
  const playedOut = isPlayedOut(shots);

  const save = useAction(
    'rounds.review.correctHole',
    async () => {
      const res = await correctPostedHole({ roundId, holeNumber: hole.number, shots: keepSavedBreaks(hole.shots, shots), seen: hole.seen });
      if (res.success) {
        onSaved();
        // Rounds, Stats and the qualifier pages held from before still show the old score (A21).
        invalidatePrefetchTabs();
        router.refresh();
        return { success: true, data: res.status };
      }
      if (!res.changed) return { success: false, error: res.error };
      setStale(true);
      return { success: false, error: res.error, data: 'changed' as const };
    },
    {
      done: waits ? `Hole ${hole.number} sent to your coach` : `Hole ${hole.number} corrected`,
      failed: 'Couldn’t correct the hole',
      hint: 'Your changes are still in the sheet, and the round is unchanged. Try again.',
      code: 'CH-11024',
    },
    // The database decides who answers, so the words follow what it did; a refusal's own reason is said over the hint.
    (result, c) => (result.success ? { ...c, done: result.data === 'waiting' ? `Hole ${hole.number} sent to your coach` : `Hole ${hole.number} corrected` } : { ...c, hint: friendlyReason(result.error) ?? c.hint, ...(result.data === 'changed' ? { retry: false as const } : {}) }),
  );

  const editOpen = !!(state.showEditModal && state.editingShot && state.editFormData);
  // The edit sheet keeps drawing its shot while it closes.
  const [lastEdit, setLastEdit] = useState<{ shot: ShotRecord; form: EditFormData; inserting: boolean } | null>(null);
  if (editOpen && (lastEdit?.shot !== state.editingShot || lastEdit?.form !== state.editFormData)) {
    setLastEdit({ shot: state.editingShot!, form: state.editFormData!, inserting: state.insertingShot });
  }

  return (
    <>
      <Modal
        open={open && !editOpen && !penalty}
        onClose={save.pending ? () => {} : onClose}
        busy={save.pending}
        title={`Correct hole ${hole.number}`}
        description={waits ? 'This round counts in an event, so your coach has to agree before the score changes.' : 'Fix what was entered wrong. Your score and stats change when you save.'}
        icon={Flag}
        code="CH-11525"
        footer={
          <>
            <Button data-ctl="CTL-P011-210" variant="ghost" disabled={save.pending} onClick={onClose}>
              Cancel
            </Button>
            {stale ? (
              <Button
                data-ctl="CTL-P011-225"
                variant="primary"
                onClick={() => {
                  onReload();
                  router.refresh();
                }}
              >
                Open the newest
              </Button>
            ) : (
              <Button data-ctl="CTL-P011-211" variant="primary" busy={save.pending} disabled={!changed || !playedOut || missing > 0} onClick={() => void save.run()}>
                {save.pending ? 'Saving…' : waits ? 'Send to coach' : 'Save correction'}
              </Button>
            )}
          </>
        }
      >
        <ol className="ch-rt-rs-list">
          {shots.map((s) => (
            <li key={s.shotNumber}>
              <button data-ctl="CTL-P011-212" type="button" className="ch-rt-rs" disabled={save.pending} aria-label={`Change shot ${s.shotNumber}: ${shotTitle(s)}, ${shotLine(s, distancePref)}`} onClick={() => edit.handleEditShot(s)}>
                <span className={`ch-rt-rs__n ${lieClass(s)}`} aria-hidden="true">
                  {s.isPenalty ? 'P' : s.shotNumber}
                </span>
                <span className="ch-rt-rs__b">
                  <b>{shotTitle(s)}</b>
                  <span>{shotLine(s, distancePref)}</span>
                </span>
                <Icon icon={Pencil} size={14} />
              </button>
            </li>
          ))}
        </ol>
        <div className="ch-rv-fix__more">
          <Button data-ctl="CTL-P011-213" size="sm" variant="secondary" leftIcon={FlagTriangleRight} disabled={save.pending} onClick={() => setPenalty(true)}>
            Add a missed penalty
          </Button>
          {changed && (
            <Button
              data-ctl="CTL-P011-214"
              size="sm"
              variant="ghost"
              leftIcon={Undo2}
              disabled={save.pending}
              onClick={() => dispatch({ type: 'EDIT_SAVE_COMPLETE', payload: { updatedHistory: hole.shots } })}
            >
              Put it back as posted
            </Button>
          )}
        </div>
        {stale ? (
          <p className="ch-rt-note is-warn" role="status" data-ch-code="CH-11949">
            <Icon icon={TriangleAlert} size={16} />
            <span>This hole was changed somewhere else after you opened it. Open the newest version and make your change again.</span>
          </p>
        ) : changed && !playedOut ? (
          <p className="ch-rt-note is-warn" role="status" data-ch-code="CH-11943">
            <Icon icon={TriangleAlert} size={16} />
            <span>The last shot has to go in the hole before you can save.</span>
          </p>
        ) : missing > 0 ? (
          <p className="ch-rt-note is-warn" role="status" data-ch-code="CH-11947">
            <Icon icon={TriangleAlert} size={16} />
            <span>
              You posted {before} on this hole, but {before - missing === 1 ? 'only 1 stroke is' : `only ${before - missing} strokes are`} on this list. Add the missing {missing === 1 ? 'one' : missing} before you save.
            </span>
          </p>
        ) : (
          changed && (
            <p className="ch-rv-fix__score" role="status">
              Score on this hole: <b className="ch-num">{before}</b> to <b className="ch-num">{after}</b>
            </p>
          )
        )}
      </Modal>
      <MissedPenaltySheet
        open={open && penalty}
        shots={shots}
        line={(s) => shotLine(s, distancePref)}
        onClose={() => setPenalty(false)}
        onAdd={(index, type) => {
          const next = addMissedPenalty(shots, index, type);
          if (next) dispatch({ type: 'EDIT_SAVE_COMPLETE', payload: { updatedHistory: next } });
          setPenalty(false);
        }}
      />
      {lastEdit && (
        <EditShotSheet
          open={open && editOpen}
          inserting={lastEdit.inserting}
          shot={lastEdit.shot}
          form={lastEdit.form}
          hole={{ holeNumber: hole.number, par: hole.par, yardage: roundHole.yardage }}
          shots={shots}
          showDeleteConfirm={state.showDeleteConfirm}
          saving={state.editSaving}
          error={state.editError}
          dispatch={dispatch}
          onClose={edit.handleCloseEditModal}
          onSave={edit.handleSaveEditedShot}
          onDelete={edit.handleDeleteShot}
          onInsertBefore={edit.handleInsertBefore}
        />
      )}
    </>
  );
}

/** A penalty the player forgot: which one, then which shot it came from. The rows are built by `addMissedPenalty`. */
function MissedPenaltySheet({ open, shots, line, onClose, onAdd }: { open: boolean; shots: ShotRecord[]; line: (s: ShotRecord) => string; onClose: () => void; onAdd: (index: number, type: MissedPenaltyType) => void }) {
  const [type, setType] = useState<MissedPenaltyType | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const fits = type ? shots.flatMap((s, i) => (penaltyFits(shots, i, type) ? [{ s, i }] : [])) : [];
  const picked = index != null && fits.some((f) => f.i === index) ? index : null;
  const reset = () => {
    setType(null);
    setIndex(null);
  };
  const close = () => {
    reset();
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title="Add a missed penalty"
      icon={FlagTriangleRight}
      code="CH-11526"
      footer={
        <>
          <Button data-ctl="CTL-P011-215" variant="ghost" onClick={close}>
            Back
          </Button>
          <Button
            data-ctl="CTL-P011-216"
            variant="primary"
            disabled={!type || picked == null}
            onClick={() => {
              if (!type || picked == null) return;
              onAdd(picked, type);
              reset();
            }}
          >
            Add penalty
          </Button>
        </>
      }
    >
      <Choices label="Penalty">
        {PENALTY_OPTIONS.map(([value, title]) => (
          <Choice key={value} checked={type === value} title={title} onPick={() => setType(value)} />
        ))}
      </Choices>
      {type &&
        (fits.length === 0 ? (
          <p className="ch-rt-note is-warn" role="status" data-ch-code="CH-11944">
            <Icon icon={TriangleAlert} size={16} />
            <span>No shot on this hole can have that penalty.</span>
          </p>
        ) : (
          <Choices label="Which shot">
            <p className="ch-rt-opts__k">Which shot</p>
            {fits.map(({ s, i }) => (
              <Choice key={i} checked={picked === i} title={`Shot ${s.shotNumber}: ${shotTitle(s)}`} detail={line(s)} onPick={() => setIndex(i)} />
            ))}
          </Choices>
        ))}
    </Modal>
  );
}
