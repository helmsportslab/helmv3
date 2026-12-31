'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { holeLabel } from '../../data/hole-label';
import type { ChWaitingCorrection } from '../../data/waiting-corrections';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { Tile } from '../../ui/Tile';
import { CardFoot, CardSub, WaitingDot } from './EventBoard';
import { shortDay } from './parts';

const ROWS = 5;

/**
 * Corrections waiting for the coach (RND-C18): a player fixed a hole of a posted qualifier or tournament round, and the score does
 * not move until the coach says yes. A row opens the round, where the yes and no are. `corrections` null is a read that failed.
 */
export function WaitingCorrections({
  corrections,
  roundHref,
  onRetry,
  retrying,
}: {
  corrections: readonly ChWaitingCorrection[] | null;
  roundHref: (roundId: string) => string | null;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [all, setAll] = useState(false);
  if (!corrections) return <InlineNotice code="CH-11226" title="Corrections waiting for you didn’t load" body="The rounds below are right. Try again to see if a player has asked to change one." onRetry={onRetry} retrying={retrying} />;
  if (!corrections.length) return null;
  return (
    <Tile
      flush
      list
      className="ch-trl-card ch-trl-waiting"
      title={
        <>
          <WaitingDot />
          Corrections waiting for you
        </>
      }
    >
      <CardSub>
        Asked for after the round was posted. The score stays as it is until you answer.
        <span className="ch-sr-only" data-ch-code="CH-11946">
          {plural(corrections.length, 'hole')}
        </span>
      </CardSub>
      <ul className="ch-trl-rows" aria-label={`Corrections waiting for you, ${plural(corrections.length, 'hole')}`}>
        {(all ? corrections : corrections.slice(0, ROWS)).map((c) => {
          const href = roundHref(c.roundId);
          const row = (
            <>
              <span className="ch-trl-row__day ch-num">{shortDay(c.date)}</span>{' '}
              <span className="ch-trl-row__txt">
                <b>{c.player}</b> <small className="ch-num">{[`Hole ${holeLabel(c.hole)}`, c.course].filter(Boolean).join(', ')}</small>
              </span>{' '}
              <span className="ch-trl-change ch-num">
                <s>{c.scoreBefore}</s>
                <Icon icon={ChevronRight} size={12} />
                <span className="ch-sr-only"> to </span>
                <b>{c.scoreAfter}</b>
              </span>
              {href && <Icon icon={ChevronRight} size={16} className="ch-trl-go" />}
            </>
          );
          return (
            <li key={c.id}>
              {href ? (
                <Link data-ctl="CTL-P011-220" prefetch={false} href={href} className="ch-trl-wrow is-link" data-rf-row="">
                  {row}
                </Link>
              ) : (
                <div className="ch-trl-wrow">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      {corrections.length > ROWS && !all && (
        <CardFoot>
          <button data-ctl="CTL-P011-221" type="button" className="ch-trl-more" onClick={() => setAll(true)}>
            Show all {corrections.length}
            <Icon icon={ChevronDown} size={14} />
          </button>
        </CardFoot>
      )}
    </Tile>
  );
}
