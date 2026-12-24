'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DataGapAsk } from '@/lib/coachhelm/data-gap/asks';
import { localDayIso } from '@/lib/golf/local-day';
import { useNewRoundSession } from '@/lib/golf/round-session/use-new-round-session';
import { normalizeStartHole } from '@/lib/golf/round-session/play-order';
import { browserSharePorts } from '../../../live/share-ports';
import { haptic } from '../../../lib/haptics';
import { useToast } from '../../../ui/Toast';
import { RoundEntrySkeleton } from '../setup/RoundEntrySkeleton';
import { clearSetupDraft, useSetupDraftKey } from '../setup/draft';
import { RoundSetup } from '../setup/RoundSetup';
import type { ChSetupPorts, ChSetupQualifier } from '../setup/shape';
import { useChCourseNudge } from './CourseNudge';
import { reasonText } from './labels';
import { InProgressConflictDialog } from './InProgressConflictDialog';
import { useRoundPorts } from './ports';
import { RecoveryHost, RoundRuntime, type RoundRuntimeRoutes } from './RoundRuntime';
import { useRoundDoneKey } from './use-done-key';
import { useOpenRound } from './use-open-round';
import { ENGINE_ROUTES } from './routes';
import { useStartShare } from './start-share';
import { roundHeading, trackingRound, type ChRoundSession } from './session';
import { afterSavedCourseStart, libraryCourseWithTees, readCourseGlances, SETUP_READ_PORTS, startRefusal, toStartForm } from './setup-reads';
import type { ChCourseGlance } from '../../../data/course-glance';
import { canvasScrollNow } from '../../../lib/smooth-scroll';

const LIBRARY = '/golf/dashboard/rounds';

const LOG_SOURCE = { component: 'ClubhouseNewRound', route: `${LIBRARY}/new` };
const ROUTES: RoundRuntimeRoutes = { library: LIBRARY, review: (roundId) => `${LIBRARY}/${roundId}` };

/**
 * /golf/dashboard/rounds/new in Clubhouse (P011, ROUNDS_PLAN steps 3 to 5): setup, then the round, over the new-round
 * engine (`useNewRoundSession`). The setup screen holds its own form and hands the whole of it to the engine's
 * `start(form)`; from there the engine owns the round and `step` says which screen is up. Every outcome the engine can
 * reach has a Clubhouse state: a saved round found on the device (CH-11512), a round already in progress for this
 * course and date (CH-11514), the refusals of a start (CH-11007, CH-11014 to CH-11016, CH-11907), the round's own
 * sheets and banners, and a closed qualifier (CH-11516). See `RoundRuntime`.
 *
 * CoachHelm's one-tap data prompts ride along when the route hands them in (flags off: nothing is passed and the round is
 * what it was): the putt-miss asks (`dataGapAsks`, CH-11960), and with `dataPromptsV2` the recovery tap (CH-11961) and the
 * course nudge (CH-11962), whose pick the engine sends as the round's course with its next update.
 *
 * The player's open qualifiers come from the route, read on the server (`qualifiers`, null when they didn't load,
 * CH-11211; PMAC-03), so the form is there from the first paint and Try again (a refresh) reads them again.
 */
