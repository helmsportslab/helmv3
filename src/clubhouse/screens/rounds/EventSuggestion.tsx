'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createTournamentFromRounds } from '@/app/golf/actions/tournaments-suggest';
import type { ChEventSuggestion } from '../../data/team-rounds-shape';
import { firstName } from '../../lib/names';
import { Button } from '../../ui/Button';
import { Tile } from '../../ui/Tile';
import { useToast } from '../../ui/Toast';
import { useTourPaths } from '../tournaments/paths';
import { dateRange, Opens, WaitingDot } from './EventBoard';
import { SaveFailed, usePopupSave } from './frame/SaveFailed';

/** Keeps the dates on one line of the question: "Dec" never ends a line with "28–29" on the next. */
const NBSP = '\u00a0';
const PREFIX = 'ch-not-event:';
/** The answer stays on the button this long before the card folds away (Rounds plan, section 7). */
const SAID_MS = 700;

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
export function EventSuggestion({ suggestion: s, onAnswering, onMade }: { suggestion: ChEventSuggestion; /** The event is being made: keep the card until it has folded (null), though the page no longer asks. */ onAnswering: (s: ChEventSuggestion | null) => void; onMade: () => void }) {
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
  /** Answered: the card folds away, then goes. */
  const [closing, setClosing] = useState(false);
  const [made, setMade] = useState(false);
  const id = useId();
  // A failure is said on the card while it is here (CH-11938), so the question and both answers stay in reach.
  const make = usePopupSave('rounds.eventFromRounds', createTournamentFromRounds, { done: '', failed: 'Couldn’t make the event', hint: 'No event was made and the rounds are as they were. Try again.', code: 'CH-11938' }, { open: !hidden });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (hidden) return null;
  const create = async () => {
    onAnswering(s);
    const res = await make.run(s.roundIds);
    // Not made: the card keeps the failure, whatever tab the coach has gone to, until it is tried again or answered.
    if (!res.success || !res.data) return;
    const { id: event, name } = res.data;
    setMade(true);
    timer.current = setTimeout(() => setClosing(true), SAID_MS);
    toast({ title: `${name} is set up`, body: 'Open it to change its name or set the lineup.', code: 'CH-11939', action: { label: 'Open', run: () => router.push(paths.desk(event)) } });
    onMade();
  };
  const dismiss = () => {
    setClosing(true);
    try {
      window.localStorage.setItem(PREFIX + s.key, '1');
    } catch {
      // Hidden for this visit only.
    }
  };
  return (
    <Opens open={!closing} id={id} className="ch-trl-askbox" onShut={() => onAnswering(null)}>
      <Tile
        flush
        list
        className="ch-trl-card ch-trl-ask"
        title={
          <>
            <WaitingDot />
            Was this a tournament?
          </>
        }
      >
        <div className="ch-trl-ask__in">
          <p className="ch-trl-ask__q" data-ch-code="CH-11937">
            {`${namesLine(s.players)} posted ${s.roundIds.length} tournament rounds at ${s.course}, ${dateRange(s.start, s.end).replaceAll(' ', NBSP)}. Make it an event and they get a board, and it goes on the team calendar.`}
          </p>
          <SaveFailed failure={make.failure} />
          <div className="ch-trl-ask__acts">
            <Button data-ctl="CTL-P011-199" variant="primary" busy={make.pending} done={made} doneLabel="Made" announceDone={false} onClick={() => void create()}>
              Make the event
            </Button>
            <Button data-ctl="CTL-P011-200" variant="secondary" disabled={make.pending || made} onClick={dismiss}>
              Not one event
            </Button>
          </div>
        </div>
      </Tile>
    </Opens>
  );
}
