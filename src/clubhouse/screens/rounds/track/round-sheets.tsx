'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Bookmark, Check, CirclePlay, Eye, Flag, Send, Table2, Trash2, TriangleAlert } from 'lucide-react';
import type { FinishedNine } from '@/lib/golf/round-session/finish-as-nine';
import { formatToPar } from '../../../lib/format';
import { NoData } from '../../../ui/NoData';
import { useDialogLifetime } from '../../../lib/dialog-lifetime';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { ScoreMark } from '../../../ui/ScoreMark';
import { Spinner } from '../../../ui/Spinner';

/**
 * The round's own sheets, around the shot screen: Exit (save for later, keep
 * playing, discard), the scorecard, the finished round and its submit. The
 * round screen owns them, because it owns the round (RoundTracking only
 * scores the current hole); each is driven by props.
 */

/** A hole on the scorecard: its score and putts once holed. */
export interface ChCardHole {
  number: number;
  par: number;
  score: number | null;
  putts: number | null;
}

/** One nine of the scorecard, with totals of what's scored so far. The current hole is marked. */
function CardNine({ label, holes, current }: { label: 'Out' | 'In'; holes: ChCardHole[]; current: number | null }) {
  if (!holes.length) return null;
  const scored = holes.filter((h) => h.score != null);
  const par = holes.reduce((s, h) => s + h.par, 0);
  const score = scored.reduce((s, h) => s + (h.score ?? 0), 0);
  const putts = scored.reduce((s, h) => s + (h.putts ?? 0), 0);
  return (
    <table className="ch-rt-mc ch-num">
      <caption className="ch-sr-only">{`${label === 'Out' ? 'Front' : 'Back'} nine: par, score and putts by hole`}</caption>
      <thead>
        <tr>
          <th scope="col">{label}</th>
          {holes.map((h) => (
            <th key={h.number} scope="col" className={h.number === current ? 'is-cur' : undefined} aria-current={h.number === current ? 'step' : undefined}>
              {h.number}
            </th>
          ))}
          <th scope="col">Tot</th>
        </tr>
      </thead>
      <tbody>
        <tr className="is-p">
          <th scope="row">Par</th>
          {holes.map((h) => (
            <td key={h.number}>{h.par}</td>
          ))}
          <td>{par}</td>
        </tr>
        <tr>
          <th scope="row">Score</th>
          {holes.map((h) => (
            <td key={h.number}>{h.score != null ? <ScoreMark score={h.score} par={h.par} size="sm" /> : <NoData label="Not played" />}</td>
          ))}
          <td>
            <b>{scored.length ? score : <NoData />}</b>
          </td>
        </tr>
        <tr className="is-p">
          <th scope="row">Putts</th>
          {holes.map((h) => (
            <td key={h.number}>{h.putts ?? <NoData />}</td>
          ))}
          <td>{scored.length ? putts : <NoData />}</td>
        </tr>
      </tbody>
    </table>
  );
}

export function Scorecard({ holes, current }: { holes: ChCardHole[]; current: number | null }) {
  // It scrolls sideways on a phone, so it takes focus for the arrow keys (axe scrollable-region-focusable).
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- axe scrollable-region-focusable: a keyboard user must reach a region that scrolls
    <div className="ch-rt-mcw" tabIndex={0} role="region" aria-label="Scorecard">
      <CardNine label="Out" holes={holes.slice(0, 9)} current={current} />
      <CardNine label="In" holes={holes.slice(9, 18)} current={current} />
    </div>
  );
}

/** CH-11509: the scorecard, from the top bar. */
export function ScorecardSheet({ open, onClose, course, tee, holes, current }: { open: boolean; onClose: () => void; course: string; tee: string | null; holes: ChCardHole[]; current: number }) {
  const done = holes.filter((h) => h.score != null);
  // Where the player stands, as the Exit sheet says it ("thru 3 · +1"): Tot counts the whole nine's par.
  const toPar = done.reduce((s, h) => s + (h.score ?? 0) - h.par, 0);
  const thru = `thru ${done.length}${done.length ? ` · ${formatToPar(toPar)}` : ''}`;
  return (
    <Modal open={open} onClose={onClose} title="Scorecard" description={[course, tee, thru].filter(Boolean).join(' · ')} icon={Table2} width={760} code="CH-11509">
      <Scorecard holes={holes} current={current} />
    </Modal>
  );
}

