'use client';

import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type RefObject } from 'react';
import { ArrowRight, Check, ChevronDown, FlagTriangleRight, TriangleAlert, Undo2, type LucideIcon } from 'lucide-react';
import type { ShotAction } from '@/hooks/golf/use-shot-state-machine';
import { displayToFeet, displayToYards, yardsToDisplay, type DistancePreference } from '@/lib/golf/distance-units';
import {
  lockedAfterUnit,
  nextShotBlocker,
  plausibilityKey,
  shotPlausibility,
  shotResultOptions,
  tapInWords,
  togglePuttMissTag,
  type ShotEntryInput,
  type ShotResult,
  type TapInPlan,
} from '@/lib/golf/shot-entry-rules';
import type { ApproachMissDirection, PuttMissTag, RoundHole, ShotRecord } from '@/lib/types/golf';
import { calculateShotDistanceWithDirection } from '@/lib/utils/shot-helpers';
import { haptic } from '../../../lib/haptics';
import { holedHaptic } from '../../../lib/haptic-moments';
import { hapticPrepare } from '../../../lib/haptic-prepare';
import { roving } from '../../../ui/use-roving';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Swap } from '../../../ui/Swap';
import { APPROACH_GRID, BREAK_OPTIONS, cleanDistance, isDistanceText, PUTT_TAGS, quickPicks, RESULT_LABEL, resultWord, SLOPE_OPTIONS, shotTitle } from './labels';
import { Sec, Seg } from './parts';
import { Input } from '../../../ui/Input';

export interface ShotEntryProps {
  currentHole: RoundHole;
  currentShot: number;
  shotHistory: ShotRecord[];
  isTeeShot: boolean;
  isPutting: boolean;
  isApproachOrAroundGreen: boolean;
  usedDriver: boolean | null;
  resultOfShot: ShotRecord['result'] | null;
  missDirection: string | null;
  puttBreak: ShotRecord['puttBreak'] | null;
  puttSlope: ShotRecord['puttSlope'] | null;
  puttMissTags: PuttMissTag[];
  approachMissDirection: ApproachMissDirection | null;
  distanceToHole: number;
  distanceUnit: 'yards' | 'feet';
  distanceAfterShot: string;
  distanceAfterUnit: 'yards' | 'feet';
  undoSaving: boolean;
  showUndoConfirm: boolean;
  undoError: string | null;
  distanceInputRef: RefObject<HTMLInputElement | null>;
  dispatch: Dispatch<ShotAction>;
  pref: DistancePreference;
  /** isReadyForNextShot(), from useShotTracking. */
  ready: boolean;
  onResultSelect: (result: string) => void;
  /** Resolves true when this shot holed the hole out and the hole's save landed (the hook's handleNextShot). */
  onNextShot: () => void | Promise<boolean>;
  onAddPenalty: () => void;
  onUndoLastShot: () => void;
  /** What a tap in would write here (useShotTracking's `tapIn`); null hides it. */
  tapIn?: TapInPlan | null;
  /** Resolves true once the tap in's hole is saved. */
  onTapIn?: () => Promise<boolean>;
  /**
   * Whether the putt's optional Break and slope row is open. The round screen holds it, so once opened it stays open on
   * every putt for the rest of the round; closed until then.
   */
  puttReadOpen: boolean;
  onPuttReadOpen: (open: boolean) => void;
  /**
   * The one-tap data prompts (CH-11960 to CH-11962). The round screen owns them, so a tap survives the entry's change to
   * the next shot. They stand in the distance row's place, which is held empty until a result is picked: a fixed place
   * that pushes nothing as a prompt comes, is answered or is skipped (owner, 2026-11-11). Absent, the card is what it was.
   */
  prompts?: ReactNode;
  /** A prompt is asking now (not one held, hidden, after it went): it shows until a result is picked. */
  asking?: boolean;
  /** Which way the round last moved between holes: the card's words turn with the hole (1 to a later hole). */
  holeDir?: 1 | -1;
  /**
   * The hole is holed: its review stands in the card where the shot was, and the bar carries the review's actions. The
   * card and the bar stay where they are (owner, 2026-11-11: nothing moves under the thumb).
   */
  review?: ChHoleReviewView | null;
}

