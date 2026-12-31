'use client';

import { forwardRef, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'framer-motion';
import { decideHoleCorrection } from '@/app/golf/actions/round-correction';
import type { RoundCorrection } from '@/lib/golf/round-correction/types';
import { holeLabel } from '../../data/hole-label';
import type { ChReviewHole } from '../../data/round-review-shape';
import { chTween } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';
import { Button } from '../../ui/Button';
import { ScoreMark } from '../../ui/ScoreMark';
import { SaveFailed, usePopupSave } from './frame/SaveFailed';
import { PieceCard } from './PieceCard';

type Viewer = 'player' | 'coach' | null;

/** Every change that stands, and the newest unsettled word on each hole: an old no is dropped once the hole was asked about again. */
export function shownCorrections(all: readonly RoundCorrection[]): RoundCorrection[] {
  const asked = all.filter((c) => c.status !== 'withdrawn');
  return asked.filter((c, i) => c.status !== 'declined' || !asked.slice(i + 1).some((later) => later.holeNumber === c.holeNumber));
}

/**
 * RND-C18: a hole of this round that was changed after it was posted. One card asks for each change that waits, newest first,
 * with the coach's yes and no or the player's Take back, then one card lists the answered ones. A viewer who can't answer
 * (`null`: a former player's round) reads that it waits. `holes` and `playerFirst` fill in the hole's par and who asked.
 */
export function RoundCorrections({ corrections, viewer, holes, playerFirst }: { corrections: readonly RoundCorrection[]; viewer: Viewer; holes?: readonly ChReviewHole[]; playerFirst?: string | null }) {
  const reduced = useChReducedMotion();
  const shown = shownCorrections(corrections);
  if (shown.length === 0) return null;
  const waiting = shown.filter((c) => c.status === 'waiting').reverse();
  const answered = shown.filter((c) => c.status !== 'waiting');
  return (
    <div className="ch-rv-corrs">
      <AnimatePresence initial={false} mode="popLayout">
        {waiting.map((c) => (
          <Came key={c.id} reduced={reduced}>
            <WaitingCard correction={c} viewer={viewer} par={holes?.find((h) => h.n === c.holeNumber)?.par ?? null} playerFirst={playerFirst ?? null} />
          </Came>
        ))}
        {answered.length > 0 && (
          <Came key="answered" reduced={reduced}>
            <PieceCard className="ch-rv-corr" code="CH-11945" title="Corrected after posting" sub="Changed after the round went in">
              <ul className="ch-rv-corr__done">
                {answered.map((c) => (
                  <li key={c.id}>
                    <b>Hole {holeLabel(c.holeNumber)}</b>
                    <span className="ch-num">{answeredWords(c)}</span>
                  </li>
                ))}
              </ul>
            </PieceCard>
          </Came>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A card of the pile fades out once it is answered, and the answered one fades in where the round has it. */
const Came = forwardRef<HTMLDivElement, { reduced: boolean; children: ReactNode }>(function Came({ reduced, children }, ref) {
  return (
    <m.div ref={ref} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={chTween('base', reduced)}>
      {children}
    </m.div>
  );
});

function answeredWords(c: RoundCorrection): string {
  if (c.status === 'declined') return `Kept at ${c.scoreBefore}, not changed to ${c.scoreAfter}`;
  return c.scoreBefore === c.scoreAfter ? `Shots changed, score still ${c.scoreAfter}` : `${c.scoreBefore} changed to ${c.scoreAfter}`;
}

/** How long an answer stands on its card before the page takes it in: a change is read, a keep is only noticed (plan, section 7). */
const HOLD_MS = { change: 700, keep: 300 } as const;

function WaitingCard({ correction: c, viewer, par, playerFirst }: { correction: RoundCorrection; viewer: Viewer; par: number | null; playerFirst: string | null }) {
  const router = useRouter();
  const reduced = useChReducedMotion();
  const hole = holeLabel(c.holeNumber);
  // The answer being sent, and the one that went in: the card keeps showing it until the page has read it back.
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [settled, setSettled] = useState(false);
  const sent = useRef(false);
  const decide = usePopupSave(
    'rounds.review.decideCorrection',
    async (approve: boolean) => {
      const res = await decideHoleCorrection({ correctionId: c.id, approve });
      if (res.success) {
        sent.current = true;
        setSettled(true);
        invalidatePrefetchTabs();
        setTimeout(() => router.refresh(), reduced ? 0 : approve ? HOLD_MS.change : HOLD_MS.keep);
      }
      return res;
    },
    (approve: boolean) => ({
      done: approve ? `Hole ${hole} is now ${c.scoreAfter}` : viewer === 'coach' ? `Hole ${hole} stays at ${c.scoreBefore}` : 'Request taken back',
      failed: viewer === 'coach' ? 'Couldn’t save your answer' : 'Couldn’t take it back',
      hint: 'The round is unchanged. Try again.',
      code: 'CH-11025',
    }),
    { open: true },
  );
  const send = async (approve: boolean) => {
    if (sent.current || decide.pending) return;
    setAnswer(approve);
    const res = await decide.run(approve);
    if (!res.success) setAnswer(null);
  };
  const busy = decide.pending || settled;
  // A no from the player is a request taken back: the score it was posted with never moved.
  const said = answer == null || viewer !== 'coach' ? null : answeredWords({ ...c, status: answer ? 'applied' : 'declined' });
  const posted = said ?? (par == null ? `Posted as ${c.scoreBefore}` : `Par ${par}, posted as ${c.scoreBefore}`);
  const score = answer && viewer === 'coach' ? c.scoreAfter : c.scoreBefore;
  return (
    <PieceCard
      className={'ch-rv-corr is-waiting' + (settled ? ' is-settled' : '')}
      code="CH-11945"
      title={
        <>
          <span className="ch-rv-corr__dot" aria-hidden="true" />
          {`Hole ${hole}, ${c.scoreBefore} to ${c.scoreAfter}?`}
        </>
      }
      sub={viewer === 'coach' ? (playerFirst ? `${playerFirst} asked to change it. The score changes when you say yes.` : 'The score changes when you say yes') : viewer === 'player' ? 'The score changes when your coach says yes' : 'Waiting for a coach’s answer'}
    >
      <p className="ch-rv-corr__is" key={posted}>
        <ScoreMark score={score} par={par} hidden />
        <span className="ch-num">{posted}</span>
      </p>
      <SaveFailed failure={decide.failure} />
      {viewer === 'coach' && (
        <div className="ch-rv-corr__do">
          <Button data-ctl="CTL-P011-218" variant="primary" className="ch-ch-key" busy={busy && answer === true} disabled={busy && answer !== true} onClick={() => void send(true)} aria={{ label: `Change to ${c.scoreAfter} on hole ${hole}` }}>
            {decide.pending && answer ? 'Saving…' : `Change to ${c.scoreAfter}`}
          </Button>
          <Button data-ctl="CTL-P011-217" variant="secondary" className="ch-ch-key" busy={busy && answer === false} disabled={busy && answer !== false} onClick={() => void send(false)} aria={{ label: `Keep ${c.scoreBefore} on hole ${hole}` }}>
            {decide.pending && answer === false ? 'Saving…' : `Keep ${c.scoreBefore}`}
          </Button>
        </div>
      )}
      {viewer === 'player' && (
        <div className="ch-rv-corr__do">
          <Button data-ctl="CTL-P011-219" variant="secondary" className="ch-ch-key" busy={busy} onClick={() => void send(false)} aria={{ label: `Take back the change to hole ${hole}` }}>
            {decide.pending ? 'Saving…' : 'Take back'}
          </Button>
        </div>
      )}
    </PieceCard>
  );
}
