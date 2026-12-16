'use client';

import { useState, type Dispatch } from 'react';
import { FlagTriangleRight, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import type { EditFormData, PenaltyOrigin, ShotAction } from '@/hooks/golf/use-shot-state-machine';
import type { DistancePreference } from '@/lib/golf/distance-units';
import type { RoundEntryIssue } from '@/lib/golf/round-entry-validation';
import { editedShotIssues, editResultUpdates, togglePuttMissTag, type EditShotHoleContext } from '@/lib/golf/shot-entry-rules';
import type { ShotRecord } from '@/lib/types/golf';
import type { LieType } from '@/lib/utils/shot-helpers';
import { haptic } from '../../../lib/haptics';
import { roving } from '../../../ui/use-roving';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { APPROACH_GRID, BREAK_OPTIONS, cleanDistance, distanceText, isDistanceText, PENALTY_OPTIONS, PUTT_TAGS, RESULT_LABEL, SLOPE_OPTIONS, shotTitle } from './labels';
import { Seg } from './parts';
import { Input } from '../../../ui/Input';

const STROKE_AND_DISTANCE = new Set(['ob', 'lost']);
const LIES: LieType[] = ['tee', 'fairway', 'rough', 'sand', 'green', 'other'];
const LIE_LABEL: Record<LieType, string> = { tee: 'Tee', fairway: 'Fairway', rough: 'Rough', sand: 'Sand', green: 'Green', other: 'Other' };
const EDIT_RESULTS = ['fairway', 'rough', 'sand', 'green', 'hole', 'other'] as const;

/** A radio row: a dot, a title and its line. */
function Choice({ checked, title, detail, onPick }: { checked: boolean; title: string; detail?: string; onPick: () => void }) {
  return (
    <button data-ctl="CTL-P011-162"
      type="button"
      role="radio"
      aria-checked={checked}
      className="ch-rt-opt"
      onClick={() => {
        haptic('select');
        onPick();
      }}
    >
      <span className="ch-rt-radio" aria-hidden="true" />
      <span>
        <b>{title}</b>
        {detail && <em>{detail}</em>}
      </span>
    </button>
  );
}

/**
 * CH-11503: add a penalty stroke. The four penalties with what each means;
 * for stroke and distance (out of bounds, lost ball) it asks which stroke went:
 * the last one entered, or one hit from here and not entered yet (recorded
 * with the penalty, so the card is never a stroke short). usePenaltyHandler
 * builds the records.
 */
export function PenaltySheet({
  open,
  holeNumber,
  penaltyType,
  penaltyOrigin,
  lastEnteredShot,
  currentLie,
  currentDistance,
  currentUnit,
  pref,
  dispatch,
  onConfirm,
}: {
  open: boolean;
  holeNumber: number;
  penaltyType: string | null;
  penaltyOrigin: PenaltyOrigin;
  lastEnteredShot: ShotRecord | null;
  currentLie: LieType;
  currentDistance: number;
  currentUnit: 'yards' | 'feet';
  pref: DistancePreference;
  dispatch: Dispatch<ShotAction>;
  onConfirm: () => void;
}) {
  const close = () => dispatch({ type: 'CLOSE_PENALTY_MODAL' });
  const askOrigin = !!penaltyType && STROKE_AND_DISTANCE.has(penaltyType);
  const entered = lastEnteredShot && !lastEnteredShot.isPenalty ? lastEnteredShot : null;
  const spot = (lie: string, d: number, u: 'yards' | 'feet') => `${LIE_LABEL[lie as LieType] ?? lie} · ${distanceText(d, u, pref)}`;
  return (
    <Modal
      open={open}
      onClose={close}
      title="Add a penalty stroke"
      description={`Hole ${holeNumber}`}
      icon={FlagTriangleRight}
      code="CH-11503"
      footer={
        <>
          <Button data-ctl="CTL-P011-163" variant="ghost" onClick={close}>Cancel</Button>
          <Button data-ctl="CTL-P011-164" variant="primary" feel="press" disabled={!penaltyType} onClick={onConfirm}>Add 1 stroke</Button>
        </>
      }
    >
      <div className="ch-rt-opts" role="radiogroup" aria-label="Penalty" {...roving}>
        {PENALTY_OPTIONS.map(([v, title, detail]) => (
          <Choice key={v} checked={penaltyType === v} title={title} detail={detail} onPick={() => dispatch({ type: 'SET_PENALTY_TYPE', payload: v })} />
        ))}
      </div>
      {askOrigin && (
        <div className="ch-rt-opts" role="radiogroup" aria-label="Which stroke went out" {...roving}>
          <p className="ch-rt-opts__k">Which stroke</p>
          <Choice
            checked={penaltyOrigin === 'here' || !entered}
            title="My next shot from here"
            detail={`Not entered yet · from ${spot(currentLie, currentDistance, currentUnit)}`}
            onPick={() => dispatch({ type: 'SET_PENALTY_ORIGIN', payload: 'here' })}
          />
          {entered && (
            <Choice
              checked={penaltyOrigin === 'entered'}
              title={`Shot ${entered.shotNumber} that I entered`}
              detail={`Replay from ${spot(entered.lieBefore, entered.distanceToHoleBefore, entered.distanceUnitBefore)}`}
              onPick={() => dispatch({ type: 'SET_PENALTY_ORIGIN', payload: 'entered' })}
            />
          )}
        </div>
      )}
    </Modal>
  );
}

/** CH-11504: going to another hole with a result chosen but not recorded asks first. */
export function UnsavedSheet({ open, onStay, onDiscard }: { open: boolean; onStay: () => void; onDiscard: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onStay}
      title="Leave this shot?"
      description="You picked a result but haven’t recorded the shot. Leaving drops it."
      icon={TriangleAlert}
      code="CH-11504"
      footer={
        <>
          <Button data-ctl="CTL-P011-165" variant="ghost" onClick={onStay}>Stay</Button>
          <Button data-ctl="CTL-P011-166" variant="danger" feel="commit" onClick={onDiscard}>
            Leave without it
          </Button>
        </>
      }
    />
  );
}