/** A holed hole, as the card and the bar show it (RoundTracking builds it). */
export interface ChHoleReviewView {
  /** The hole's shots (HoleReview), in the card's place for the shot. */
  content: ReactNode;
  /** The holed score: while the hole saves, or after its save failed, Next shot keeps the words that were tapped. */
  score: number;
  /** The hole's save or an undo is running: Undo waits (CH-11402). */
  busy: boolean;
  /** Next shot's place: back to the next hole to play, or Review and post once every hole is in (CH-11910). */
  action: { label: string; icon: LucideIcon; disabled: boolean; onClick: () => void } | null;
}

const DIST_ID = 'ch-rt-dist';
const READ_ID = 'ch-rt-read';
const BLOCKER_ID = 'ch-rt-blocker';

/**
 * The live shot entry (board `rounds-track.jsx` panel), over the shared
 * engine: every value comes from useShotTracking and every change goes
 * through its handlers or the same actions the Fairway entry dispatches. The
 * gating is the shared rules (`shot-entry-rules`), so the hint above Next shot
 * can never disagree with it.
 */
export function ShotEntry(p: ShotEntryProps) {
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null);
  // The shot whose result is being changed (the fold's way back): held by shot, so it never carries to the next one.
  const [changingAt, setChangingAt] = useState<string | null>(null);
  const shotKey = `${p.currentHole.number}:${p.currentShot}`;
  // A new hole turns the card's words as the hole turns above it (the hero's slide); a new shot, the hole's review and an
  // undo settle in. Read during the render that changes the hole, before the effect.
  const shownHole = useRef(p.currentHole.number);
  const holeTurned = shownHole.current !== p.currentHole.number;
  useEffect(() => {
    shownHole.current = p.currentHole.number;
  }, [p.currentHole.number]);
  const meters = p.pref === 'meters';
  const result = p.resultOfShot === 'penalty' ? null : (p.resultOfShot as ShotResult | null);
  const input: ShotEntryInput = {
    hole: p.currentHole,
    currentShot: p.currentShot,
    shotHistory: p.shotHistory,
    isTeeShot: p.isTeeShot,
    isPutting: p.isPutting,
    isApproachOrAroundGreen: p.isApproachOrAroundGreen,
    usedDriver: p.usedDriver,
    result,
    missDirection: p.missDirection,
    approachMissDirection: p.approachMissDirection,
    puttMissTags: p.puttMissTags,
    distanceToHole: p.distanceToHole,
    distanceUnit: p.distanceUnit,
    distanceAfterShot: p.distanceAfterShot,
    distanceAfterUnit: p.distanceAfterUnit,
    distancePref: p.pref,
  };
  const issue = shotPlausibility(input, p.ready);
  const key = plausibilityKey(p.currentHole.number, p.currentShot, issue, p.resultOfShot, p.distanceAfterShot);
  const parsed = parseFloat(p.distanceAfterShot);
  const holed = result === 'hole';
  // A box that isn't a plain number blocks Next shot, as Fairway's number input (which would hold nothing) does;
  // the shared gate alone would record "150y" as 150.
  const distanceInvalid = !holed && !!p.distanceAfterShot && !isDistanceText(p.distanceAfterShot);
  const blocker = distanceInvalid ? 'Enter a valid distance' : nextShotBlocker(input, p.ready, issue, key !== null && key === confirmedKey);
  const canRecord = blocker === null;

  const afterUnit = lockedAfterUnit(p.isPutting, result);
  const unitWord = meters ? 'm' : afterUnit === 'feet' ? 'ft' : 'yds';
  const distLabel = p.isPutting ? `Leave distance (${unitWord})` : result === 'green' ? `Proximity to hole (${unitWord})` : `Distance remaining (${unitWord})`;
  const teeMiss = p.isTeeShot && !!result && ['rough', 'sand', 'other'].includes(result);
  const approachMiss = p.isApproachOrAroundGreen && !!result && !['green', 'hole'].includes(result);
  const puttMissed = p.isPutting && !!result && result !== 'hole';
  // The result's place holds one of two faces, both always in the card so the place keeps the taller one's height: the
  // results to pick from, or, once a result that asks something more is picked, that question with the pick folded into
  // its heading ("Rough · Change"). A result that asks nothing more (fairway from the tee, the green, holed) stays lit in
  // the grid. Nothing below moves either way (owner, 2026-11-11: nothing moves under the thumb).
  const face: 'pick' | 'follow' = (teeMiss || approachMiss || puttMissed) && changingAt !== shotKey ? 'follow' : 'pick';
  const [turned, setTurned] = useState({ key: shotKey, face, count: 0 });
  if (turned.key !== shotKey) setTurned({ key: shotKey, face, count: 0 });
  else if (turned.face !== face) setTurned({ key: shotKey, face, count: turned.count + 1 });
  const turn = turned.key === shotKey && turned.count > 0 ? (turned.count % 2 ? 'a' : 'b') : undefined;
  // The Break and slope row stays where it was tapped. Where the hero has height to give, the card grows up into it and
  // the row does not move; where it has none (a small phone), the card can only grow down the page, so the page is
  // scrolled by exactly what the row moved, at once, before the frame is painted.
  const readRow = useRef<HTMLButtonElement>(null);
  const readRowWas = useRef<number | null>(null);
  useLayoutEffect(() => {
    const was = readRowWas.current;
    readRowWas.current = null;
    const row = readRow.current;
    if (was === null || !row) return;
    const moved = row.getBoundingClientRect().top - was;
    if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: 'instant' });
  }, [p.puttReadOpen]);
  const puttRead = [BREAK_OPTIONS.find(([v]) => v === p.puttBreak)?.[1], SLOPE_OPTIONS.find(([v]) => v === p.puttSlope)?.[1]].filter(Boolean).join(' · ');
  const resultLabel = p.isPutting ? 'Putt result' : 'Shot result';
  const followLabel = p.isPutting ? 'What happened' : 'Miss direction';

  const shotYards = (() => {
    if (!p.distanceAfterShot || distanceInvalid || holed) return null;
    const raw = parsed || 0;
    const afterYards = meters ? (afterUnit === 'feet' ? displayToFeet(raw, 'meters') / 3 : displayToYards(raw, 'meters')) : afterUnit === 'feet' ? raw / 3 : raw;
    return Math.round(
      calculateShotDistanceWithDirection(
        p.distanceUnit === 'feet' ? p.distanceToHole / 3 : p.distanceToHole,
        afterYards,
        p.isApproachOrAroundGreen ? p.approachMissDirection || p.missDirection : p.missDirection,
      ),
    );
  })();

  // CH-11102 / CH-11103: a warning asks once (Confirm), a block says why; the confirmed state says so.
  const notice = issue ? (
    issue.severity === 'block' ? (
      <p className="ch-rt-note is-danger" role="alert" data-ch-code="CH-11103">
        <Icon icon={TriangleAlert} size={15} />
        <span>{issue.message}</span>
      </p>
    ) : key === confirmedKey ? (
      <p className="ch-rt-note" role="status" data-ch-code="CH-11102">
        <Icon icon={Check} size={15} />
        <span>Confirmed. Tap Next shot when ready.</span>
      </p>
    ) : (
      <div className="ch-rt-note is-warn" data-ch-code="CH-11102">
        <Icon icon={TriangleAlert} size={15} />
        <span>{issue.message}</span>
        <Button data-ctl="CTL-P011-133" variant="secondary" size="sm" onClick={() => setConfirmedKey(key)}>Confirm</Button>
      </div>
    )
  ) : null;
  const noticeAtDistance = issue?.rule === 'distance_not_decreasing';
  const lastShot = p.shotHistory[p.shotHistory.length - 1];
  const review = p.review ?? null;
  // Next shot's place on the bar. Before the hole is holed: the shot's gate (CH-11101) or Next shot; once holed, the
  // review's way on, or the hole-out words that were tapped, held while the hole saves.
  const goLabel = review ? (review.action?.label ?? `Hole out · ${review.score}`) : (blocker ?? (holed ? `Hole out · ${p.currentShot}` : 'Next shot'));
  const goIcon = review ? (review.action?.icon ?? Check) : blocker ? null : holed ? Check : ArrowRight;
  const goBlocked = !review && !!blocker;

  return (
    <section className="ch-rt-panel" aria-label={review ? undefined : `Shot ${p.currentShot}`}>
      {/* Board 3: the entry is one ivory card; the bar under it sits on the green (phone). The card and the bar are
          mounted for the whole round: Next shot, holing out and a new hole change what they hold, never where they stand
          (owner, 2026-11-11). What the card asks about the shot (or the holed hole's review) turns in place (Swap): a new
          shot or the review settles in, a new hole turns with the hole above. */}
      <div className="ch-rt-card">
        <Swap swapKey={review ? `review:${p.currentHole.number}` : shotKey} kind={holeTurned ? 'slide' : 'settle'} dir={p.holeDir ?? 1} className="ch-rt-cardswap">
          {review ? review.content : (
            <div className="ch-rt-card__head">
              {p.isTeeShot && p.currentHole.par !== 3 && (
                <Sec label="Club off tee">
                  <Seg
                    label="Club off tee"
                    value={p.usedDriver === null ? null : p.usedDriver ? 'driver' : 'other'}
                    onChange={(v) => p.dispatch({ type: 'SET_DRIVER', payload: v === 'driver' })}
                    options={[
                      { value: 'driver', label: 'Driver' },
                      { value: 'other', label: 'Non-driver' },
                    ]}
                  />
                </Sec>
              )}

              <div className="ch-rt-slot" data-face={face} data-turn={turn}>
                <div className="ch-rt-face" data-face="pick" inert={face !== 'pick' || undefined} aria-hidden={face !== 'pick' || undefined}>
                  <Sec label={resultLabel}>
                    <Seg
                      label={resultLabel}
                      // A putt's four results stand in one row, so the leave distance sits directly under them.
                      cols={p.isPutting ? 4 : 3}
                      value={result}
                      onChange={(v) => {
                        setChangingAt(null);
                        p.onResultSelect(v);
                      }}
                      options={shotResultOptions({ isPutting: p.isPutting, isTeeShot: p.isTeeShot, par: p.currentHole.par, currentShot: p.currentShot }).map((o) => ({
                        value: o.value,
                        label: resultWord(o.value, !!p.isPutting),
                        note: o.note,
                        rare: o.rare,
                      }))}
                    />
                    {p.tapIn && p.onTapIn ? <TapIn plan={p.tapIn} par={p.currentHole.par} pref={p.pref} onTapIn={p.onTapIn} /> : p.isPutting && p.onTapIn ? <div className="ch-rt-tapin is-held" aria-hidden="true" /> : null}
                  </Sec>
                </div>
                {/* The follow-up is in the card from the first frame, hidden and inert until its result is picked: it is what
                    holds the place's height, so the pick grows nothing. */}
                <div className="ch-rt-face" data-face="follow" inert={face !== 'follow' || undefined} aria-hidden={face !== 'follow' || undefined}>
                  <section className="ch-rt-sec ch-rt-follow" aria-label={followLabel}>
                    <div className="ch-rt-sec__h">
                      <span>{followLabel}</span>
                      {p.isPutting && <em className="ch-rt-hint">Optional</em>}
                      <button data-ctl="CTL-P011-134" type="button" className="ch-rt-pick" aria-label={`${resultLabel}: ${result ? resultWord(result, !!p.isPutting) : 'none'}. Change`} onClick={() => setChangingAt(shotKey)}>
                        <b>{result ? resultWord(result, !!p.isPutting) : RESULT_LABEL.fairway}</b>
                        <span>Change</span>
                      </button>
                    </div>
                    {p.isTeeShot && (
                      <Seg
                        label="Miss direction"
                        value={p.missDirection as 'left' | 'right' | null}
                        onChange={(v) => p.dispatch({ type: 'SET_MISS_DIRECTION', payload: v })}
                        options={[
                          { value: 'left', label: 'Left' },
                          { value: 'right', label: 'Right' },
                        ]}
                      />
                    )}
                    {p.isApproachOrAroundGreen && (
                      <div className="ch-rt-amissw">
                        <span className="ch-rt-amiss__k">Behind the green</span>
                        <div className="ch-rt-amiss" role="radiogroup" aria-label="Where it missed the green" {...roving}>
                          {APPROACH_GRID.map(([v, l]) =>
                            v === null ? (
                              <span key="green" className="ch-rt-amiss__g" aria-hidden="true">
                                <i />
                              </span>
                            ) : (
                              <button data-ctl="CTL-P011-135"
                                key={v}
                                type="button"
                                role="radio"
                                aria-checked={p.approachMissDirection === v}
                                onClick={() => {
                                  haptic('select');
                                  p.dispatch({ type: 'SET_APPROACH_MISS', payload: { direction: v } });
                                }}
                              >
                                {l}
                              </button>
                            ),
                          )}
                        </div>
                        <span className="ch-rt-amiss__k">You · short of the green</span>
                      </div>
                    )}
                    {p.isPutting && (
                      <div className="ch-rt-tags" role="group" aria-label="How the putt missed">
                        {PUTT_TAGS.map(([tag, label]) => (
                          <button data-ctl="CTL-P011-136"
                            key={tag}
                            type="button"
                            aria-pressed={p.puttMissTags.includes(tag)}
                            onClick={() => {
                              haptic('select');
                              p.dispatch({ type: 'SET_PUTT_MISS_TAGS', payload: togglePuttMissTag(p.puttMissTags, tag) });
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
              {!noticeAtDistance && notice}
            </div>
          )}
        </Swap>

        {/* The card's foot band. The distance row is held in it from the first frame, hidden and inert until a result is
            picked, so the card neither grows on the pick nor shrinks on Next shot (F-0019, F-0020); and held the same way
            once the ball is holed, which asks no distance, so Holed takes no height off the card either. A data prompt
            shares the band: it shows while the row is still held (no result yet) and gives the band to the row once one is
            picked. Layout only: the field, its value and its dispatches are unchanged. The foot stays mounted from shot
            to shot, outside the swap above (its row is held, hidden, as each shot opens), so the field and its ids are
            never also in a copy that is leaving. */}
        {!review && (
          <>
            <div className="ch-rt-band" data-face={p.prompts && p.asking && !result ? 'ask' : 'distance'}>
            {p.prompts && <div className="ch-rt-band__ask">{p.prompts}</div>}
            <Sec
              label={distLabel}
              hint="Required"
              // Once the box holds a distance the heading says how far the shot went, where "Required" was: a line of its own
              // under the box grew the card as the quick pick was tapped (review 3, A.2).
              aside={
                shotYards != null && shotYards > 0 ? (
                  <em className="ch-rt-shotlen">
                    Shot distance <b>~{meters ? `${yardsToDisplay(shotYards, 'meters')} m` : `${shotYards} yds`}</b>
                  </em>
                ) : undefined
              }
              tint
              htmlFor={DIST_ID}
              reserved={!result || holed}
            >
              <div className="ch-rt-dist">
                {/* CH-11807: labelled by its section, aria-invalid with its message when it isn't a number. */}
                <Input
                  kind={meters ? 'decimal' : 'numeric'}
                  id={DIST_ID}
                  ref={p.distanceInputRef}
                  type="text"
                  autoComplete="off"
                  enterKeyHint="done"
                  placeholder="0"
                  aria-invalid={distanceInvalid || undefined}
                  aria-describedby={distanceInvalid ? 'ch-rt-dist-err' : undefined}
                  value={p.distanceAfterShot}
                  onChange={(e) => p.dispatch({ type: 'SET_DISTANCE_AFTER', payload: cleanDistance(e.target.value) })}
                />
                <em>{unitWord}</em>
                <div className="ch-rt-quick" role="group" aria-label="Quick distances">
                  {quickPicks(afterUnit === 'feet' ? (p.isPutting ? 'putt' : 'feet') : p.isTeeShot ? 'tee' : 'approach', p.pref).map((q) => (
                    <button data-ctl="CTL-P011-137"
                      key={q}
                      type="button"
                      aria-pressed={p.distanceAfterShot === String(q)}
                      onClick={() => {
                        haptic('select');
                        p.dispatch({ type: 'SET_DISTANCE_AFTER', payload: String(q) });
                        p.dispatch({ type: 'SET_DISTANCE_AFTER_UNIT', payload: afterUnit });
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
              {distanceInvalid && (
                // CH-11104: a distance that isn't a number says so under the box.
                <p className="ch-rt-error" id="ch-rt-dist-err" data-ch-code="CH-11104">
                  Enter the distance as a number, like {afterUnit === 'feet' ? (meters ? 3 : 10) : meters ? 137 : 150}.
                </p>
              )}
              {noticeAtDistance && notice}
            </Sec>
            </div>

            {p.isPutting && (
              // The putt's read, one optional row under the leave distance (owner, 2026-11-11): closed until the player opens
              // it, then open on every putt for the rest of the round. Closed, it still says what the putt carries.
              <section className={'ch-rt-sec ch-rt-read' + (p.puttReadOpen ? ' is-open' : '')} aria-label="Break and slope">
                <button data-ctl="CTL-P011-138"
                  ref={readRow}
                  type="button"
                  className="ch-rt-read__h"
                  aria-expanded={p.puttReadOpen}
                  aria-controls={READ_ID}
                  onClick={(e) => {
                    readRowWas.current = e.currentTarget.getBoundingClientRect().top;
                    p.onPuttReadOpen(!p.puttReadOpen);
                  }}
                >
                  <span>Break and slope</span>
                  {puttRead ? <b>{puttRead}</b> : <em className="ch-rt-hint">Optional</em>}
                  <Icon icon={ChevronDown} size={16} className="ch-rt-read__chev" />
                </button>
                <div className="ch-rt-read__b" id={READ_ID} hidden={!p.puttReadOpen}>
                  <div className="ch-rt-sub">
                    <em>Break</em>
                    <Seg label="Putt break" value={p.puttBreak} onChange={(v) => p.dispatch({ type: 'SET_PUTT_BREAK', payload: v })} options={BREAK_OPTIONS.map(([value, label]) => ({ value, label }))} />
                  </div>
                  <div className="ch-rt-sub">
                    <em>Slope</em>
                    <Seg label="Putt slope" value={p.puttSlope} onChange={(v) => p.dispatch({ type: 'SET_PUTT_SLOPE', payload: v })} options={SLOPE_OPTIONS.map(([value, label]) => ({ value, label }))} />
                  </div>
                </div>
              </section>
            )}

            {p.currentShot >= 12 && (
              // CH-11106: the 15-stroke limit, from shot 12.
              <p className="ch-rt-note is-warn ch-rt-note--flat" data-ch-code="CH-11106">
                <Icon icon={TriangleAlert} size={15} />
                <span>{p.currentShot >= 15 ? 'This is the most strokes a hole can record (15). Hole out or pick up.' : `Shot ${p.currentShot} of 15. ${15 - p.currentShot} more before the limit.`}</span>
              </p>
            )}

            {p.showUndoConfirm && lastShot && <UndoConfirm shots={p.shotHistory} saving={p.undoSaving} error={p.undoError} dispatch={p.dispatch} onUndo={p.onUndoLastShot} />}
          </>
        )}
      </div>

      {/* The bar is the same three keys from the first shot to the last: once the hole is holed, Undo is the review's
          undo, Penalty rests, and Next shot's place holds the hole-out words while the hole saves, then the review's way
          on (Back to hole N, Review and post). */}
      <div className="ch-rt-bar">
        {goBlocked && (
          // CH-11101: the one thing still missing. The disabled button shows it in place of its label; this line keeps the
          // live announcement for screen readers.
          <p className="ch-rt-blocker ch-sr-only" id={BLOCKER_ID} role="status" aria-live="polite" data-ch-code="CH-11101">
            {blocker}
          </p>
        )}
        <div className="ch-rt-bar__row">
          <button data-ctl="CTL-P011-139"
            type="button"
            className="ch-rt-bar__i"
            data-ch-press=""
            disabled={review ? review.busy : !p.shotHistory.length || p.undoSaving}
            aria-label="Undo last shot"
            onClick={() => p.dispatch({ type: 'SHOW_UNDO_CONFIRM' })}
          >
            <Icon icon={Undo2} size={18} />
            <span>Undo</span>
          </button>
          <button data-ctl="CTL-P011-140" type="button" className="ch-rt-bar__i" data-ch-press="" disabled={!!review} aria-label="Add penalty stroke" onClick={p.onAddPenalty}>
            <Icon icon={FlagTriangleRight} size={18} />
            <span>Penalty</span>
          </button>
          <button data-ctl="CTL-P011-141"
            type="button"
            className={'ch-btn ch-btn--primary ch-btn--lg ch-rt-bar__go' + (goBlocked ? ' is-blocked' : '')}
            disabled={review ? !review.action || review.action.disabled : !canRecord}
            aria-describedby={goBlocked ? BLOCKER_ID : undefined}
            aria-label={review ? (review.action ? undefined : `Hole out, score ${review.score}`) : holed ? `Hole out, score ${p.currentShot}` : 'Next shot'}
            // The round's most repeated haptic: its generator wakes as the finger lands (AX Part 6 "Button Tap"), and a
            // holing putt warms the signature's engine instead.
            onPointerDown={() => {
              if (!review) hapticPrepare(holed ? holedHaptic(p.currentShot, p.currentHole.par) : 'commit');
            }}
            onClick={() => {
              if (review) {
                review.action?.onClick();
                return;
              }
              if (holed) {
                // CH-11710: the holing putt has one haptic, `holed` (the putt drops; `success` unless signatures are on),
                // once the hole's save lands; no commit before it. Under par it ends on one bright tap (`holedUnder`).
                const feel = holedHaptic(p.currentShot, p.currentHole.par);
                void Promise.resolve(p.onNextShot()).then((saved) => {
                  if (saved) haptic(feel);
                });
                return;
              }
              // CH-11705: a shot logged is the medium tap, once.
              haptic('commit');
              void p.onNextShot();
            }}
          >
            <span aria-hidden={goBlocked ? true : undefined}>{goLabel}</span>
            {goIcon && <Icon icon={goIcon} size={16} />}
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * CH-11913: the tap in, one quiet line under the putt result (docs/clubhouse/phone/rounds.md, "Tap in on the phone").
 * The caption names every stroke it writes and the score, so it is never a silent shortcut.
 */
function TapIn({ plan, par, pref, onTapIn }: { plan: TapInPlan; par: number | null | undefined; pref: DistancePreference; onTapIn: () => Promise<boolean> }) {
  const words = tapInWords(plan, pref);
  const feel = holedHaptic(plan.score, par);
  return (
    <div className="ch-rt-tapin" data-ch-code="CH-11913">
      <button data-ctl="CTL-P011-142"
        type="button"
        className="ch-btn ch-btn--ghost ch-btn--sm"
        aria-label={words.label}
        onPointerDown={() => hapticPrepare(feel)}
        onClick={() => {
          // CH-11710: one haptic, `holed` (the putt drops; `success` unless signatures are on), once the hole's save
          // lands (a commit before it would be a second). Under par, `holedUnder`.
          void onTapIn().then((saved) => {
            if (saved) haptic(feel);
          });
        }}
      >
        <span>Tap in</span>
      </button>
      <span className="ch-rt-tapin__w" aria-hidden="true">
        {words.caption}
      </span>
    </div>
  );
}

/**
 * CH-11502: undo asks first, naming the shot; a failed undo says so and keeps the shot (CH-11002). It opens at the
 * foot of the card, which on a phone can be under the action bar or below the screen, so it brings itself into view
 * clear of the bar (`scroll-margin-bottom`), at once with reduced motion.
 */
export function UndoConfirm({ shots, saving, error, dispatch, onUndo }: { shots: ShotRecord[]; saving: boolean; error: string | null; dispatch: Dispatch<ShotAction>; onUndo: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useChReducedMotion();
  const last = shots[shots.length - 1];
  const shown = !!last;
  useEffect(() => {
    const el = ref.current;
    if (shown && typeof el?.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
    // Once, as it opens.
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!last) return null;
  return (
    <div ref={ref} className="ch-rt-confirm" role="group" aria-label={`Undo shot ${shots.length}`} data-ch-code="CH-11502">
      <div>
        <b>Undo shot {shots.length}?</b>
        <span>{last.isPenalty ? shotTitle(last) : `${shotTitle(last)} → ${resultWord(last.result, last.shotType === 'putting').toLowerCase()}`}</span>
        {error && (
          <span className="ch-rt-error" role="alert" data-ch-code="CH-11002">
            Couldn&rsquo;t undo the shot. It&rsquo;s still on your card; try again.
          </span>
        )}
      </div>
      <Button data-ctl="CTL-P011-143" variant="ghost" onClick={() => dispatch({ type: 'HIDE_UNDO_CONFIRM' })}>Keep it</Button>
      {/* CH-11707: removing a shot is a warning, on this confirm. */}
      <Button data-ctl="CTL-P011-144" variant="danger" feel="warning" busy={saving} onClick={onUndo}>
        {saving ? 'Undoing…' : 'Undo'}
      </Button>
    </div>
  );
}
