'use client';

import { useState } from 'react';
import type { ChUnsentRound } from '../../data/unsent-rounds';
import { plural } from '../../lib/plural';
import { useRefresh } from '../../lib/use-refresh';
import { Button } from '../../ui/Button';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { InlineNotice } from '../../ui/Notices';
import { dayLabel } from './model';

const ROWS = 5;

/**
 * Not sent in, on a coach's page of one qualifier (RND-C19): the rounds players started for it and never posted, so a missing card has a
 * name. A closed qualifier still takes a round already started, so the list stays until the squad is confirmed (`settled`). A round is
 * the player's until they post it, so a row opens nothing. `rounds` is undefined for a player, and null when the read failed.
 */
export function RoundsNotSentIn({ rounds, settled }: { rounds: readonly ChUnsentRound[] | null | undefined; settled: boolean }) {
  const [all, setAll] = useState(false);
  const { refresh, refreshing } = useRefresh();
  if (settled || rounds === undefined) return null;
  if (!rounds) return <InlineNotice code="CH-09226" title="Rounds not sent in didn’t load" body="The standings are right. Try again to see who still has a round to send in." onRetry={refresh} retrying={refreshing} />;
  if (!rounds.length) return null;
  const count = plural(rounds.length, 'round');
  return (
    <section className="ch-qf-side" aria-labelledby="ch-qf-unsent">
      <div className="ch-qf-panel__head">
        <div>
          <h2 id="ch-qf-unsent">Not sent in</h2>
          <p data-ch-code="CH-09913">Started by the player but not posted, so {rounds.length === 1 ? 'it isn’t' : 'they aren’t'} in the standings.</p>
        </div>
      </div>
      <LedgerList label={`Not sent in, ${count}`}>
        {(all ? rounds : rounds.slice(0, ROWS)).map((r) => (
          <LedgerRow
            key={r.id}
            lead={dayLabel(r.date)}
            title={r.player}
            meta={[r.qualifierRound ? `Round ${r.qualifierRound}` : null, r.course].filter(Boolean).join(' · ')}
            trail={
              <span className="ch-num">
                {r.scored} of {r.holes} holes
              </span>
            }
          />
        ))}
      </LedgerList>
      {rounds.length > ROWS && !all && (
        <Button data-ctl="CTL-P009-084" className="ch-qf-more" variant="secondary" size="sm" onClick={() => setAll(true)}>
          Show all {rounds.length}
        </Button>
      )}
    </section>
  );
}