/**
 * CH-11505: change or delete a recorded shot (the Fairway edit modal's
 * fields and rules, in stored units). Save runs the shared shot rules: a
 * block says why and disables Save; a warning shows once and Save becomes
 * "Save anyway" (CH-11105). Delete asks first. A failed save or delete keeps
 * the sheet open with the reason (CH-11004).
 */
export function EditShotSheet({
  open,
  shot,
  form,
  hole,
  shots,
  showDeleteConfirm,
  saving,
  error,
  dispatch,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  shot: ShotRecord;
  form: EditFormData;
  hole: EditShotHoleContext;
  shots: ShotRecord[];
  showDeleteConfirm: boolean;
  saving: boolean;
  error: string | null;
  dispatch: Dispatch<ShotAction>;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  const [issue, setIssue] = useState<RoundEntryIssue | null>(null);
  const [checked, setChecked] = useState(form);
  if (checked !== form) {
    // Any change re-arms the check.
    setChecked(form);
    if (issue) setIssue(null);
  }
  const update = (u: Partial<EditFormData>) => dispatch({ type: 'SET_EDIT_FORM_DATA', payload: { ...form, ...u } });
  const save = () => {
    // The shared rules read the boxes with parseFloat ("150y" is 150); a box that isn't a plain number is refused here,
    // as Fairway's number inputs (which would hold nothing) are.
    const notNumber = (v: string) => v.trim() !== '' && !isDistanceText(v);
    const typo = !form.isPenalty && (notNumber(form.distanceToHoleBefore) || (form.result !== 'hole' && notNumber(form.distanceToHoleAfter)));
    if (typo) return setIssue({ rule: 'distance_not_decreasing', severity: 'block', message: 'Enter each distance as a number, like 150.', holeNumber: hole.holeNumber, shotNumber: shot.shotNumber });
    const issues = editedShotIssues(form, shot, hole, shots);
    const block = issues.find((i) => i.severity === 'block');
    if (block) return setIssue(block);
    const confirm = issues.find((i) => i.severity === 'confirm');
    if (confirm && issue?.message !== confirm.message) return setIssue(confirm);
    setIssue(null);
    onSave();
  };
  const approach = shot.shotType === 'approach' || shot.shotType === 'around_green';
  const unit = (u: 'yards' | 'feet') => (u === 'feet' ? 'ft' : 'yds');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Change shot ${shot.shotNumber}`}
      description={`Hole ${hole.holeNumber} · ${shotTitle(shot)}`}
      icon={Pencil}
      code="CH-11505"
      footer={
        showDeleteConfirm ? (
          <>
            <Button data-ctl="CTL-P011-167" variant="ghost" disabled={saving} onClick={() => dispatch({ type: 'HIDE_DELETE_CONFIRM' })}>Keep it</Button>
            {/* CH-11707: deleting a shot is felt as `commit`, on this confirm. */}
            <Button data-ctl="CTL-P011-168" variant="danger" feel="commit" busy={saving} onClick={onDelete}>
              {saving ? 'Deleting…' : 'Delete shot'}
            </Button>
          </>
        ) : (
          <>
            <Button data-ctl="CTL-P011-169" variant="ghost" className="ch-rt-danger" leftIcon={Trash2} disabled={saving} onClick={() => dispatch({ type: 'SHOW_DELETE_CONFIRM' })}>Delete</Button>
            <span className="ch-rt-grow" />
            <Button data-ctl="CTL-P011-170" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button data-ctl="CTL-P011-171" variant="primary" busy={saving} disabled={issue?.severity === 'block'} onClick={save}>
              {saving ? 'Saving…' : issue?.severity === 'confirm' ? 'Save anyway' : 'Save shot'}
            </Button>
          </>
        )
      }
    >
      {error && (
        <p className="ch-rt-note is-danger" role="alert" data-ch-code="CH-11004">
          <Icon icon={TriangleAlert} size={15} />
          <span>
            <b>Couldn&rsquo;t save the change.</b> {error}
          </span>
        </p>
      )}
      {issue && !showDeleteConfirm && (
        <p className={'ch-rt-note ' + (issue.severity === 'block' ? 'is-danger' : 'is-warn')} role="alert" data-ch-code="CH-11105">
          <Icon icon={TriangleAlert} size={15} />
          <span>{issue.message}</span>
        </p>
      )}
      {showDeleteConfirm ? (
        <p className="ch-rt-delq">Delete shot {shot.shotNumber}? The hole&rsquo;s score changes with it. This can&rsquo;t be undone.</p>
      ) : form.isPenalty ? (
        <div className="ch-rt-opts" role="radiogroup" aria-label="Penalty" {...roving}>
          {PENALTY_OPTIONS.map(([v, title]) => (
            <Choice key={v} checked={form.penaltyType === v} title={title} onPick={() => update({ penaltyType: v })} />
          ))}
        </div>
      ) : (
        <div className="ch-rt-edit">
          {shot.shotType === 'tee' && (
            <div className="ch-rt-sub">
              <em>Club</em>
              <Seg
                label="Club"
                value={form.clubType === 'driver' ? 'driver' : 'non_driver'}
                onChange={(v) => update({ clubType: v })}
                options={[
                  { value: 'driver', label: 'Driver' },
                  { value: 'non_driver', label: 'Non-driver' },
                ]}
              />
            </div>
          )}
          <div className="ch-rt-sub">
            <em>Lie before</em>
            <Seg
              label="Lie before"
              cols={3}
              value={form.lieBefore}
              onChange={(v) => update({ lieBefore: v, distanceUnitBefore: v === 'green' ? 'feet' : 'yards' })}
              options={LIES.map((l) => ({ value: l, label: LIE_LABEL[l] }))}
            />
          </div>
          <div className="ch-rt-sub">
            <label htmlFor="ch-rt-edit-before">Distance before</label>
            <div className="ch-rt-dist">
              <Input kind="numeric" id="ch-rt-edit-before" value={form.distanceToHoleBefore} onChange={(e) => update({ distanceToHoleBefore: cleanDistance(e.target.value) })} />
              <em>{unit(form.distanceUnitBefore)}</em>
            </div>
          </div>
          <div className="ch-rt-sub">
            <em>Result</em>
            <Seg
              label="Result"
              cols={3}
              value={form.result}
              onChange={(r) => update(editResultUpdates(r, shot.shotType))}
              options={EDIT_RESULTS.map((r) => ({ value: r, label: RESULT_LABEL[r], note: r === 'green' ? 'not fringe' : null }))}
            />
          </div>
          {form.result !== 'hole' && (
            <div className="ch-rt-sub">
              <label htmlFor="ch-rt-edit-after">Distance after</label>
              <div className="ch-rt-dist">
                <Input kind="numeric" id="ch-rt-edit-after" value={form.distanceToHoleAfter} onChange={(e) => update({ distanceToHoleAfter: cleanDistance(e.target.value) })} />
                <em>{unit(form.distanceUnitAfter)}</em>
              </div>
            </div>
          )}
          {shot.shotType === 'tee' && form.result !== 'hole' && form.result !== 'green' && (
            <div className="ch-rt-sub">
              <em>Miss direction</em>
              <Seg
                label="Miss direction"
                value={form.missDirection as 'left' | 'right' | null}
                onChange={(v) => update({ missDirection: form.missDirection === v ? null : v })}
                options={[
                  { value: 'left', label: 'Left' },
                  { value: 'right', label: 'Right' },
                ]}
              />
            </div>
          )}
          {approach && form.result !== 'hole' && form.result !== 'green' && (
            <div className="ch-rt-sub">
              <em>Where it missed the green</em>
              <div className="ch-rt-amiss" role="radiogroup" aria-label="Where it missed the green" {...roving}>
                {APPROACH_GRID.map(([v, l]) =>
                  v === null ? (
                    <span key="green" className="ch-rt-amiss__g" aria-hidden="true">
                      <i />
                    </span>
                  ) : (
                    <button data-ctl="CTL-P011-172" key={v} type="button" role="radio" aria-checked={form.approachMissDirection === v} onClick={() => update({ approachMissDirection: v })}>
                      {l}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
          {shot.shotType === 'putting' && (
            <>
              <div className="ch-rt-sub">
                <em>Break</em>
                <Seg label="Putt break" value={form.puttBreak} onChange={(v) => update({ puttBreak: v })} options={BREAK_OPTIONS.map(([value, label]) => ({ value, label }))} />
              </div>
              <div className="ch-rt-sub">
                <em>Slope</em>
                <Seg label="Putt slope" value={form.puttSlope} onChange={(v) => update({ puttSlope: v })} options={SLOPE_OPTIONS.map(([value, label]) => ({ value, label }))} />
              </div>
              {form.result !== 'hole' && (
                <div className="ch-rt-sub">
                  <em>What happened</em>
                  <div className="ch-rt-tags" role="group" aria-label="How the putt missed">
                    {PUTT_TAGS.map(([tag, label]) => (
                      <button data-ctl="CTL-P011-173" key={tag} type="button" aria-pressed={form.puttMissTags.includes(tag)} onClick={() => update({ puttMissTags: togglePuttMissTag(form.puttMissTags, tag) })}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
