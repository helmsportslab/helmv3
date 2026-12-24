'use client';

import { useLayoutEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createTournamentFromRounds } from '@/app/golf/actions/tournaments-suggest';
import type { ChEventSuggestion } from '../../data/team-rounds-shape';
import { firstName } from '../../lib/names';
import { useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Section';
import { useToast } from '../../ui/Toast';
import { useTourPaths } from '../tournaments/paths';
import { dateRange } from './EventBoard';

const PREFIX = 'ch-not-event:';

/** "Ann, Ben and Cole", or the first three and how many more. */
export function namesLine(players: readonly string[]): string {
  const first = players.map(firstName);
  if (first.length > 4) return `${first.slice(0, 3).join(', ')} and ${first.length - 3} more`;
  return first.length < 2 ? (first[0] ?? '') : `${first.slice(0, -1).join(', ')} and ${first.at(-1)}`;
}

/**
 * "Was this a tournament?" (RND-C36): tournament rounds several players posted together that belong to no event. One tap makes the event
 * and links them, so they get a board. "Not one event" is remembered on this device and changes nothing, so the rounds can still be
 * linked one by one from Tournaments.
 */
export function EventSuggestion({ suggestion: s, onMade }: { suggestion: ChEventSuggestion; onMade: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const paths = useTourPaths();
  const [hidden, setHidden] = useState(false);
  useLayoutEffect(() => {
    try {
      if (window.localStorage.getItem(PREFIX + s.key)) setHidden(true);
    } catch {
      // Storage that is blocked: the question is asked again next time.
    }
  }, [s.key]);
  const make = useAction('rounds.eventFromRounds', createTournamentFromRounds, { done: '', failed: 'Couldn’t make the event', hint: 'No event was made and the rounds are as they were. Try again.', code: 'CH-11938' });

  if (hidden) return null;
  const create = async () => {
    const res = await make.run(s.roundIds);
    if (!res.success || !res.data) return;
    const { id, name } = res.data;
    setHidden(true);
    toast({ title: `${name} is set up`, body: 'Open it to change its name or set the lineup.', code: 'CH-11939', action: { label: 'Open', run: () => router.push(paths.desk(id)) } });
    onMade();
  };
  const dismiss = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(PREFIX + s.key, '1');
    } catch {
      // Hidden for this visit only.
    }
  };
  return (
    <Section id="ch-trb-suggest" title="Was this a tournament?">
      <p className="ch-trb-note is-block" data-ch-code="CH-11937">
        {`${namesLine(s.players)} posted ${s.roundIds.length} tournament rounds at ${s.course}, ${dateRange(s.start, s.end)}. Make it an event and they get a board, and it goes on the team calendar.`}
      </p>
      <div className="ch-trd-more">
        <Button data-ctl="CTL-P011-199" variant="primary" size="sm" busy={make.pending} onClick={() => void create()}>
          Make the event
        </Button>
        <Button data-ctl="CTL-P011-200" variant="secondary" size="sm" disabled={make.pending} onClick={dismiss}>
          Not one event
        </Button>
      </div>
    </Section>
  );
}
