'use client';

import { useCallback, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronLeft, CircleAlert, FlagTriangleRight, Pencil, Undo2 } from 'lucide-react';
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
import { yardsToDisplay, type DistancePreference } from '@/lib/golf/distance-units';
import { holeLabel } from '../../data/hole-label';
import { chSpringCurve } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { friendlyReason } from '../../lib/use-action';
import { useChPhone } from '../../lib/use-phone';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { ScoreMark } from '../../ui/ScoreMark';
import { SkelLine, Skeleton } from '../../ui/States';
import { SwapFade } from './course-motion';
import { SaveFailed, usePopupSave } from './frame/SaveFailed';
import { HoleDrawing, type DrawnShot } from './HoleDrawing';
import { PENALTY_OPTIONS, scoreName, shotLine, shotTitle } from './track/labels';
import { Choice, Choices, EditShotSheet } from './track/sheets';
import '../../styles/rounds-track.css';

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
  const place = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="ch-rv-fix" ref={place}>
        <Button
          data-ctl="CTL-P011-209"
          size="sm"
          variant="secondary"
          className="ch-ch-key"
          leftIcon={Pencil}
          onClick={() => {
            setOpen(true);
            if (!loaded && !loading) void load();
          }}
        >
          Correct this hole
        </Button>
      </div>
      <CorrectionSheet
        roundId={roundId}
        number={hole}
        hole={loaded}
        failed={loading ? null : failed}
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
        onRetry={() => void load()}
        opener={() => place.current?.querySelector('button') ?? null}
      />
    </>
  );
}

