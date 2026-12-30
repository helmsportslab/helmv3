'use client';

import { useRouter } from 'next/navigation';
import { decideHoleCorrection } from '@/app/golf/actions/round-correction';
import type { RoundCorrection } from '@/lib/golf/round-correction/types';
import { useAction } from '../../lib/use-action';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';
import { Button } from '../../ui/Button';

/** Every change that stands, and the newest unsettled word on each hole: an old no is dropped once the hole was asked about again. */
export function shownCorrections(all: readonly RoundCorrection[]): RoundCorrection[] {
  const asked = all.filter((c) => c.status !== 'withdrawn');
  return asked.filter((c, i) => c.status !== 'declined' || !asked.slice(i + 1).some((later) => later.holeNumber === c.holeNumber));
}

/**
 * RND-C18: the mark a corrected round keeps, with what each hole was. A change waiting for the coach carries the coach's yes
 * and no, or lets the player who asked take it back.
 */
export function RoundCorrections({ corrections, viewer }: { corrections: readonly RoundCorrection[]; viewer: 'player' | 'coach' | null }) {
  const shown = shownCorrections(corrections);
  if (shown.length === 0) return null;
  const waiting = shown.filter((c) => c.status === 'waiting').length;
  return (
    <section className="ch-rv-card ch-rv-corr" aria-labelledby="ch-rv-corr-h" data-ch-code="CH-11945">
      <div className="ch-rv-card__h">
        <div>
          <h2 id="ch-rv-corr-h">Corrected after posting</h2>
          <span>{waiting === 0 ? 'Changed after the round went in' : viewer === 'coach' ? 'The score changes when you say yes' : 'The score changes when your coach says yes'}</span>
        </div>
      </div>
      <ul>
        {shown.map((c) => (
          <CorrectionRow key={c.id} correction={c} viewer={viewer} />
        ))}
      </ul>
    </section>
  );
}

const sentence = (c: RoundCorrection): string => {
  if (c.status === 'waiting') return `Asked to change ${c.scoreBefore} to ${c.scoreAfter}`;
  if (c.status === 'declined') return `Kept at ${c.scoreBefore}, not changed to ${c.scoreAfter}`;
  return c.scoreBefore === c.scoreAfter ? `Shots changed, score still ${c.scoreAfter}` : `${c.scoreBefore} changed to ${c.scoreAfter}`;
};

function CorrectionRow({ correction: c, viewer }: { correction: RoundCorrection; viewer: 'player' | 'coach' | null }) {
  const router = useRouter();
  const decide = useAction(
    'rounds.review.decideCorrection',
    async (approve: boolean) => {
      const res = await decideHoleCorrection({ correctionId: c.id, approve });
      if (res.success) {
        invalidatePrefetchTabs();
        router.refresh();
      }
      return res;
    },
    (approve: boolean) => ({
      done: approve ? `Hole ${c.holeNumber} is now ${c.scoreAfter}` : viewer === 'coach' ? `Hole ${c.holeNumber} stays at ${c.scoreBefore}` : 'Request taken back',
      failed: viewer === 'coach' ? 'Couldn’t save your answer' : 'Couldn’t take it back',
      hint: 'The round is unchanged. Try again.',
      code: 'CH-11025',
    }),
  );
  return (
    <li>
      <div>
        <b>Hole {c.holeNumber}</b>
        <span>{sentence(c)}</span>
      </div>
      {c.status === 'waiting' && viewer === 'coach' && (
        <div className="ch-rv-corr__do">
          <Button data-ctl="CTL-P011-217" size="sm" variant="ghost" disabled={decide.pending} onClick={() => void decide.run(false)} aria={{ label: `Keep ${c.scoreBefore} on hole ${c.holeNumber}` }}>
            Keep {c.scoreBefore}
          </Button>
          <Button data-ctl="CTL-P011-218" size="sm" variant="primary" busy={decide.pending} onClick={() => void decide.run(true)} aria={{ label: `Change to ${c.scoreAfter} on hole ${c.holeNumber}` }}>
            Change to {c.scoreAfter}
          </Button>
        </div>
      )}
      {c.status === 'waiting' && viewer === 'player' && (
        <Button data-ctl="CTL-P011-219" size="sm" variant="ghost" busy={decide.pending} onClick={() => void decide.run(false)} aria={{ label: `Take back the change to hole ${c.holeNumber}` }}>
          Take back
        </Button>
      )}
    </li>
  );
}
