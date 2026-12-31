'use client';

import { useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ChUnsentRound } from '../../data/unsent-rounds';
import { plural } from '../../lib/plural';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { Tile } from '../../ui/Tile';
import { CardFoot, CardSub } from './EventBoard';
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
    <Tile flush list className="ch-trl-card ch-trl-waiting" title="Not sent in">
      <CardSub>
        Started by the player but not posted, so the scores don’t count yet.
        <span className="ch-sr-only" data-ch-code="CH-11935">
          {plural(rounds.length, 'round')}
        </span>
      </CardSub>
      <ul className="ch-trl-rows" aria-label={`Not sent in, ${plural(rounds.length, 'round')}`}>
        {(all ? rounds : rounds.slice(0, ROWS)).map((r) => (
          <li key={r.id} className="ch-trl-wrow is-person">
            <Avatar name={r.player} id={r.playerId} size="sm" />
            <span className="ch-trl-row__txt">
              <b>{r.player}</b>{' '}
              <small className="ch-num">{[r.event ?? (r.kind === 'tournament' ? 'Tournament' : 'Qualifier'), r.qualifierRound ? `round ${r.qualifierRound}` : null, r.course, shortDay(r.date)].filter(Boolean).join(', ')}</small>
            </span>{' '}
            <span className="ch-trl-done" style={{ '--ch-trl-done': r.holes ? Math.min(1, r.scored / r.holes) : 0 } as CSSProperties} aria-hidden="true" />
            <span className="ch-trl-done__n ch-num">
              {r.scored} of {r.holes}
              <span className="ch-sr-only"> holes</span>
            </span>
          </li>
        ))}
      </ul>
      {rounds.length > ROWS && !all && (
        <CardFoot>
          <button data-ctl="CTL-P011-198" type="button" className="ch-trl-more" onClick={() => setAll(true)}>
            Show all {rounds.length}
            <Icon icon={ChevronDown} size={14} />
          </button>
        </CardFoot>
      )}
    </Tile>
  );
}
