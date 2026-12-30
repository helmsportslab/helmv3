'use client';

import { useState } from 'react';
import type { ChWaitingCorrection } from '../../data/waiting-corrections';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { InlineNotice } from '../../ui/Notices';
import { Section } from '../../ui/Section';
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
    <Section
      id="ch-trb-corr"
      title="Corrections waiting for you"
      meta={
        <span className="ch-num" data-ch-code="CH-11946">
          {plural(corrections.length, 'hole')}
        </span>
      }
    >
      <p className="ch-trb-note is-block">Asked for after the round was posted. The score stays as it is until you answer.</p>
      <LedgerList label={`Corrections waiting for you, ${plural(corrections.length, 'hole')}`}>
        {(all ? corrections : corrections.slice(0, ROWS)).map((c) => (
          <LedgerRow
            data-ctl="CTL-P011-220"
            key={c.id}
            href={roundHref(c.roundId) ?? undefined}
            lead={shortDay(c.date)}
            title={c.player}
            meta={[`Hole ${c.hole}`, c.course].filter(Boolean).join(' · ')}
            trail={
              <span className="ch-num">
                {c.scoreBefore} to {c.scoreAfter}
              </span>
            }
          />
        ))}
      </LedgerList>
      {corrections.length > ROWS && !all && (
        <div className="ch-trd-more">
          <Button data-ctl="CTL-P011-221" variant="secondary" size="sm" onClick={() => setAll(true)}>
            Show all {corrections.length}
          </Button>
        </div>
      )}
    </Section>
  );
}
