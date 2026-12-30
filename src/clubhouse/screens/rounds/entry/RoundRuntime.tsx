'use client';

import { Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { haptic } from '../../../lib/haptics';
import { hapticPrepare } from '../../../lib/haptic-prepare';
import { CH_DUR_MS } from '../../../lib/motion';
import { chMotionModeNow } from '../../../lib/reduced-motion';
import { chPushTo } from '../../../lib/nav-motion';
import { chReport } from '../../../lib/track';
import { useAction, type ActionResult, type ServerResult } from '../../../lib/use-action';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { ExitSheet, RoundCompleteSheet, ScorecardSheet, SubmitOverlay } from '../track/round-sheets';
import { useRoundSharing } from '../track/LiveShareSheet';
import type { LiveRoundType } from '../../../live/model';
import type { LiveSharePorts } from '../../../live/share-ports';
import { RoundTracking } from '../track/RoundTracking';
import { CourseNudge } from './CourseNudge';
import { reasonText } from './labels';
import type { RoundNotices } from './ports';
import { RecoveryDialog } from './RecoveryDialog';
import { ReloadBanner, RoundErrorBanner, SignInBanner } from './ReloadBanner';
import { QUALIFIER_CLOSED_REASON, SaveAsPracticeSheet } from './SaveAsPracticeSheet';
import { cardHoles, outcomeOf, postedScore, recoveryFacts, summaryHoles, type ChRecovery, type ChRoundSession } from './session';
import { useEntryFailureToast } from './failures';
import { SETUP_READ_PORTS } from './setup-reads';
import '../../../styles/rounds-track.css';
import { fetchAhead, invalidatePrefetchTabs } from '../../../shell/use-prefetch-tabs';

/** After a round posts, its review opens once the check has had a moment (the legacy overlay counted three seconds). */
export const POSTED_OPEN_MS = 2500;
/** MO-1: the sheet fades as the review opens; a review not showing this long after (offline, a failed fetch) brings it back. */
export const REVIEW_STUCK_MS = 4000;
/**
 * W2: the posted check's ink starts this long after its ring, the marks beat less the release beat (80 ms), so the two read
 * as one stroke; `rounds-track.css` delays the ink by the same calc of the tokens, and the success haptic waits for it.
 */
export const POSTED_INK_DELAY_MS = CH_DUR_MS.marks - CH_DUR_MS.release;
/** The review a posted round opens carries this, so the review knows it was just posted and lets its card settle in once (card/just-submitted.ts). */
const JUST_SUBMITTED = '?just=submitted';
/** Submitting for this long says it is slow and names a way out (the legacy overlay's 15 second escape). CH-11909. */
export const SUBMIT_SLOW_MS = 15_000;

type Capture = <T>(run: () => Promise<T>) => Promise<{ value?: T; thrown?: unknown; notices: RoundNotices }>;

/** What an action of the round tells useAction beyond success: where it was asked, and whether its outcome is still to come. */
interface Meta {
  via?: 'exit' | 'closed';
  /** The engine reports the outcome itself (it leaves the screen, or sets its `error`): nothing to say yet. */
  pending?: boolean;
  /** The failure is a line on the sheet that asked, not a toast. */
  inline?: boolean;
}
const errorOf = (result: ActionResult<unknown>) => (result.success ? undefined : result.error);

/** An action of the round that reports its outcome somewhere other than a toast. */
type Running = 'exit-discard' | 'closed-discard' | 'practice' | null;
type Failed = { kind: 'exit-discard' | 'practice'; error: string } | null;

/** How the engine's own screen-wide routes look to the round: where a round goes to be reviewed, and where Rounds is. */
export interface RoundRuntimeRoutes {
  library: string;
  review: (roundId: string) => string;
}

/**
 * The round, once it is being played: the shot screen, and everything the round owns around it. It is written over a
 * `ChRoundSession`, so the new-round and the continue screens share it (ROUNDS_PLAN step 5): the Exit sheet (Save for
 * later, Keep playing, Discard), the scorecard, the finished round and its submit, the closed-qualifier sheet, the
 * reload and error banners, and what to do when a save or a discard fails.
 *
 * Every action reads the latest session through a ref. A toast's Retry runs the action as it was first made, so a
 * handler closed over an earlier render would save with that render's round id and state; and each action that must
 * not run twice (a Retry can overlap a tap) holds its own in-flight ref, because `useAction`'s guard is state that
 * the retrying closure never sees. Failures of the actions with a place of their own are drawn there: Discard on
 * the Exit sheet in its question (CH-11006), a change to practice on its sheet (CH-11012); Save for later and a
 * Discard from the closed-qualifier sheet are toasts with Retry (CH-11010, CH-11011).
 */
export function RoundRuntime({
  session,
  capture,
  routes,
  errorsHeld = false,
  roundType,
  sharing,
}: {
  session: ChRoundSession;
  capture: Capture;
  routes: RoundRuntimeRoutes;
  /**
   * A continued round's Change round type row on the Exit sheet: what the round counts as now, and what opens the
   * sheet (the continue screen owns it, CH-11521). The Exit sheet closes first.
   */
  roundType?: { label: string; onChange: () => void };
  /**
   * Live sharing (P-6): the round's id (null until its first save), its type and the ports. The Exit sheet gets a Sharing
   * row and the sheet it opens, only when sharing is there (the live table exists) and the round can be shared.
   */
  sharing?: { roundId: string | null; type: LiveRoundType; ports: LiveSharePorts };
  /** A dialog outside the runtime (the recovery dialog) holds the engine's error line, so no banner says it twice. */
  errorsHeld?: boolean;
}) {
  const router = useRouter();
  const failToast = useEntryFailureToast();
  const s = useRef(session);
  s.current = session;

  const [sheet, setSheet] = useState<'exit' | 'card' | null>(null);
  const [running, setRunning] = useState<Running>(null);
  const [failed, setFailed] = useState<Failed>(null);
  const [reloading, setReloading] = useState(false);
  const [slow, setSlow] = useState(false);
  const saving = useRef(false);
  const discarding = useRef(false);
  const practicing = useRef(false);
  const course = session.round.course;
  const share = useRoundSharing(sharing);

  const exitOpen = sheet === 'exit' || session.engineExitOpen;
  const closedOpen = session.submitting && session.qualifierClosed && !session.completedRoundId;
  // MO-1: the sheet fades as the posted round's review opens (the score travels into its hero).
  const [opening, setOpening] = useState(false);
  const overlayOpen = session.submitting && !closedOpen && !opening;
  // Mounted from the first submit on, so Go back fades it out instead of dropping it in one frame (audit A-18).
  const [submitShown, setSubmitShown] = useState(false);
  if (overlayOpen && !submitShown) setSubmitShown(true);
  const overlayState = session.completedRoundId ? 'done' : session.error && !session.qualifierClosed ? 'failed' : 'saving';
  const finishOpen = !!session.pendingFinalStats && session.showFinishConfirm && !session.submitting;

  // The sentence the closed-qualifier sheet says: the refusal the engine gave when it turned closed. The engine's
  // error is overwritten by a failed change to practice, so it is kept here.
  const [closedReason, setClosedReason] = useState('');
  useEffect(() => {
    if (session.qualifierClosed) setClosedReason((r) => r || session.error || QUALIFIER_CLOSED_REASON);
    else setClosedReason('');
  }, [session.qualifierClosed, session.error]);

  const closeExit = () => {
    setSheet(null);
    s.current.setEngineExitOpen(false);
    setFailed((f) => (f?.kind === 'exit-discard' ? null : f));
  };

  // Save for later (CH-11010): a failed save is a toast with Retry; the navigation that follows a save is the engine's,
  // inside the action, so Retry does it too. It runs with no signal as well: the engine keeps the round on the phone and
  // leaves (CH-11948, RND-C9). `via` is where it was asked: the Exit sheet, or the closed-qualifier sheet.
  const save = useAction<['exit' | 'closed'], Meta>(
    'rounds.saveForLater',
    async (via): Promise<ServerResult<Meta>> => {
      if (saving.current) return { success: false, error: 'busy' };
      saving.current = true;
      try {
        const out = outcomeOf(await capture(() => (via === 'closed' ? s.current.submitSaveAndExit() : s.current.saveForLater())));
        if (out.conflict) return { success: false, error: 'conflict' };
        return out.failed ? { success: false, error: out.reason } : { success: true };
      } finally {
        saving.current = false;
      }
    },
    () => ({ done: '', failed: `Couldn’t save your round at ${course}`, hint: 'Your shots are still on this device. Try again.', code: 'CH-11010', offline: () => false }),
    (result, c) => (errorOf(result) === 'busy' || errorOf(result) === 'conflict' ? { ...c, quiet: true } : { ...c, hint: reasonText(errorOf(result)) ?? c.hint }),
  );

  // Discard. From the Exit sheet a failure is a line in its own question (CH-11006); from the closed-qualifier sheet,
  // which has no question to hold it, a toast with Retry (CH-11011). The new-round engine reports a failed discard
  // only through its `error`, so what the action can't see is finished by the effect below.
  const discard = useAction<['exit' | 'closed'], Meta>(
    'rounds.discardRound',
    async (via): Promise<ServerResult<Meta>> => {
      if (discarding.current) return { success: false, error: 'busy' };
      discarding.current = true;
      s.current.setError('');
      setFailed(null);
      setRunning(via === 'exit' ? 'exit-discard' : 'closed-discard');
      const ran = await capture(() => (via === 'closed' ? s.current.submitDiscard() : s.current.deleteRound()));
      const out = outcomeOf(ran);
      if (out.conflict) {
        discarding.current = false;
        setRunning(null);
        return { success: false, error: 'conflict' };
      }
      if (out.failed) {
        discarding.current = false;
        setRunning(null);
        if (via === 'exit') {
          // The Exit sheet's line owns this failure, so the action is quiet and useAction reports nothing: reported here.
          chReport(ran.thrown ?? new Error(out.reason || 'discard failed'), { surface: 'rounds.entry', action: 'rounds.discardRound', severity: 'high' });
          setFailed({ kind: 'exit-discard', error: reasonText(out.reason) ?? 'It is still saved. Try again, or keep playing.' });
        }
        return { success: false, error: out.reason, data: { via } };
      }
      // The engine leaves the screen when a discard works. A failure it reports only as `error` comes later.
      return { success: true, data: { pending: true } };
    },
    () => ({ done: '', failed: `Couldn’t discard the round at ${course}`, hint: 'It is still saved. Try again, or keep playing.', code: 'CH-11011', offline: () => s.current.offline() }),
    (result, c) => {
      const error = errorOf(result);
      if (error === 'busy' || error === 'conflict' || result.data?.via === 'exit' || result.data?.pending) return { ...c, quiet: true };
      return { ...c, hint: reasonText(error) ?? c.hint };
    },
  );

  // Change to practice (CH-11012): the closed-qualifier sheet's primary. A failure is a line on the sheet.
  const practice = useAction<[], Meta>(
    'rounds.saveAsPractice',
    async (): Promise<ServerResult<Meta>> => {
      if (practicing.current) return { success: false, error: 'busy' };
      practicing.current = true;
      s.current.setError('');
      setFailed(null);
      setRunning('practice');
      const ran = await capture(() => s.current.saveAsPractice());
      const out = outcomeOf(ran);
      if (out.failed && !out.conflict) {
        // Always quiet (the sheet's line says it), so useAction reports nothing: reported here.
        chReport(ran.thrown ?? new Error(out.reason || 'save as practice failed'), { surface: 'rounds.entry', action: 'rounds.saveAsPractice', severity: 'high' });
        practicing.current = false;
        setRunning(null);
        setFailed({ kind: 'practice', error: out.reason ?? 'Your round is still saved. Try again.' });
      }
      return out.failed ? { success: false, error: out.reason, data: { inline: true } } : { success: true, data: { pending: true } };
    },
    () => ({ done: '', failed: 'Couldn’t change this round to practice', code: 'CH-11012', offline: () => s.current.offline() }),
    (_result, c) => ({ ...c, quiet: true }),
  );

  const discardRun = useRef(discard.run);
  discardRun.current = discard.run;

  // An action whose failure comes back as the engine's `error`: pick it up, and give it to the surface that asked.
  useEffect(() => {
    if (!running || !session.error) return;
    const reason = session.error;
    haptic('error');
    // The engine raised this failure only as its `error`, after the action had returned, so nothing has reported it yet.
    chReport(new Error(reason), { surface: 'rounds.entry', action: running === 'practice' ? 'rounds.saveAsPractice' : 'rounds.discardRound', severity: 'high', extra: { via: running } });
    if (running === 'exit-discard') {
      discarding.current = false;
      setFailed({ kind: 'exit-discard', error: reasonText(reason) ?? 'It is still saved. Try again, or keep playing.' });
    } else if (running === 'closed-discard') {
      discarding.current = false;
      // The toast's Retry runs later, so it calls the latest `run`: this render's still holds the `pending` of the
      // attempt that has just failed, and would refuse the retry as a second tap.
      failToast('discard-round', { course, reason, run: () => void discardRun.current('closed') });
    } else {
      practicing.current = false;
      setFailed({ kind: 'practice', error: reasonText(reason) ?? 'Your round is still saved. Try again.' });
    }
    setRunning(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `failToast` and `course` follow the render; the effect runs when an attempt or the engine's error changes
  }, [running, session.error]);

  // A change to practice that worked leaves the closed state; nothing else is left to wait for.
  useEffect(() => {
    if (running === 'practice' && !session.qualifierClosed) {
      practicing.current = false;
      setRunning(null);
    }
  }, [running, session.qualifierClosed]);

  // A round that posted: the success tick, then its review opens. The tick is once per round; the review opens from a
  // timer that only a new round (or leaving) clears, so a redraw with a new router object can't lose the navigation.
  // W2 (motion audit 2026-12-03): the success haptic lands with the drawn check's ink, which starts POSTED_INK_DELAY_MS
  // after the ring (round-sheets SubmitOverlay); with motion reduced or off there is no draw to wait for.
  const routerRef = useRef(router);
  routerRef.current = router;
  const routesRef = useRef(routes);
  routesRef.current = routes;
  const ticked = useRef<string | null>(null);
  // MO-1: the review opens once, by itself or from View round review, through the same push (lib/nav-motion.ts chPushTo):
  // the sheet fades as the score travels into the review's hero over the push's 520 ms. Set while a posted round waits.
  const openReview = useRef<(() => void) | null>(null);
  useEffect(() => {
    const id = session.completedRoundId;
    if (!id) return undefined;
    if (ticked.current !== id) {
      ticked.current = id;
      // Not cleared on cleanup: the tick is once per round (`ticked`), so a re-run must not swallow it.
      // `posted`, the signature that follows the drawn check (`success` unless signatures are on, the tester's switch):
      // its engine wakes now, so it is up when the ink starts. With motion reduced or off there is no draw: at once.
      hapticPrepare('posted');
      if (chMotionModeNow() === 'full') window.setTimeout(() => haptic('posted'), POSTED_INK_DELAY_MS);
      else haptic('posted');
      // Rounds, Stats and Roster held from before the submit would miss the new round (A21).
      invalidatePrefetchTabs();
    }
    // J-4: replace, not push, so Back from the review does not land on a blank New round.
    const href = `${routesRef.current.review(id)}${JUST_SUBMITTED}`;
    // Fetched whole while the tick draws, so the push lands on the review itself, not its skeleton: its hero is the
    // score's target, and a skeleton has none (the carry then plays as a plain push).
    fetchAhead(routerRef.current, href, Date.now());
    let gone = false;
    let stuck = 0;
    const open = () => {
      if (gone) return;
      gone = true;
      window.clearTimeout(t);
      // The figure is taken while the sheet still shows it; then the sheet fades and the review pushes in.
      chPushTo(document.querySelector('.ch-rt-subm'), () => routerRef.current.replace(href), { replaced: true });
      setOpening(true);
      // A review that never came (offline, a failed fetch) brings the sheet back, its button the way on.
      stuck = window.setTimeout(() => {
        gone = false;
        setOpening(false);
      }, REVIEW_STUCK_MS);
    };
    const t = window.setTimeout(open, POSTED_OPEN_MS);
    openReview.current = open;
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(stuck);
      openReview.current = null;
    };
  }, [session.completedRoundId]);

  // Submitting for too long: say so once, with a way out (CH-11909).
  useEffect(() => {
    if (!overlayOpen || overlayState !== 'saving') {
      setSlow(false);
      return undefined;
    }
    const t = window.setTimeout(() => setSlow(true), SUBMIT_SLOW_MS);
    return () => window.clearTimeout(t);
  }, [overlayOpen, overlayState]);

  const banner =
    session.roundConflictBlocked ? (
      <ReloadBanner
        reloading={reloading}
        onReload={() => {
          setReloading(true);
          window.location.reload();
        }}
      />
    ) : session.signedOut && !session.submitting ? (
      <SignInBanner
        leaving={reloading}
        onSignIn={() => {
          setReloading(true);
          window.location.assign(`/golf/login?returnTo=${encodeURIComponent(s.current.resumeHref ?? window.location.pathname)}`);
        }}
      />
    ) : session.error && !errorsHeld && !session.submitting && !exitOpen && running === null ? (
      <RoundErrorBanner message={session.error} onDismiss={() => s.current.setError('')} />
    ) : null;
  const ready =
    session.pendingFinalStats && !session.showFinishConfirm && !session.submitting ? (
      <div className="ch-rt-note" data-ch-code="CH-11910">
        <Icon icon={Send} size={15} />
        <span>
          <b>All holes are in.</b> Review the round, then post it.
        </span>
        <Button data-ctl="CTL-P011-077" variant="secondary" size="sm" onClick={() => s.current.setShowFinishConfirm(true)}>
          Review and post
        </Button>
      </div>
    ) : null;

  const card = cardHoles(session.holes, session.completedHoleStats);
  // The course nudge (CH-11962) at the round's start and before posting; one view, so a link or a Skip holds in both places.
  const nudge = session.courseNudge ?? null;
  const current = session.holes[session.currentHoleIndex]?.number ?? 1;
  const finishingNine = session.finishingNine ?? null;
  const shots = (finishingNine?.holes ?? session.pendingFinalStats ?? session.completedHoleStats).reduce((n, h) => n + (h?.shots.length ?? 0), 0);

  return (
    <>
      <RoundTracking
        key={session.restoreEpoch ?? 0}
        round={session.round}
        holes={session.holes}
        currentHoleIndex={session.currentHoleIndex}
        startHole={session.startHole}
        initialShots={session.activeHoleShots}
        initialShotNumber={session.activeShotNumber}
        onHoleComplete={session.onHoleComplete}
        onHoleStatsUpdate={session.onHoleStatsUpdate}
        onSaveShot={session.onSaveShot}
        onExit={() => setSheet('exit')}
        onNavigateToHole={session.setCurrentHoleIndex}
        onOpenScorecard={() => setSheet('card')}
        holeShots={(i) => session.completedHoleStats[i]?.shots ?? null}
        onReviewRound={session.pendingFinalStats && !session.submitting ? () => s.current.setShowFinishConfirm(true) : undefined}
        onAutoSave={session.onAutoSave}
        dataGapAsks={session.dataGapAsks}
        recoveryPrompt={session.recoveryPrompt ?? false}
        startPrompt={nudge ? <CourseNudge nudge={nudge} ports={SETUP_READ_PORTS} /> : undefined}
        autoSaveInterval={15000}
        autoSaveDisabled={session.autoSaveDisabled}
        waitingHoles={session.waitingHoles}
        signedOut={session.signedOut}
        statusSlot={
          banner || ready ? (
            <>
              {banner}
              {ready}
            </>
          ) : undefined
        }
      />
      <ExitSheet
        open={exitOpen}
        course={course}
        holes={card}
        currentNumber={current}
        discarding={running === 'exit-discard'}
        saving={save.pending}
        discardError={failed?.kind === 'exit-discard' ? failed.error : null}
        onSave={() => void save.run('exit')}
        onKeep={closeExit}
        onDiscard={() => void discard.run('exit')}
        // Rounds is where a discard lands: fetched as the question opens, so the delete is the only wait (F-0045).
        onConfirmOpen={() => router.prefetch(routes.library)}
        finishNine={
          session.nineToFinish && session.finishAsNine
            ? {
                nine: session.nineToFinish,
                onFinish: () => {
                  closeExit();
                  void s.current.finishAsNine?.();
                },
              }
            : undefined
        }
        roundType={
          roundType && {
            label: roundType.label,
            onChange: () => {
              closeExit();
              roundType.onChange();
            },
          }
        }
        sharing={
          share.row && {
            label: share.row.label,
            onChange: () => {
              closeExit();
              share.row?.onChange();
            },
          }
        }
      />
      {share.sheet}
      <ScorecardSheet open={sheet === 'card'} onClose={() => setSheet(null)} course={course} tee={session.round.teeLabel} holes={card} current={current} />
      <RoundCompleteSheet
        open={finishOpen}
        heading={session.heading}
        holes={summaryHoles(session.holes, session.pendingFinalStats ?? [])}
        backHole={current}
        practice={session.round.type === 'practice'}
        notice={nudge ? <CourseNudge nudge={nudge} ports={SETUP_READ_PORTS} sheet /> : undefined}
        onBack={() => s.current.setShowFinishConfirm(false)}
        onSubmit={() => {
          const stats = s.current.pendingFinalStats;
          if (!stats) return;
          s.current.setShowFinishConfirm(false);
          void s.current.submit(stats);
        }}
      />
      {submitShown && (
        <SubmitOverlay
          open={overlayOpen}
          onOpenReview={() => openReview.current?.()}
          state={overlayState}
          course={course}
          shots={shots}
          coach={null}
          score={finishingNine ?? postedScore(card)}
          reviewHref={session.completedRoundId ? `${routes.review(session.completedRoundId)}${JUST_SUBMITTED}` : null}
          error={session.error || null}
          onRetry={() => s.current.submitRetry()}
          onGoBack={() => s.current.submitGoBack()}
          slowHref={slow ? routes.library : null}
        />
      )}
      <SaveAsPracticeSheet
        open={closedOpen}
        reason={closedReason}
        pending={practice.pending || running === 'practice' ? 'practice' : running === 'closed-discard' ? 'discard' : save.pending ? 'save' : null}
        error={failed?.kind === 'practice' ? failed.error : null}
        onSaveAsPractice={() => void practice.run()}
        onSaveForLater={() => void save.run('closed')}
        onGoBack={() => s.current.submitGoBack()}
        onDiscard={() => void discard.run('closed')}
      />
    </>
  );
}

/**
 * CH-11512 over an engine's device copy: what was found, Restore, and Discard saved shots. Its failure (CH-11008) is
 * the engine's `error` while the dialog is open (nothing else is running then), cleared when Restore is tapped again;
 * one restore runs at a time, though the engine's own flag is state that a quick second tap can beat.
 */
export function RecoveryHost({
  recovery,
  error,
  setError,
  onRestore,
  onDiscard,
  onClose,
  restoreHint,
}: {
  recovery: ChRecovery;
  error: string;
  setError: (message: string) => void;
  onRestore: () => Promise<unknown> | void;
  onDiscard: () => void;
  onClose: () => void;
  /** Restore's hint, when the engine's restore is not a server write (see `RecoveryDialog`). */
  restoreHint?: string;
}) {
  const busy = useRef(false);
  const facts = recoveryFacts(recovery.data);
  return (
    <RecoveryDialog
      open={recovery.open && !!recovery.data}
      course={facts.course}
      tees={facts.tees}
      type={facts.type}
      holesDone={facts.holesDone}
      holesTotal={facts.holesTotal}
      savedAt={facts.savedAt}
      restoring={recovery.restoring}
      error={recovery.open && error ? error : null}
      restoreHint={restoreHint}
      onRestore={() => {
        if (busy.current) return;
        busy.current = true;
        setError('');
        void Promise.resolve(onRestore()).finally(() => {
          busy.current = false;
        });
      }}
      onDiscard={onDiscard}
      onClose={onClose}
    />
  );
}
