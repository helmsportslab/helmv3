'use client';

import { useState } from 'react';
import type { ChUnsentRound } from '../../data/unsent-rounds';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { InlineNotice } from '../../ui/Notices';
import { Section } from '../../ui/Section';
import { shortDay } from './parts';

const ROWS = 5;

/**
 * Not sent in (RND-C19): the qualifier and tournament rounds players started and never posted, so a coach missing a card can see who
 * has it. A round is the player's until they post it, so a row opens nothing; `rounds` null is a read that failed, said as that.
 */
export function NotSentIn({ rounds, onRetry, retrying }: { rounds: readonly ChUnsentRound[] | null; onRetry: () => void; retrying: boolean }) {
  const [all, setAll] = useState(false);
  if (!rounds) return <InlineNotice code="CH-11936" title="Rounds not sent in didn’t load" body="The rounds below are right. Try again to see who still has one to send in." onRetry={onRetry} retrying={retrying} />;
  if (!rounds.length) return null;
  return (
    <Section
      id="ch-trb-unsent"
      title="Not sent in"
      meta={
        <span className="ch-num" data-ch-code="CH-11935">
          {plural(rounds.length, 'round')}
        </span>
      }
    >
      <p className="ch-trb-note is-block">Started by the player but not posted, so the scores don’t count yet.</p>
      <LedgerList label={`Not sent in, ${plural(rounds.length, 'round')}`}>
        {(all ? rounds : rounds.slice(0, ROWS)).map((r) => (
          <LedgerRow
            key={r.id}
            lead={shortDay(r.date)}
            title={r.player}
            meta={[r.event ?? (r.kind === 'tournament' ? 'Tournament' : 'Qualifier'), r.qualifierRound ? `Round ${r.qualifierRound}` : null, r.course].filter(Boolean).join(' · ')}
            trail={
              <span className="ch-num">
                {r.scored} of {r.holes} holes
              </span>
            }
          />
        ))}
      </LedgerList>
      {rounds.length > ROWS && !all && (
        <div className="ch-trd-more">
          <Button data-ctl="CTL-P011-198" variant="secondary" size="sm" onClick={() => setAll(true)}>
            Show all {rounds.length}
          </Button>
        </div>
      )}
    </Section>
  );
}
