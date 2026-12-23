'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, CloudOff, Send, Smartphone, Table2, X } from 'lucide-react';
import { useDistanceUnits } from '@/hooks/golf/use-distance-units';
import { useShotTracking, type ShotTrackingPorts, type ShotTrackingProps } from '@/hooks/golf/use-shot-tracking';
import type { ShotRecord } from '@/lib/types/golf';
import type { DataGapAsk } from '@/lib/coachhelm/data-gap/asks';
import { isRoundStartMoment } from '@/lib/golf/data-prompts/recovery';
import { frontierIndex } from '@/lib/golf/round-session/play-order';
import { useChPhone } from '../../../lib/use-phone';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { useTabSwipe } from '../../../lib/tab-swipe';
import { calculateHoleStats } from '@/lib/utils/shot-helpers';
import type { ChRoundType, ChTeeColor } from '../../../data/rounds-shape';
import { haptic } from '../../../lib/haptics';
import { usePhoneImmersive, usePhoneTabsHidden } from '../../../shell/phone-chrome';
import { Icon } from '../../../ui/Icon';
import { ScoreMark } from '../../../ui/ScoreMark';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { Spinner } from '../../../ui/Spinner';
import { Swap } from '../../../ui/Swap';
import { TeeSwatch, TYPE_LABEL } from '../parts';
import { CourseView } from './CourseView';
import { AskHeld, PuttMissPrompt, RecoveryPrompt } from './DataPrompts';
import { HoleReview } from './HoleReview';
import { holeSwipeTargets, holeSwipeTurnTo } from './hole-swipe';
import { heroDistance, scoreName, shotKind } from './labels';
import { HoleMap, ShotLog, TrackStrip } from './parts';
import { EditShotSheet, PenaltySheet, UnsavedSheet } from './sheets';
import { ShotEntry, type ChHoleReviewView } from './ShotEntry';
import { useChPuttPrompt, useChRecoveryPrompt, type ChPuttPromptView, type ChRecoveryPromptView } from './use-data-prompts';
import { useWakeLock } from '../../../lib/use-wake-lock';
import { pluralWord } from '../../../lib/plural';
import '../../../styles/rounds-track.css';

/** The round this screen is scoring, for its top bar. */
export interface ChTrackingRound {
  course: string;
  teeLabel: string | null;
  teeColor: ChTeeColor | null;
  type: ChRoundType | null;
}

export type RoundTrackingProps = ShotTrackingProps & {
  round: ChTrackingRound;
  /** Opens the round's scorecard (the round screen owns it). Without it the button isn't drawn. */
  onOpenScorecard?: () => void;
  /** A finished hole's shots, for the course view's ‹ › (the round screen already holds them). Without it other holes show no shots. */
  holeShots?: (index: number) => ShotRecord[] | null;
  /** Opens the finished round to post it, once every hole is in (CH-11910). Drawn as the shot review's footer action. */
  onReviewRound?: () => void;
  /**
   * CoachHelm Slice 8a: the player's open putt-miss asks (`loadDataGapAsks`). Absent or empty (none open, or a player the
   * HELM_COACHHELM_TEAMS canary leaves out), nothing is asked (CH-11960).
   */
  dataGapAsks?: readonly DataGapAsk[];
  /** CoachHelm Slice 8b: ask after a tee shot into the rough or an 'other' lie (CH-11961). */
  recoveryPrompt?: boolean;
  /** Drawn first in the entry card at the round's start only (first hole in play order, no shot yet): the course nudge, CH-11962. */
  startPrompt?: ReactNode;
  /** Finished holes kept on this phone that the server doesn't have yet (RND-C6): the player has gone on from them. */
  waitingHoles?: readonly number[];
  /** Nobody is signed in, so nothing can be saved until the player signs in (RND-C10): the save line says so. */
  signedOut?: boolean;
};

// CH-11706: going to another hole is a selection tick. Module-level, so the
// hook's navigation callbacks keep their identity (ShotTrackingPorts).
const PORTS: ShotTrackingPorts = { haptic: () => haptic('select') };