/** "Holes 10 and 11 won't be posted. ", or nothing when the nine is every hole that was played. */
function leftOutLine(numbers: number[]): string {
  if (!numbers.length) return '';
  const last = numbers[numbers.length - 1];
  return numbers.length === 1 ? `Hole ${last} won\u2019t be posted. ` : `Holes ${numbers.slice(0, -1).join(', ')} and ${last} won\u2019t be posted. `;
}

/**
 * CH-11506: Exit. Save for later goes back to Rounds, where the round waits
 * to be continued; Keep playing closes; Discard asks again before it deletes
 * every shot (CH-11507). A failed discard keeps the sheet with the reason.
 * A continued round also offers Change round type (`roundType`), which opens
 * the round-type sheet (CH-11521); a new round's sheet has no such row.
 */
export function ExitSheet({
  open,
  course,
  holes,
  currentNumber,
  discarding,
  saving = false,
  discardError,
  onSave,
  onKeep,
  onDiscard,
  onConfirmOpen,
  finishNine,
  roundType,
  sharing,
}: {
  open: boolean;
  course: string;
  holes: ChCardHole[];
  currentNumber: number;
  discarding: boolean;
  /** The nine an 18-hole round can be posted as, and posting it (RND-C17). Absent: no row. */
  finishNine?: { nine: FinishedNine; onFinish: () => void };
  /** What the round counts as now ("Practice"), and what opens the round-type sheet. Absent: no row. */
  roundType?: { label: string; onChange: () => void };
  /** Who sees this round live now ("Coaches"), and what opens the Sharing sheet (P-6). Absent: no row. */
  sharing?: { label: string; onChange: () => void };
  /** Save for later is writing the round (R-12: it shows, and the sheet can't be dismissed under it). */
  saving?: boolean;
  discardError: string | null;
  onSave: () => void;
  onKeep: () => void;
  onDiscard: () => void;
  /** The discard question has opened: the page a discard lands on can be fetched now (F-0045). */
  onConfirmOpen?: () => void;
}) {
  const [confirm, setConfirm] = useState<'discard' | 'nine' | null>(null);
  const done = holes.filter((h) => h.score != null);
  const toPar = done.reduce((s, h) => s + (h.score ?? 0) - h.par, 0);
  const busy = discarding || saving;
  const nine = finishNine?.nine;
  const nineHoles = nine?.first === 10 ? 'holes 10 to 18' : 'holes 1 to 9';
  const keep = () => {
    setConfirm(null);
    onKeep();
  };
  return (
    // R-12: Escape or the backdrop can't close the sheet while a discard or save is in flight.
    <Modal open={open} onClose={busy ? () => {} : keep} title="Exit round" code="CH-11506">
      <div className="ch-rt-exitc">
        <span className="ch-rt-exitc__n">
          <b>{done.length}</b>
          <em>of {holes.length}</em>
        </span>
        <div>
          <b>Round in progress</b>
          <span>
            {course} · thru {done.length}
            {done.length ? ` · ${formatToPar(toPar)}` : ''}
          </span>
          <i className="ch-rt-exitc__bar" aria-hidden="true">
            <i style={{ width: `${(done.length / Math.max(1, holes.length)) * 100}%` }} />
          </i>
        </div>
      </div>
      {confirm === 'discard' ? (
        <div className="ch-rt-confirm ch-rt-confirm--danger" role="group" aria-label="Discard this round" data-ch-code="CH-11507">
          <div>
            <b>Discard this round?</b>
            <span>It deletes every shot you entered at {course}. This can&rsquo;t be undone.</span>
            {discardError && (
              <span className="ch-rt-error" role="alert" data-ch-code="CH-11006">
                Couldn&rsquo;t discard the round. {discardError}
              </span>
            )}
          </div>
          <Button data-ctl="CTL-P011-149" variant="ghost" disabled={discarding} onClick={() => setConfirm(null)}>Keep it</Button>
          <Button data-ctl="CTL-P011-150" variant="danger" feel="warning" busy={discarding} onClick={onDiscard}>
            {discarding ? 'Discarding…' : 'Discard round'}
          </Button>
        </div>
      ) : confirm === 'nine' && finishNine && nine ? (
        <div className="ch-rt-confirm ch-rt-confirm--sheet" role="group" aria-label="Finish as nine holes" data-ch-code="CH-11524">
          <div>
            <b>Post {nineHoles} as a nine-hole round?</b>
            <span>
              Your score is {nine.strokes} ({formatToPar(nine.toPar)}). {leftOutLine(nine.leftOut)}You can&rsquo;t add holes after it posts.
            </span>
          </div>
          <Button data-ctl="CTL-P011-207" variant="ghost" onClick={() => setConfirm(null)}>Not yet</Button>
          <Button
            data-ctl="CTL-P011-208"
            variant="primary"
            onClick={() => {
              setConfirm(null);
              finishNine.onFinish();
            }}
          >
            Post nine holes
          </Button>
        </div>
      ) : (
        <div className="ch-rt-exit__opts">
          <button data-ctl="CTL-P011-151" type="button" className="ch-rt-xopt is-primary" disabled={busy} onClick={onSave}>
            <Icon icon={Bookmark} size={18} />
            <span>
              <b>{saving ? 'Saving…' : 'Save for later'}</b>
              <em>{saving ? 'Keep this screen open.' : 'Continue it from Rounds.'}</em>
            </span>
          </button>
          <button data-ctl="CTL-P011-152" type="button" className="ch-rt-xopt" disabled={busy} onClick={keep}>
            <Icon icon={CirclePlay} size={18} />
            <span>
              <b>Keep playing</b>
              <em>Back to hole {currentNumber}</em>
            </span>
          </button>
          {nine && (
            <button data-ctl="CTL-P011-206" type="button" className="ch-rt-xopt" disabled={busy} onClick={() => setConfirm('nine')}>
              <Icon icon={Check} size={18} />
              <span>
                <b>Finish as nine holes</b>
                <em>
                  Posts {nineHoles}: {nine.strokes} ({formatToPar(nine.toPar)}).
                </em>
              </span>
            </button>
          )}
          {roundType && (
            <button data-ctl="CTL-P011-153" type="button" className="ch-rt-xopt" disabled={busy} onClick={roundType.onChange}>
              <Icon icon={Flag} size={18} />
              <span>
                <b>Change round type</b>
                <em>{roundType.label} now. Changes what it counts toward.</em>
              </span>
            </button>
          )}
          {sharing && (
            <button data-ctl="CTL-P011-154" type="button" className="ch-rt-xopt" disabled={busy} onClick={sharing.onChange}>
              <Icon icon={Eye} size={18} />
              <span>
                <b>Sharing</b>
                <em>{sharing.label} now. Who sees this round live.</em>
              </span>
            </button>
          )}
          <button data-ctl="CTL-P011-155"
            type="button"
            className="ch-rt-xopt is-danger"
            onClick={() => {
              setConfirm('discard');
              onConfirmOpen?.();
            }}
          >
            <Icon icon={Trash2} size={18} />
            <span>
              <b>Discard round</b>
              <em>Deletes every shot. You&rsquo;ll be asked first.</em>
            </span>
          </button>
        </div>
      )}
    </Modal>
  );
}