/** The sheet's body while its hole is read. */
function HoleWaiting({ hole }: { hole: number }) {
  return (
    <div className="ch-rv-fix__cols" data-ch-code="CH-11415" role="status" aria-label={`Loading hole ${holeLabel(hole)}`}>
      <div className="ch-rv-fix__stage is-waiting">
        <Skeleton shape="solid" width="100%" height="100%" />
      </div>
      <div className="ch-rv-fix__wait">
        {[82, 68, 74, 60, 78].map((w) => (
          <div key={w}>
            <Skeleton width={32} height={32} radius={16} />
            <SkelLine line={20} bar={14} width={`${w}%`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The hole before it is read: the sheet opens on this and keeps standing as the real one arrives. */
const unread = (number: number): CorrectableHole => ({ number, par: 4, yardage: null, score: 0, shots: [], seen: { shotIds: [], corrections: 0 } });

/**
 * A phone sheet whose content grew under the finger (Which shot, once a penalty is picked) rises the rest of the way
 * instead of jumping there. Transform only, on the sheet's own curve; nothing on the desk, where a dialog grows from its
 * middle, and nothing under Reduce Motion or Animations off.
 */
function useSheetGrows(open: boolean, step: string, selector: string) {
  const reduced = useChReducedMotion();
  const phone = useChPhone();
  const was = useRef<{ step: string; height: number } | null>(null);
  useLayoutEffect(() => {
    const panel = open ? document.querySelector<HTMLElement>(`${selector}[open] > .ch-modal__panel`) : null;
    if (!panel) {
      was.current = null;
      return;
    }
    const last = was.current;
    const height = panel.offsetHeight;
    was.current = { step, height };
    // A sheet still on its way up, or under a finger, keeps that movement.
    if (!last || last.step === step || height <= last.height || reduced || !phone || panel.getAnimations?.().some((a) => a.playState === 'running')) return;
    const curve = chSpringCurve('smooth');
    panel.animate?.([{ transform: `translateY(${height - last.height}px)` }, { transform: 'none' }], { duration: curve.ms, easing: curve.linear });
  }, [open, step, selector, reduced, phone]);
}

/** A shot's place on the sheet's drawing: the nearer the flag, the more room, so a chip and two putts stand apart. */
function drawn(shots: readonly ShotRecord[], yardage: number): DrawnShot[] {
  const left = (value: number, unit: 'yards' | 'feet') => (unit === 'feet' ? value / 3 : value);
  const total = yardage || (shots[0] ? left(shots[0].distanceToHoleBefore, shots[0].distanceUnitBefore) : 0);
  if (!total) return [];
  let from = 0;
  return shots.map((s, i) => {
    if (s.isPenalty) return { key: i, from, to: from, penalty: true };
    const to = s.result === 'hole' ? 1 : 1 - Math.sqrt(Math.max(0, Math.min(1, left(s.distanceToHoleAfter, s.distanceUnitAfter) / total)));
    const shot = { key: i, from, to };
    from = to;
    return shot;
  });
}

/** Where a shot finished, as its number's colour: on the green or in, off the fairway, or a penalty. */
const place = (s: ShotRecord) => (s.isPenalty ? 'is-pen' : s.result === 'green' || s.result === 'hole' ? 'is-green' : s.result === 'fairway' ? 'is-fair' : 'is-off');

function Warn({ code, children }: { code: string; children: ReactNode }) {
  return (
    <p className="ch-rv-fix__warn" role="status" data-ch-code={code}>
      <Icon icon={CircleAlert} size={18} />
      <span>{children}</span>
    </p>
  );
}

const yardsWords = (yards: number, pref: DistancePreference) => `${yardsToDisplay(yards, pref)} ${pref === 'meters' ? 'meters' : 'yards'}`;

/** The key just pressed goes away as the hole is read again, so focus goes to the sheet's title, as when it opens. */
const toTitle = () => document.querySelector<HTMLElement>('.ch-rv-fixm[open] .ch-modal__titles h2')?.focus({ preventScroll: true });

/**
 * One sheet from the press to the save: it opens on its loading body and the hole arrives inside it, so it rises once, and it
 * drops with what it held when it closes. `loaded` is null while the hole is read or when that read failed.
 */
function CorrectionSheet({ roundId, number, hole: loaded, failed, waits, open, onClose, onSaved, onReload, onRetry, opener }: { roundId: string; number: number; hole: CorrectableHole | null; failed: string | null; waits: boolean; open: boolean; onClose: () => void; onSaved: () => void; onReload: () => void; onRetry: () => void; /** The key that opened the sheet: focus goes back there, whichever sheet it came through. */ opener: () => HTMLElement | null }) {
  const hole = useMemo(() => loaded ?? unread(number), [loaded, number]);
  const router = useRouter();
  const phone = useChPhone();
  const n = holeLabel(hole.number);
  const { distancePref } = useDistanceUnits();
  const roundHole = { number: hole.number, par: hole.par, yardage: hole.yardage ?? 0, score: null };
  const [state, dispatch] = useReducer(shotReducer, null, () => computeInitialState(hole.shots, hole.shots.length + 1, roundHole.yardage));
  const shotMutationInFlightRef = useRef(false);
  // The posted shots come without row ids, so these handlers change the sheet's own copy and write nothing.
  const edit = useEditShotModal({ state, dispatch, currentHole: roundHole, currentHoleIndex: hole.number - 1, calculateHoleStats, shotMutationInFlightRef });
  const [penalty, setPenalty] = useState(false);
  // Another device corrected the hole after this sheet opened: these shots can't be saved over it.
  const [stale, setStale] = useState(false);

  // The edit sheet keeps drawing its shot while it closes.
  const [lastEdit, setLastEdit] = useState<{ shot: ShotRecord; form: EditFormData; inserting: boolean } | null>(null);
  // Another hole has arrived (the first read, or the newest version): the sheet starts again from its shots.
  const [from, setFrom] = useState(hole);
  if (from !== hole) {
    setFrom(hole);
    setPenalty(false);
    setStale(false);
    setLastEdit(null);
    dispatch({ type: 'EDIT_SAVE_COMPLETE', payload: { updatedHistory: hole.shots } });
    dispatch({ type: 'RESET_FOR_HOLE_CHANGE', payload: { initialShots: hole.shots, initialShotNumber: hole.shots.length + 1, holeYardage: hole.yardage ?? 0 } });
  }

  const shots = state.shotHistory;
  const before = hole.score;
  const after = deriveHoleCounts(shots).score;
  // Posted with fewer shots than strokes: the score is counted from the shots once this saves, so it can't drop for a shot
  // that was never saved. The database holds the same line.
  const saved = deriveHoleCounts(hole.shots).score;
  const missing = saved < before ? Math.max(0, before - after) : 0;
  const changed = !!loaded && JSON.stringify(shots) !== JSON.stringify(hole.shots);
  const playedOut = isPlayedOut(shots);

  const editOpen = !!(state.showEditModal && state.editingShot && state.editFormData);
  const showing = open && !editOpen && !penalty;

  const save = usePopupSave(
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
      done: waits ? `Hole ${n} sent to your coach` : `Hole ${n} corrected`,
      failed: 'Couldn’t correct the hole',
      hint: 'Your changes are still in the sheet, and the round is unchanged. Try again.',
      code: 'CH-11024',
    },
    {
      open: showing,
      // The database decides who answers, so the words follow what it did; a refusal's own reason is said over the hint, and
      // a hole changed somewhere else is the sheet's own warning.
      refine: (result, c, here) =>
        result.success
          ? { ...c, done: result.data === 'waiting' ? `Hole ${n} sent to your coach` : `Hole ${n} corrected` }
          : result.data === 'changed'
            ? { ...c, hint: friendlyReason(result.error) ?? c.hint, retry: false as const, quiet: here }
            : c,
    },
  );

  if (editOpen && (lastEdit?.shot !== state.editingShot || lastEdit?.form !== state.editFormData)) {
    setLastEdit({ shot: state.editingShot!, form: state.editFormData!, inserting: state.insertingShot });
  }

  const warning = stale ? (
    <Warn code="CH-11949">This hole was changed somewhere else after you opened it. Open the newest version and make your change again.</Warn>
  ) : changed && !playedOut ? (
    <Warn code="CH-11943">The last shot has to go in the hole before you can save.</Warn>
  ) : missing > 0 ? (
    <Warn code="CH-11947">
      You posted {before} on this hole, but {before - missing === 1 ? 'only 1 stroke is' : `only ${before - missing} strokes are`} on this list. Add the missing {missing === 1 ? 'one' : missing} before you save.
    </Warn>
  ) : null;
  const settled = changed && playedOut && missing === 0;
  const score = settled ? after : before;

  const body = failed ? 'failed' : loaded ? 'hole' : 'waiting';
  useSheetGrows(showing, body, '.ch-rv-fixm');
  return (
    <>
      <Modal
        open={showing}
        onClose={save.pending ? () => {} : onClose}
        busy={save.pending}
        head="large"
        width={800}
        className="ch-rv-fixm"
        fallbackFocus={opener}
        title={`Correct hole ${n}`}
        description={waits ? 'This round counts in an event, so your coach has to agree before the score changes.' : 'Fix what was entered wrong. Your score and stats change when you save.'}
        code="CH-11525"
        footer={
          failed ? undefined : !loaded ? (
            <>
              <Button data-ctl="CTL-P011-237" variant="secondary" className="ch-ch-key" onClick={onClose}>
                Cancel
              </Button>
              <Button data-ctl="CTL-P011-238" variant="primary" className="ch-ch-key" disabled>
                {waits ? 'Send to coach' : 'Save correction'}
              </Button>
            </>
          ) : (
            <>
              {phone && warning}
              <SaveFailed failure={save.failure} />
              <Button data-ctl="CTL-P011-210" variant="secondary" className="ch-ch-key" disabled={save.pending} onClick={onClose}>
                Cancel
              </Button>
              {stale ? (
                <Button
                  data-ctl="CTL-P011-225"
                  variant="primary"
                  className="ch-ch-key"
                  onClick={() => {
                    toTitle();
                    onReload();
                    router.refresh();
                  }}
                >
                  Open the newest
                </Button>
              ) : (
                <Button data-ctl="CTL-P011-211" variant="primary" className="ch-ch-key" busy={save.pending} disabled={!changed || !playedOut || missing > 0} onClick={() => void save.run()}>
                  {save.pending ? 'Saving…' : waits ? 'Send to coach' : 'Save correction'}
                </Button>
              )}
            </>
          )
        }
      >
        <SwapFade swap={body}>
          {failed ? (
            <InlineNotice
              code="CH-11225"
              title={NOT_LOADED}
              body={failed === NOT_LOADED ? 'Nothing on the round has changed.' : `${failed}.`}
              onRetry={() => {
                toTitle();
                onRetry();
              }}
            />
          ) : !loaded ? (
            <HoleWaiting hole={number} />
          ) : (
            <div className="ch-rv-fix__cols">
              <div className="ch-rv-fix__stage">
                <div className="ch-rv-fix__is">
                  <span className="ch-rv-fix__marks" aria-hidden="true">
                    {settled && before !== after && (
                      <>
                        <ScoreMark score={before} par={hole.par} hidden />
                        <Icon icon={ArrowRight} size={18} />
                      </>
                    )}
                    <ScoreMark score={score} par={hole.par} hidden />
                  </span>
                  <div>
                    <b>{scoreName(score, hole.par)}</b>
                    {settled ? (
                      <p className="ch-num" role="status">
                        Score on this hole: {before} to {after}
                      </p>
                    ) : (
                      <p className="ch-num">
                        Par {hole.par}
                        {hole.yardage ? `, ${yardsWords(hole.yardage, distancePref)}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <HoleDrawing look="green" fairway={hole.par !== 3} shots={drawn(shots, roundHole.yardage)} />
              </div>
              <ol className="ch-rv-fix__shots">
                {shots.map((s) => (
                  <li key={s.shotNumber}>
                    <button data-ctl="CTL-P011-212" type="button" disabled={save.pending} aria-label={`Change shot ${s.shotNumber}: ${shotTitle(s)}, ${shotLine(s, distancePref)}`} onClick={() => edit.handleEditShot(s)}>
                      <span className={`ch-rv-fix__n ch-num ${place(s)}`} aria-hidden="true">
                        {s.isPenalty ? 'P' : s.shotNumber}
                      </span>
                      <span className="ch-rv-fix__b">
                        <b>{shotTitle(s)}</b>
                        <span className="ch-num">{shotLine(s, distancePref)}</span>
                      </span>
                      <Icon icon={Pencil} size={18} />
                    </button>
                  </li>
                ))}
              </ol>
              <div className="ch-rv-fix__more">
                {!phone && warning}
                <Button data-ctl="CTL-P011-213" variant="secondary" leftIcon={phone ? undefined : FlagTriangleRight} disabled={save.pending} onClick={() => setPenalty(true)}>
                  Add a missed penalty
                </Button>
                {changed && (
                  <Button
                    data-ctl="CTL-P011-214"
                    variant="secondary"
                    leftIcon={phone ? undefined : Undo2}
                    disabled={save.pending}
                    onClick={() => dispatch({ type: 'EDIT_SAVE_COMPLETE', payload: { updatedHistory: hole.shots } })}
                  >
                    Put it back as posted
                  </Button>
                )}
              </div>
            </div>
          )}
        </SwapFade>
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
  useSheetGrows(open, type ? 'shots' : 'type', '.ch-rv-pen');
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
      head="large"
      className="ch-rv-pen"
      title="Add a missed penalty"
      code="CH-11526"
      action={<IconButton data-ctl="CTL-P011-215" icon={ChevronLeft} label="Back" onClick={close} />}
      footer={
        <>
          <Button
            data-ctl="CTL-P011-216"
            variant="primary"
            className="ch-ch-key"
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
      <SwapFade swap={!!type}>
        {type &&
          (fits.length === 0 ? (
            <Warn code="CH-11944">No shot on this hole can have that penalty.</Warn>
          ) : (
            <>
              <h3>Which shot</h3>
              <Choices label="Which shot">
                {fits.map(({ s, i }) => (
                  <Choice key={i} checked={picked === i} title={`Shot ${s.shotNumber}: ${shotTitle(s)}`} detail={line(s)} onPick={() => setIndex(i)} />
                ))}
              </Choices>
            </>
          ))}
      </SwapFade>
    </Modal>
  );
}