export function NewRound({
  playerId,
  qualifiers,
  dataGapAsks,
  dataPromptsV2 = false,
}: {
  playerId: string;
  qualifiers: ChSetupQualifier[] | null;
  dataGapAsks?: readonly DataGapAsk[];
  dataPromptsV2?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const { ports, capture, conflictBanner } = useRoundPorts();
  // Who sees the round live, as setup showed it, set on the round before it opens (CH-16689).
  const { choose: chooseShare, settle: settleShare, ports: sharePorts } = useStartShare(browserSharePorts);
  const engine = useNewRoundSession({ playerId, ports, routes: ENGINE_ROUTES, logSource: LOG_SOURCE, beforeTracking: settleShare });
  // A Done key over the number pad for the whole round, setup to submit, sheets included (use-done-key.ts).
  useRoundDoneKey();
  // A toast's Retry, and the setup screen's ports, are made once and outlive the render that made them, so what they
  // call is the latest engine (its `start` reads the state it was rendered with) and never the first one.
  const latest = useRef(engine);
  latest.current = engine;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const routerRef = useRef(router);
  routerRef.current = router;

  // Today is the device's day, the day the engine's own future-date gate reads (`localDayIso`), so a date the setup
  // offers is never one the engine then refuses. It is known after hydration, as the server has no device day.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(localDayIso()), []);

  // P-7 4.6: the player's history at each course, beside a picked course; read once, best-effort.
  const [glances, setGlances] = useState<Record<string, ChCourseGlance> | null>(null);
  useEffect(() => {
    let alive = true;
    void readCourseGlances(playerId).then((g) => alive && setGlances(g));
    return () => {
      alive = false;
    };
  }, [playerId]);

  // Offline as the engine reads it: the browser says so and the connection probe agrees (WKWebView reports false on
  // networks that are reachable, so `navigator.onLine` alone would refuse a start that would work).
  const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false && !latest.current.connectionStatus.isConnected;

  const setupPorts = useMemo<ChSetupPorts>(
    () => ({
      ...SETUP_READ_PORTS,
      start: async (form, share) => {
        chooseShare(share);
        // A course typed in by hand that the library has, with tees: the round would have no tee, so pick it from the list.
        const inLibrary = await libraryCourseWithTees(form.pick);
        if (inLibrary) {
          return { ok: false, error: `${inLibrary.name} is in the course list with its tees. Choose it there, so your round keeps its tee.`, kind: 'final' };
        }
        const result = await latest.current.start(toStartForm(form));
        if (result.ok) {
          // A round from one of the player's saved courses: its use is noted, and one with no library course behind it
          // is offered to the library, as Fairway's saved-course start does. Both best-effort, never awaited.
          if (form.pick?.savedId) afterSavedCourseStart(form);
          return { ok: true, data: { roundId: result.roundId } };
        }
        const { open, ...refusal } = startRefusal(result);
        if (open) {
          // CH-11907: the qualifier's round is already under way, so it opens; starting is refused for good.
          toastRef.current({ title: 'You already have a round in progress for this qualifier', body: 'Opening it.', code: 'CH-11907' });
          routerRef.current.push(`${LIBRARY}/continue/${open}`);
        }
        return refusal;
      },
    }),
    [chooseShare],
  );

  // ── The round already in progress for this course and date (CH-11514) ──
  // The engine's Discard runs only once it holds the confirm step (`discardConfirming`), and the dialog keeps that
  // step to itself, so the confirm is committed first and the discard runs from the render that has it.
  const [conflictAttempt, setConflictAttempt] = useState<'discard' | 'new' | null>(null);
  const discardWanted = useRef(false);
  useEffect(() => {
    if (discardWanted.current && engine.discardConfirming && engine.inProgressConflict) {
      discardWanted.current = false;
      void latest.current.handleConflictConfirmDiscard();
    }
  });
  useEffect(() => {
    if (conflictAttempt === 'discard' && !engine.inProgressConflict) setConflictAttempt(null);
  }, [conflictAttempt, engine.inProgressConflict]);
  // "Start a new round" closes the dialog and starts again; if that start is refused, the dialog is gone, so it is a toast.
  useEffect(() => {
    if (conflictAttempt !== 'new' || !engine.error || engine.step !== 'setup') return;
    haptic('error');
    toastRef.current({
      tone: 'error',
      title: `Couldn’t start your round at ${engine.setupData.courseName || 'the course'}`,
      body: reasonText(engine.error) ?? 'Nothing was saved yet. Start it again from setup.',
      code: 'CH-11007',
    });
    engine.setError('');
    setConflictAttempt(null);
  }, [conflictAttempt, engine, engine.error, engine.step]);
  useEffect(() => {
    if (conflictAttempt === 'new' && engine.step !== 'setup') setConflictAttempt(null);
  }, [conflictAttempt, engine.step]);

  const tracking = engine.step === 'tracking' || engine.step === 'submitting';
  // The saved round's id lives in a ref, current at the next render after the first save.
  useOpenRound({ playing: tracking && !engine.completedRoundId, roundId: engine.savedRoundIdRef.current, course: engine.setupData.courseName, hole: engine.holes[engine.currentHoleIndex]?.number ?? engine.currentHoleIndex + 1 });
  // The setup kept for this tab is spent once a round is under way (however it started: setup, or the in-progress
  // dialog's Start a new round), and again once it posts.
  const draftKey = useSetupDraftKey(playerId);
  useEffect(() => {
    if (tracking || engine.completedRoundId) clearSetupDraft(draftKey);
  }, [tracking, engine.completedRoundId, draftKey]);
  // The setup and the round are different screens on one address: the new one opens at its top.
  useEffect(() => {
    canvasScrollNow(0);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [tracking]);

  // The course nudge (Slice 8b): a pick sets the course the engine sends with every partial and final write (the round RPCs keep
  // it with COALESCE), as Fairway's does.
  const { resolvedCourseIdRef } = engine;
  const linkRoundCourse = useCallback(
    (courseId: string) => {
      resolvedCourseIdRef.current = courseId;
    },
    [resolvedCourseIdRef],
  );
  const courseNudge = useChCourseNudge({
    enabled: dataPromptsV2,
    // A course picked or resolved on the device, or one the server linked at the start (a typed name the library matched).
    hasCourse: resolvedCourseIdRef.current != null || engine.startLinkedCourseId != null,
    courseName: engine.setupData.courseName,
    onLink: linkRoundCourse,
  });

  const completed = engine.completedHoleStats[engine.currentHoleIndex];
  const activeHoleShots = completed?.shots ?? engine.inProgressShotsByHole[engine.currentHoleIndex] ?? [];
  // L-036: the Reload banner and the conflict toast said the same thing at once; the banner wins.
  useEffect(() => conflictBanner(engine.roundConflictBlocked), [conflictBanner, engine.roundConflictBlocked]);
  const session: ChRoundSession = {
    round: trackingRound(engine.setupData),
    heading: roundHeading(engine.setupData),
    holes: engine.holes,
    currentHoleIndex: engine.currentHoleIndex,
    startHole: normalizeStartHole(engine.setupData.startHole, engine.holes.length),
    setCurrentHoleIndex: engine.setCurrentHoleIndex,
    completedHoleStats: engine.completedHoleStats,
    activeHoleShots,
    activeShotNumber: activeHoleShots.length > 0 ? activeHoleShots.length + 1 : 1,
    onHoleComplete: engine.handleHoleComplete,
    onHoleStatsUpdate: engine.handleHoleStatsUpdate,
    onSaveShot: engine.handleSaveShot,
    onAutoSave: engine.handleAutoSave,
    autoSaveDisabled: engine.step === 'submitting' || !!engine.completedRoundId,
    waitingHoles: engine.waitingHoles,
    signedOut: engine.signedOut,
    // Before its first save the round has no page of its own: New round offers the copy on this phone.
    resumeHref: engine.savedRoundIdRef.current ? `${LIBRARY}/continue/${engine.savedRoundIdRef.current}` : LOG_SOURCE.route,
    error: engine.error,
    setError: engine.setError,
    roundConflictBlocked: engine.roundConflictBlocked,
    offline,
    engineExitOpen: engine.showExitModal,
    setEngineExitOpen: engine.setShowExitModal,
    saveForLater: engine.handleSaveForLater,
    deleteRound: engine.handleDeleteRound,
    pendingFinalStats: engine.pendingFinalStats,
    showFinishConfirm: engine.showFinishConfirm,
    setShowFinishConfirm: engine.setShowFinishConfirm,
    submit: engine.handleRoundSubmit,
    nineToFinish: engine.setupData.roundType === 'qualifier' ? null : engine.nineToFinish,
    finishAsNine: engine.handleFinishAsNine,
    finishingNine: engine.finishingNine,
    submitting: engine.step === 'submitting',
    completedRoundId: engine.completedRoundId,
    qualifierClosed: engine.qualifierClosed,
    submitRetry: engine.handleSubmitRetry,
    submitGoBack: engine.handleSubmitGoBack,
    submitSaveAndExit: engine.handleSubmitSaveAndExit,
    submitDiscard: engine.handleSubmitDiscard,
    saveAsPractice: engine.handleSaveAsPractice,
    recovery: { open: engine.showNewRoundRecovery, data: engine.newRoundRecoveryData, restoring: engine.isRestoringRecovery },
    restoreRecovery: engine.handleRestoreRecovery,
    discardRecovery: engine.handleDiscardRecovery,
    closeRecovery: () => engine.setShowNewRoundRecovery(false),
    dataGapAsks,
    recoveryPrompt: dataPromptsV2,
    courseNudge,
  };

  const conflict = engine.inProgressConflict;
  return (
    <>
      {tracking ? (
        <RoundRuntime
          session={session}
          capture={capture}
          routes={ROUTES}
          errorsHeld={session.recovery.open || !!conflict}
          // The saved round's id lives in a ref: it is current at any render after the first save, which is when the sheet can open.
          sharing={{ roundId: engine.savedRoundIdRef.current, type: session.round.type ?? 'practice', ports: sharePorts }}
        />
      ) : today === null ? (
        // The device's day, known only after hydration: one frame on a push, the hydration wait on a direct load.
        <RoundEntrySkeleton />
      ) : (
        <RoundSetup
          ports={setupPorts}
          liveShare={browserSharePorts}
          qualifiers={qualifiers}
          today={today}
          backHref={LIBRARY}
          onStarted={() => undefined}
          preselectQualifierId={params.get('qualifier')}
          preselectCourseId={params.get('course')}
          glances={glances}
          isOffline={offline}
          viewerId={playerId}
        />
      )}
      <RecoveryHost
        recovery={session.recovery}
        error={engine.error}
        setError={engine.setError}
        onRestore={() => latest.current.handleRestoreRecovery()}
        onDiscard={() => latest.current.handleDiscardRecovery()}
        onClose={() => latest.current.setShowNewRoundRecovery(false)}
      />
      <InProgressConflictDialog
        open={!!conflict}
        course={engine.setupData.courseName || null}
        scoredHoles={conflict?.scoredHoles ?? 0}
        holesTotal={engine.holesPerRound}
        updatedAt={conflict?.updatedAt ?? null}
        busy={engine.conflictActionBusy}
        error={conflict && conflictAttempt === 'discard' && engine.error ? engine.error : null}
        onResume={() => latest.current.handleConflictResume()}
        onStartSeparate={() => {
          setConflictAttempt('new');
          latest.current.setError('');
          void latest.current.handleConflictStartNewRound();
        }}
        onDiscard={() => {
          setConflictAttempt('discard');
          latest.current.setError('');
          discardWanted.current = true;
          latest.current.setDiscardConfirming(true);
        }}
        onClose={() => {
          latest.current.setInProgressConflict(null);
          latest.current.setDiscardConfirming(false);
          setConflictAttempt(null);
        }}
      />
    </>
  );
}