// "Round saved" only for a server acknowledgement. A save held on the device (offline, waiting on another save, or
// refused until a reload) says where the shots are instead (swap audit R-1), and so does a shot the server has not
// acknowledged yet whose device copy landed ("syncing": the send is on its way). Nothing is said about a shot whose
// device copy failed: there is no true word for it.
const SAVE_WORDS = {
  saving: 'Saving round',
  saved: 'Round saved',
  error: 'Not synced yet, retrying',
  device: 'Saved on this phone',
  syncing: 'Saved on this phone · syncing',
  // RND-C10: the one state that needs the player. The banner above the shot screen has the Sign in button.
  signin: 'On this phone · sign in to save',
  // Offline the shell's banner steps aside on this immersive screen (F-0011), so the line says it.
  offline: 'Offline · saved on this phone',
} as const;

/** The hole the player just finished, as the next hole names it. */
interface HoleNote {
  index: number;
  number: number;
  score: string;
}
const noteWords = (note: HoleNote, waiting: readonly number[]) =>
  `Hole ${note.number} ${waiting.includes(note.index) ? 'kept on this phone' : 'saved'} · ${note.score}`;

/** Whether the phone is offline, following the online and offline events. */
function useOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(navigator.onLine === false);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  return offline;
}

/**
 * The shot screen, Clubhouse's renderer (board `rounds-track.jsx`). All of its
 * logic is useShotTracking, shared with the Fairway screen: recording a shot,
 * the hole-out checkpoint and its retry, undo, penalties, edits, and moving
 * between holes. The round screen around it owns the round: it passes the
 * holes, moves to the next hole once one is saved, and owns Exit, the
 * scorecard and submitting (see `round-sheets.tsx`).
 */