/** A finished hole for the summary: its fairway (null on a par 3) and green in regulation. */
export interface ChSummaryHole extends ChCardHole {
  fairwayHit: boolean | null;
  gir: boolean;
}

/**
 * CH-11508: the round is complete. The figures (putts, fairways, greens,
 * front and back), the card, and Post round. Back returns to the last hole.
 */
export function RoundCompleteSheet({
  open,
  heading,
  holes,
  backHole,
  practice = false,
  onBack,
  onSubmit,
  notice,
}: {
  open: boolean;
  /** "Finley GC · Blue · Oct 14". */
  heading: string;
  holes: ChSummaryHole[];
  /** One row under the card before posting: the course nudge (CH-11962) for a round with no library course. */
  notice?: ReactNode;
  /** The hole Back returns to (the one the player is on: with a shotgun start, not the card's last). Omitted, the card's last. */
  backHole?: number;
  /** A practice round: the sheet says it stays out of the scoring average (RND-C20). */
  practice?: boolean;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const score = holes.reduce((s, h) => s + (h.score ?? 0), 0);
  const par = holes.reduce((s, h) => s + h.par, 0);
  const putts = holes.reduce((s, h) => s + (h.putts ?? 0), 0);
  const fwHoles = holes.filter((h) => h.fairwayHit !== null);
  const nine = (a: number, b: number) => holes.slice(a, b).reduce((s, h) => s + (h.score ?? 0), 0);
  const figs: Array<[string, string]> = [
    ['Putts', String(putts)],
    ['Fairways', `${fwHoles.filter((h) => h.fairwayHit).length}/${fwHoles.length}`],
    ['Greens', `${holes.filter((h) => h.gir).length}/${holes.length}`],
    ...(holes.length > 9 ? [['Front · Back', `${nine(0, 9)} · ${nine(9, 18)}`] as [string, string]] : []),
  ];
  return (
    <Modal
      open={open}
      onClose={onBack}
      title="Round complete"
      width={760}
      code="CH-11508"
      footer={
        <>
          <Button data-ctl="CTL-P011-156" variant="ghost" onClick={onBack}>Back to hole {backHole ?? holes[holes.length - 1]?.number ?? ''}</Button>
          <button data-ctl="CTL-P011-157" type="button" className="ch-btn ch-btn--primary ch-btn--lg" onClick={onSubmit}>
            <span>Post round</span>
            <Icon icon={Send} size={16} />
          </button>
        </>
      }
    >
      <div className="ch-rt-sum">
        <div className="ch-rt-sum__hero">
          <span>{heading}</span>
          <b>{score}</b>
          <em className={score < par ? 'is-under' : undefined}>{formatToPar(score - par)}</em>
        </div>
        <dl className="ch-rt-sum__f">
          {figs.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Scorecard holes={holes} current={null} />
      {notice}
      {/* R-11: no promise of edits the round review doesn't offer, or of a coach the player may not have. */}
      <p className="ch-rt-sum__n">{practice ? 'Posting adds this practice round to your stats. It is not in your scoring average.' : 'Posting adds this round to your stats.'}</p>
    </Modal>
  );
}

/**
 * CH-11603: posting the round, over the screen. It names what is really
 * happening (the shot count) instead of timing fake steps (Q-72d); the spinner
 * stops with reduced motion. Posted: success, and the round's review (the round
 * screen opens it after a beat). Failed (CH-11005): the round stays saved on the
 * device, with Try again, and Go back to the finish sheet when the round screen
 * gives it a way (`onGoBack`), so a failure that retrying won't clear isn't a
 * dead end. Saving for over 15 seconds (CH-11909): `slowHref` says it is taking
 * longer and names a way out to Rounds, where the saved round waits.
 */
export function SubmitOverlay({
  state,
  course,
  shots,
  coach,
  score = null,
  reviewHref,
  error,
  onRetry,
  onGoBack,
  slowHref = null,
  open = true,
  onOpenReview,
}: {
  state: 'saving' | 'done' | 'failed';
  course: string;
  shots: number;
  coach: string | null;
  /** The posted round's strokes and score to par, named in the success line ("Your 74 (+2) at Finley GC is posted."). */
  score?: { strokes: number; toPar: number } | null;
  reviewHref: string | null;
  error: string | null;
  onRetry: () => void;
  onGoBack?: () => void;
  slowHref?: string | null;
  /** Closing (Go back after a failure) fades the card out on the dialog lifetime rather than unmounting it (A-18). */
  open?: boolean;
  /**
   * MO-1: View round review opens the review as the timer does (RoundRuntime, lib/nav-motion.ts chPushTo), so the score
   * travels into the review's hero over the push. Left out, the link navigates as a plain link.
   */
  onOpenReview?: () => void;
}) {
  // D6/D7: a real modal dialog on the top layer, so the round behind it is inert and can't be reached or read through;
  // it can't be dismissed (Esc does nothing): each state names its own way on. Focus moves to the state's title.
  const { ref, retainContent } = useDialogLifetime(open, { direction: 'center', surfaceSelector: '.ch-rt-subm' });
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) title.current?.focus({ preventScroll: true });
  }, [state, open]);
  return (
    <dialog ref={ref} className="ch-rt-scrim" data-ui="clubhouse" aria-labelledby="ch-rt-subm-t" onCancel={(e) => e.preventDefault()}>
      {retainContent(
      <div className="ch-rt-subm" role={state === 'failed' ? 'alert' : 'status'} aria-live="polite">
        {state === 'saving' && (
          <>
            <Spinner size="lg" tone="mint" />
            <h2 id="ch-rt-subm-t" ref={title} tabIndex={-1}>
              Posting round
            </h2>
            <span className="ch-rt-subm__m">Saving {shots} shots, updating your stats and writing the round recap. Keep this screen open.</span>
            {slowHref && (
              <span className="ch-rt-subm__m" data-ch-code="CH-11909">
                This is taking longer than usual. Your round is saved on this device, and it is waiting in{' '}
                <a data-ctl="CTL-P011-158" href={slowHref}>Rounds</a>.
              </span>
            )}
          </>
        )}
        {state === 'done' && (
          <>
            {/* W2, the completion tick (`.claude/rules/clubhouse.md`, the third exception), with MO-1's close: the
                spinner's arc closes into the ring over the quick beat on the iOS curve, then the check draws left to right
                over the marks beat on the iOS curve, 80 ms in, with the success haptic (RoundRuntime). Only once the write
                has landed; once per round posted; Reduce Motion shows it whole. */}
            <span className="ch-rt-subm__ok" data-draw="" aria-hidden="true">
              <span className="ch-rt-subm__tick">
                <span className="ch-rt-subm__ink">
                  <Icon icon={Check} size={26} />
                </span>
              </span>
            </span>
            <h2 id="ch-rt-subm-t" ref={title} tabIndex={-1}>
              Round posted
            </h2>
            {score ? (
              <>
                {/* MO-1 (owner pick, 2026-12-03): the round's figure is the sheet's own, faded in with a 4 px rise once the
                    ring has closed (never counted up); the strokes carry into the review's hero as it opens (E-6,
                    `data-ch-share="round-score"`). The figure is drawn for the eye; the sentence is read. */}
                <span className="ch-rt-subm__fig" aria-hidden="true">
                  <b className="ch-num" data-ch-share="round-score">
                    {score.strokes}
                  </b>
                  <em className={'ch-num' + (score.toPar < 0 ? ' is-under' : '')}>{formatToPar(score.toPar)}</em>
                </span>
                <span className="ch-sr-only">
                  Your {score.strokes} ({formatToPar(score.toPar)}) at {course} is posted.{coach ? ` ${coach} can see it now.` : ''}
                </span>
                <span className="ch-rt-subm__m" aria-hidden="true">
                  {course}
                  {coach ? ` · ${coach.replace(/ /g, '\u00a0')} can see it now.` : ''}
                </span>
              </>
            ) : (
              <span className="ch-rt-subm__m">
                Your round at {course} is posted.{coach ? ` ${coach.replace(/ /g, '\u00a0')} can see it now.` : ''}
              </span>
            )}
            {reviewHref && (
              <a
                data-ctl="CTL-P011-159"
                className="ch-btn ch-btn--primary ch-btn--lg"
                href={reviewHref}
                onClick={
                  onOpenReview
                    ? (e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        onOpenReview();
                      }
                    : undefined
                }
              >
                <span>View round review</span>
                <Icon icon={ArrowRight} size={16} />
              </a>
            )}
          </>
        )}
        {state === 'failed' && (
          <>
            <span className="ch-rt-subm__bad" aria-hidden="true">
              <Icon icon={TriangleAlert} size={24} />
            </span>
            <h2 id="ch-rt-subm-t" ref={title} tabIndex={-1} data-ch-code="CH-11005">
              The round didn&rsquo;t post
            </h2>
            <span className="ch-rt-subm__m">{error ?? 'It’s saved on this device. Try again.'}</span>
            <Button data-ctl="CTL-P011-160" variant="primary" size="lg" onClick={onRetry}>Try again</Button>
            {onGoBack && (
              <Button data-ctl="CTL-P011-161" variant="ghost" onClick={onGoBack}>Go back</Button>
            )}
          </>
        )}
      </div>
      )}
    </dialog>
  );
}