export function RoundTracking(props: RoundTrackingProps) {
  const { round, holes, currentHoleIndex, onExit, onNavigateToHole, onOpenScorecard, onAutoSave, statusSlot, holeShots, onReviewRound, startHole = 1, dataGapAsks, recoveryPrompt = false, startPrompt, waitingHoles = [], signedOut = false } = props;
  // The hole just holed out, from the moment it is handed to the round screen. That screen moves on once the save has landed
  // or this phone holds the hole, so a move away from it that the player didn't make (`jump` below clears it) says which:
  // the new hole reads "Hole 4 saved · Birdie", or "Hole 4 kept on this phone · Birdie" while the server doesn't have it,
  // in place of "No shots yet" for a few seconds, or until its first shot.
  const [savingHole, setSavingHole] = useState<HoleNote | null>(null);
  const [savedNote, setSavedNote] = useState<(HoleNote & { on: number }) | null>(null);
  const onHoleComplete: typeof props.onHoleComplete = (index, stats) => {
    const done = holes[index];
    if (done) setSavingHole({ index, number: done.number, score: scoreName(stats.score, done.par) });
    return props.onHoleComplete(index, stats);
  };
  const t = useShotTracking({ ...props, onHoleComplete }, PORTS);
  const offline = useOffline();
  // The one-tap data prompts (CoachHelm Slice 8a, 8b): their session state lives here, beside the engine, so it survives the
  // entry's re-key on every shot and the move between holes. Each is null when it has nothing to ask.
  const puttAsk = useChPuttPrompt({ asks: dataGapAsks, holeNumber: t.currentHole?.number, shotHistory: t.shotHistory, onTag: t.handleTagPuttMiss });
  const recoveryAsk = useChRecoveryPrompt({ enabled: recoveryPrompt, holeNumber: t.currentHole?.number, shotHistory: t.shotHistory, onTag: t.handleTagRecovery });
  const editOpen = !!(t.showEditModal && t.editingShot && t.editFormData);
  const [lastEdit, setLastEdit] = useState<{ shot: NonNullable<typeof t.editingShot>; form: NonNullable<typeof t.editFormData>; inserting: boolean } | null>(null);
  if (editOpen && (lastEdit?.shot !== t.editingShot || lastEdit?.form !== t.editFormData)) setLastEdit({ shot: t.editingShot!, form: t.editFormData!, inserting: t.insertingShot });
  // A round is a full-screen flow on the phone (P011-D1): Exit and Scorecard are in its own top bar, so the shell's top
  // bar and bell go (rounds-track.css hides them while this is up) and the tab bar goes.
  usePhoneTabsHidden(true);
  usePhoneImmersive(true);
  // On the course the screen stays on between shots (wave 9, owner decision A); a no-op where it isn't supported.
  useWakeLock();
  const { distancePref } = useDistanceUnits();
  const [courseOpen, setCourseOpen] = useState(false);
  // The stage above the shot log takes the screen's spare height on a phone. While the log is open the stage keeps the
  // height it had, so the log's rows open downward from a line that stays where it was tapped (the page scrolls to
  // them, as it did) instead of the stage giving its height up and the line jumping.
  // The prompt this shot showed, as it last stood: once it goes (Skip, or its receipt has been read) it is still drawn,
  // held, until the next shot, so its place in the card keeps its height (owner, 2026-11-11).
  const [shown, setShown] = useState<{ shot: string; mark: string; putt: ChPuttPromptView | null; recovery: ChRecoveryPromptView | null; start: ReactNode } | null>(null);
  // The putt's Break and slope row: closed until the player opens it, then open for the rest of the round (owner,
  // 2026-11-11). Held here, beside the engine, so it outlives each shot's entry and the move between holes.
  const [puttReadOpen, setPuttReadOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  // A hole turn keeps the leaving hero mounted, hidden, for a beat after the new one: only the stage on screen sets this
  // or clears it, so the log's hold still finds the stage once the hole has turned.
  const stageEl = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    stageRef.current = el;
    return () => {
      if (stageRef.current === el) stageRef.current = null;
    };
  }, []);
  const [stageHeld, setStageHeld] = useState<number | null>(null);
  // The engine starts a new hole's shots in an effect, a render after the round screen moves on. That render would draw
  // the new hole over the old hole's shots (its review under the new number, its score in the hero), and the turn would
  // run twice. The screen draws the hole the shots belong to until the engine has caught up, so a hole turns once.
  const [shotsOf, setShotsOf] = useState({ shots: t.shotHistory, index: currentHoleIndex });
  if (shotsOf.shots !== t.shotHistory) setShotsOf({ shots: t.shotHistory, index: currentHoleIndex });
  const viewIndex = shotsOf.shots === t.shotHistory ? shotsOf.index : currentHoleIndex;
  const catchingUp = viewIndex !== currentHoleIndex;
  const hole = catchingUp ? holes[viewIndex] : t.currentHole;
  // The engine says "saved" for two seconds, then goes quiet. The line stays on "Round saved" for as long as what is on
  // screen is exactly what the server acknowledged: the same hole and the same shot list (the engine replaces the list
  // on every shot, edit, undo and hole change, so any of those drops the claim until the next acknowledgement).
  const [acked, setAcked] = useState<{ hole: number; shots: ShotRecord[] } | null>(null);
  if (t.autoSaveStatus === 'saved' && hole && (acked?.hole !== hole.number || acked.shots !== t.shotHistory)) {
    setAcked({ hole: hole.number, shots: t.shotHistory });
  }
  // Which way the round just moved (owner, 2026-10-31: the move on after a hole was "very off"): a later hole turns in
  // from the right, an earlier one from the left. Read during the render that changes the hole, before the effect.
  const lastHole = useRef(viewIndex);
  const holeDir: 1 | -1 = viewIndex >= lastHole.current ? 1 : -1;
  useEffect(() => {
    lastHole.current = viewIndex;
  }, [viewIndex]);
  useEffect(() => {
    if (!savedNote) return;
    const id = window.setTimeout(() => setSavedNote(null), 4000);
    return () => window.clearTimeout(id);
  }, [savedNote]);

  const jump = onNavigateToHole
    ? (index: number) => {
        // The player's own move to another hole says nothing about the save, even when the move lands a render later
        // (the unsaved-shots sheet asks first).
        setSavingHole(null);
        setSavedNote(null);
        t.handleNavigateToHole(index);
      }
    : undefined;
  // Swipe sideways on the hole to turn to the one played before or after it (owner, 16 Dec 2026; lib/tab-swipe.ts): the
  // hole follows the finger, and past 40% of the width or flicked it turns with the selection tick through `jump`, the
  // strip's own handler, so what saves and the unsaved-shots question are exactly a tap's. A turn the question holds
  // back springs home. Only the hole turns: on a phone its drawing is the whole header (a picture whose tap opens the
  // course view; a swipe on it swallows that tap), while the course view's pannable map and shot panel are a separate
  // sheet the swipe never reaches. The shot log keeps its own touches (`data-ch-no-pager`), the strip and the entry card
  // stay put, the left edge stays Back's, and the strip is the way by tap and VoiceOver.
  const phone = useChPhone();
  const reducedMotion = useChReducedMotion();
  const turnArea = useRef<HTMLElement | null>(null);
  const bodyEl = useCallback((el: HTMLDivElement | null) => {
    turnArea.current = el?.querySelector<HTMLElement>(':scope > .ch-rt-turn') ?? null;
  }, []);
  // One predicate for the swipe and for its `touch-action: pan-y` (`data-ch-hole-swipe` on the body, rounds-track.css),
  // so the swipe is never live without the browser handing it the sideways finger.
  const holeSwipeOn = phone && !!hole && !!jump;
  const swipeTo = holeSwipeTargets(viewIndex, holes.map((h) => h.score), startHole);
  useTabSwipe(turnArea, {
    pageKey: String(hole?.number ?? ''),
    canPrev: swipeTo.prev != null,
    canNext: swipeTo.next != null,
    onTurn: (dir) => {
      // Not while a holed hole saves (the Back to hole action is off then too): it springs home.
      const to = holeSwipeTurnTo(dir, swipeTo, { saving: t.holeCheckpointStatus === 'saving' });
      if (to == null || !jump) return false;
      jump(to);
      // Unsaved input asks first (UnsavedSheet): the hole has not turned, so it goes home.
      return !t.resultOfShot;
    },
    reduced: reducedMotion,
    enabled: holeSwipeOn,
  });

  if (!hole) {
    return (
      <div className="ch-rt ch-rt--empty" role="alert" data-ch-code="CH-11207">
        <p>This hole didn&rsquo;t load. Go back to Rounds and continue the round from there.</p>
      </div>
    );
  }

  const holedOut = t.shotHistory.length > 0 && t.shotHistory[t.shotHistory.length - 1]?.result === 'hole';
  // The next hole to play, in play order (a shotgun start's wraps past the card's last hole).
  const frontier = frontierIndex(holes.length, startHole, (i) => holes[i]!.score !== null);
  // Not while the screen is catching up with a move the round screen has made: that render is about to turn the hole.
  const backTo = holedOut && !catchingUp && !!onNavigateToHole && frontier >= 0 && frontier !== viewIndex ? { index: frontier, number: holes[frontier]!.number } : null;
  const stats = holedOut ? calculateHoleStats(t.shotHistory, hole) : null;
  if (savingHole && savingHole.index !== viewIndex) {
    setSavingHole(null);
    setSavedNote({ ...savingHole, on: viewIndex });
  }
  const far = heroDistance(t.distanceToHole, t.distanceUnit, distancePref);
  const liveState = t.autoSaveStatus !== 'idle' ? t.autoSaveStatus : t.autoSaveHeldOnDevice ? 'device' : t.autoSaveSyncing ? 'syncing' : 'idle';
  const heldSaved = liveState === 'idle' && acked?.hole === hole.number && acked.shots === t.shotHistory ? 'saved' : liveState;
  // While a holed hole is being saved, or after that save failed ("kept on this device", CH-11003), the line never says
  // "Round saved": the hole's own save is the truth then. Device, syncing and retrying still agree with it, so they stay.
  // Nor while a finished hole is still waiting on this phone: then the round is on the phone, whatever this shot's save said.
  const quiet = heldSaved === 'saved' && t.holeCheckpointStatus !== 'idle' ? 'idle' : heldSaved;
  const saveState = signedOut ? 'signin' : waitingHoles.length > 0 && (quiet === 'idle' || quiet === 'saved') ? 'device' : quiet;
  const meta = [round.teeLabel && `${round.teeLabel} tees`, round.type && TYPE_LABEL[round.type]].filter(Boolean).join(' · ');
  const atStart = !!startPrompt && isRoundStartMoment({ holeScores: holes.map((h) => h.score), currentHoleIndex: viewIndex, startHole, shotCount: t.shotHistory.length });
  const asking = !!(puttAsk || recoveryAsk || atStart);
  const shotKey = `${hole.number}:${t.currentShot}`;
  // What is on show, by what it says, so the copy held for later is the prompt as the player last saw it.
  const mark = [puttAsk && `${puttAsk.key}|${puttAsk.saved}|${puttAsk.counter}`, recoveryAsk && `${recoveryAsk.key}|${recoveryAsk.saved}`, atStart && 'start'].filter(Boolean).join(';');
  if (asking && (shown?.shot !== shotKey || shown.mark !== mark)) setShown({ shot: shotKey, mark, putt: puttAsk, recovery: recoveryAsk, start: atStart ? startPrompt : null });
  const held = !asking && shown?.shot === shotKey ? shown : null;
  const prompts = asking ? (
    <>
      {atStart && startPrompt}
      {puttAsk && <PuttMissPrompt prompt={puttAsk} pref={distancePref} />}
      {recoveryAsk && <RecoveryPrompt prompt={recoveryAsk} />}
    </>
  ) : held ? (
    <AskHeld.Provider value={true}>
      <div className="ch-rt-held" aria-hidden="true" inert>
        {held.start}
        {held.putt && <PuttMissPrompt prompt={held.putt} pref={distancePref} />}
        {held.recovery && <RecoveryPrompt prompt={held.recovery} />}
      </div>
    </AskHeld.Provider>
  ) : undefined;
  // A holed hole, as the card and the bar show it: its shots where the shot was, Undo on the bar's key, and in Next shot's
  // place the way on (CH-11910), or the hole-out words held while the hole saves.
  const saving = t.holeCheckpointStatus === 'saving';
  const reviewRound = frontier < 0 && !catchingUp ? onReviewRound : undefined;
  const go = jump ?? t.handleNavigateToHole;
  const review: ChHoleReviewView | null = stats
    ? {
        content: (
          <HoleReview
            hole={hole}
            shots={t.shotHistory}
            pref={distancePref}
            checkpointStatus={t.holeCheckpointStatus}
            showUndoConfirm={t.showUndoConfirm}
            undoSaving={t.undoSaving}
            undoError={t.state.undoError}
            dispatch={t.dispatch}
            onEditShot={t.handleEditShot}
            onRetryCheckpoint={t.handleRetryHoleCheckpoint}
            onUndoLastShot={t.handleUndoLastShot}
          />
        ),
        score: stats.score,
        busy: saving || t.undoSaving,
        action: backTo
          ? { // A hole still saving, or that couldn't be kept, was just finished: the next one hasn't been played, so nothing to go back to.
              label: `${t.holeCheckpointStatus === 'idle' ? 'Back' : 'Go'} to hole ${backTo.number}`, icon: ArrowRight, disabled: saving, onClick: () => go(backTo.index) }
          : reviewRound
            ? { label: 'Review and post', icon: Send, disabled: saving || t.undoSaving, onClick: reviewRound }
            : null,
      }
    : null;

  return (
    <div className="ch-rt-q">
      <main className="ch-rt" data-ui="clubhouse">
        <header className="ch-rt-top">
          {onExit ? (
            <button data-ctl="CTL-P011-130" type="button" className="ch-rt-pill" data-ch-press="" onClick={onExit}>
              <Icon icon={X} size={16} />
              <span>Exit</span>
            </button>
          ) : (
            <span />
          )}
          <div className="ch-rt-top__c">
            <h1>
              {round.course}
              <span className="ch-sr-only">, hole {hole.number}</span>
            </h1>
            {meta && (
              <span>
                <TeeSwatch color={round.teeColor} />
                {meta}
              </span>
            )}
          </div>
          {onOpenScorecard ? (
            <button data-ctl="CTL-P011-131" type="button" className="ch-rt-pill ch-rt-pill--card" data-ch-press="" onClick={onOpenScorecard}>
              {/* Named by the word it shows: "Scorecard" on a desk, "Card" on a phone (the other is display:none), so a voice
                  user says what they see (axe label-content-name-mismatch, audit 10 Dec 2026). */}
              <Icon icon={Table2} size={16} />
              <span className="ch-rt-pill__l">Scorecard</span>
              <span className="ch-rt-pill__s">Card</span>
            </button>
          ) : (
            <span />
          )}
        </header>
        {statusSlot}
        <TrackStrip holes={holes} current={viewIndex} startHole={startHole} onJump={jump} />

        <div className="ch-rt-body" ref={bodyEl} data-ch-hole-swipe={holeSwipeOn ? '' : undefined}>
          {/* A hole change turns the page (owner, 2026-10-31): the hole and its map slide in from the side the round is
              moving to (Swap `slide`, the D-64 settle spring), and the card's words turn with them inside the card. The
              strip above, the card and the bar under it stay where they are (owner, 2026-11-11: nothing moves under the
              thumb). Reduced motion and Animations off swap at once. */}
          <Swap kind="slide" dir={holeDir} swapKey={hole.number} className="ch-rt-turn">
          <section className="ch-rt-hero" aria-label={`Hole ${hole.number}`}>
            {/* Board 3: the drawn hole is the hero; tapping it opens the course view (board 3b). */}
            <div className="ch-rt-hero__stage" ref={stageEl} style={stageHeld != null ? { flex: `0 0 ${stageHeld}px` } : undefined}>
            {/* The map and the shot log are sections (GAP-S-10): a drawing that throws is named in place and scoring goes on.
                Never ShotEntry, whose card and keys must always be there. Keyed by hole, so the next hole draws afresh. */}
            <SectionBoundary key={hole.number} surface="rounds.track.map" label="The hole map" code="CH-11291">
            <button data-ctl="CTL-P011-132" type="button" className="ch-rt-hero__map" aria-haspopup="dialog" aria-label={`Course view of hole ${hole.number}`} onClick={() => setCourseOpen(true)}>
              <HoleMap hole={hole} shots={t.shotHistory} pending={!holedOut} frame="wide" />
              <HoleMap hole={hole} shots={t.shotHistory} pending={!holedOut} frame="tall" />
            </button>
            </SectionBoundary>
            <div className="ch-rt-hero__main">
              <div className="ch-rt-hero__k">
                <b className="ch-rt-hno">
                  <em>Hole</em>
                  {hole.number}
                </b>
                <span className="ch-rt-hmeta">
                  <b>Par {hole.par}</b>
                  {hole.yardage ? (
                    <i>
                      {heroDistance(hole.yardage, 'yards', distancePref).figure} {distancePref === 'meters' ? 'm' : 'yds'}
                    </i>
                  ) : null}
                </span>
              </div>
              <div className="ch-rt-hero__foot">
                {stats ? (
                  <div className="ch-rt-hero__done">
                    <ScoreMark score={stats.score} par={hole.par} />
                    <div>
                      <b>{scoreName(stats.score, hole.par)}</b>
                      <span>
                        {stats.score} strokes · {stats.putts} {pluralWord(stats.putts, 'putt')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="ch-rt-hero__dist">
                    <span className="ch-rt-hero__shot">
                      Shot {t.currentShot}
                      <em>{shotKind(t.shotType)}</em>
                    </span>
                    <b>{far.figure}</b>
                    <em>{far.words}</em>
                  </div>
                )}
                {onAutoSave && (saveState !== 'idle' || offline) && (
                  // CH-11901: where the round's shots are, beside the readout (board 3), in words: retrying on its own
                  // when a save fails, and never "saved" before the server said so.
                  <p className={'ch-rt-sync is-' + (offline ? 'device' : saveState)} role="status" data-ch-code="CH-11901">
                    {offline ? (
                      <Icon icon={CloudOff} size={13} />
                    ) : saveState === 'error' ? (
                      <Icon icon={CloudOff} size={13} />
                    ) : saveState === 'saved' ? (
                      <Icon icon={Check} size={13} />
                    ) : saveState === 'device' || saveState === 'syncing' || saveState === 'signin' ? (
                      <Icon icon={Smartphone} size={13} />
                    ) : (
                      <Spinner size="sm" />
                    )}
                    <span>{offline ? SAVE_WORDS.offline : SAVE_WORDS[saveState as Exclude<typeof saveState, 'idle'>]}</span>
                  </p>
                )}
              </div>
            </div>
            </div>
            {/* Mid-hole a recorded shot opens from the log (Fairway's shot pills); once holed, the hole review is the one way in. */}
            <SectionBoundary key={hole.number} surface="rounds.track.shots" label="The shots on this hole" code="CH-11291">
            <ShotLog
              onOpenChange={(open) => setStageHeld(open ? (stageRef.current?.getBoundingClientRect().height ?? null) : null)}
              shots={t.shotHistory}
              pref={distancePref}
              onEdit={holedOut ? undefined : t.handleEditShot}
              editDisabled={t.undoSaving || t.editSaving}
              saved={savedNote?.on === viewIndex ? noteWords(savedNote, waitingHoles) : null}
            />
            </SectionBoundary>
          </section>
          </Swap>

          {/* One card and one bar for the whole round (ShotEntry): Next shot changes what the card asks, and holing out
              settles the hole's review in where the shot was, with its actions on the bar's keys. Never remounted, so
              neither is ever absent and the key just tapped is the key still there. */}
          <ShotEntry
              currentHole={hole}
              currentShot={t.currentShot}
              shotHistory={t.shotHistory}
              isTeeShot={t.isTeeShot}
              isPutting={t.isPutting}
              isApproachOrAroundGreen={t.isApproachOrAroundGreen}
              usedDriver={t.usedDriver}
              resultOfShot={t.resultOfShot}
              missDirection={t.missDirection}
              puttBreak={t.puttBreak}
              puttSlope={t.puttSlope}
              puttMissTags={t.puttMissTags}
              approachMissDirection={t.approachMissDirection}
              distanceToHole={t.distanceToHole}
              distanceUnit={t.distanceUnit}
              distanceAfterShot={t.distanceAfterShot}
              distanceAfterUnit={t.distanceAfterUnit}
              undoSaving={t.undoSaving}
              showUndoConfirm={t.showUndoConfirm}
              undoError={t.state.undoError}
              distanceInputRef={t.distanceInputRef}
              dispatch={t.dispatch}
              pref={distancePref}
              ready={t.isReadyForNextShot()}
              onResultSelect={t.handleResultSelect}
              onNextShot={t.handleNextShot}
              onAddPenalty={t.handleAddPenalty}
              onUndoLastShot={t.handleUndoLastShot}
              tapIn={t.tapIn}
              onTapIn={t.handleTapIn}
              puttReadOpen={puttReadOpen}
              onPuttReadOpen={setPuttReadOpen}
              prompts={prompts}
              asking={asking}
              holeDir={holeDir}
              review={review}
            />
        </div>

        <CourseView
          open={courseOpen}
          onClose={() => setCourseOpen(false)}
          holes={holes}
          current={viewIndex}
          shotsFor={(i) => (i === viewIndex ? t.shotHistory : (holeShots?.(i) ?? null))}
          pending={holedOut ? null : { shot: t.currentShot, kind: t.shotType }}
          ball={{ value: t.distanceToHole, unit: t.distanceUnit }}
          pref={distancePref}
        />
        <UnsavedSheet open={t.pendingNavHoleIndex !== null} onStay={() => t.setPendingNavHoleIndex(null)} onDiscard={t.confirmDiscardAndNavigate} />
        <PenaltySheet
          open={t.showPenaltyModal}
          holeNumber={hole.number}
          currentShot={t.currentShot}
          penaltyType={t.penaltyType}
          penaltyOrigin={t.state.penaltyOrigin}
          lastEnteredShot={t.shotHistory[t.shotHistory.length - 1] ?? null}
          currentLie={t.currentLie}
          currentDistance={t.distanceToHole}
          currentUnit={t.distanceUnit}
          par={hole.par}
          usedDriver={t.usedDriver}
          pref={distancePref}
          dispatch={t.dispatch}
          onConfirm={t.confirmPenalty}
        />
        {/* Mounted once a shot has been edited and kept, so closing slides the sheet out (useDialogLifetime) instead of
            dropping it in one frame (audit A-18); the last shot and form stay while it leaves. */}
        {lastEdit && (
          <EditShotSheet
            open={editOpen}
            inserting={lastEdit.inserting}
            shot={lastEdit.shot}
            form={lastEdit.form}
            hole={{ holeNumber: hole.number, par: hole.par, yardage: hole.yardage }}
            shots={t.shotHistory}
            showDeleteConfirm={t.showDeleteConfirm}
            saving={t.editSaving}
            error={t.editError}
            dispatch={t.dispatch}
            onClose={t.handleCloseEditModal}
            onSave={t.handleSaveEditedShot}
            onDelete={t.handleDeleteShot}
            onInsertBefore={t.handleInsertBefore}
          />
        )}
      </main>
    </div>
  );
}
