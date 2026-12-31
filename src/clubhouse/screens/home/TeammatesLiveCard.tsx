'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { LIVE_COPY, OWN_COPY } from '../../live/copy';
import { feedProblem } from '../../live/FreshnessChip';
import { isOnCourse, sortLanes, type LiveSnapshot } from '../../live/model';
import { LiveAnnouncer } from '../../live/LiveAnnouncer';
import { PlayerLane } from '../../live/PlayerLane';
import { useLiveRounds } from '../../live/use-live-rounds';
import { useChMotionMode, useChReducedMotion } from '../../lib/reduced-motion';
import { useChClock } from '../../lib/use-clock';
import { useNow } from '../../lib/use-now';
import { PlayerLiveSheet } from '../live/PlayerLiveSheet';
import { liveReadFailed } from './model';
import { arrive } from './use-arrive';
import '../../styles/live.css';

const LIMIT = 4;

/**
 * Player Home, "Teammates on the course · n" (4.5, CH-16682): the teammates who chose to show their round to the team,
 * as compact lanes. It is drawn only while the viewer has no round of their own on the course (their own round hides
 * the team's, Rule 4.3a) and at least one teammate is sharing. A lane opens a read-only sheet: no Message, no
 * qualifier link. Four lanes, then "See all n" opens the rest here (a player has no live view of their own).
 *
 * A read that failed keeps the lanes on screen with "Can’t refresh right now" in the head (CH-16604). With no lane to
 * keep, the player's own card, drawn beside this one wherever it is, says "Live rounds didn’t load" (CH-2222) once for
 * both, so this one draws nothing rather than a second line.
 */
export function TeammatesLiveCard({ initial, playerId, frozen = false, now: frozenNow, serverNow }: { initial: LiveSnapshot; playerId: string; frozen?: boolean; now?: number; /** When the server built the page (ms), so the card is in its first paint. */ serverNow?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const live = useLiveRounds({ initial, role: 'player', playerId, hold: open != null, frozen, listen: true });
  const ticking = useNow();
  const now = frozenNow ?? ticking?.getTime() ?? serverNow ?? null;
  const hours = useChClock();
  const reduced = useChReducedMotion();
  const motion = useChMotionMode();
  const list = useRef<HTMLUListElement | null>(null);
  // See all: the button leaves, so focus goes to the first lane it added, and the added lanes fade up into the list.
  useLayoutEffect(() => {
    if (!all || !list.current) return;
    const added = [...list.current.children].slice(LIMIT);
    added[0]?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    for (const lane of added) arrive(lane, motion, true);
    // The tap alone runs it, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);
  if (now == null) return null;

  const own = live.lanes.some((l) => l.playerId === playerId && isOnCourse(l, now));
  const mates = sortLanes(
    live.lanes.filter((l) => l.playerId !== playerId && l.share === 'team' && isOnCourse(l, now)),
    'to_par',
  );
  if (own || mates.length === 0) return null;
  const problem = liveReadFailed(live, frozen) ? feedProblem(live.feed === 'offline' ? 'offline' : 'paused') : null;

  const shown = all ? mates : mates.slice(0, LIMIT);
  const selected = live.lanes.find((l) => l.roundId === open) ?? null;
  const title = OWN_COPY.teammates(mates.length);

  return (
    <section className="ch-lv-card" aria-labelledby="ch-lv-mates-title" data-density="phone">
      <header className="ch-lv-card__head">
        {!problem && <span className="ch-lv-dot" aria-hidden="true" />}
        <h2 id="ch-lv-mates-title" data-ch-code="CH-16682">
          {title}
        </h2>
        {problem && (
          <span className="ch-lv-card__problem" role="status" data-ch-code={problem.code}>
            {problem.text}
          </span>
        )}
      </header>
      <ul ref={list} className="ch-lv-list" aria-label={title}>
        {shown.map((l) => (
          <PlayerLane key={l.roundId} lane={l} density="compact" now={now} hours={hours} change={live.changes.get(l.roundId)} reduced={reduced} onOpen={(x) => setOpen(x.roundId)} />
        ))}
      </ul>
      {mates.length > LIMIT && !all && (
        <button data-ctl="CTL-P002-072" type="button" className="ch-lv-card__more" data-ch-code="CH-16606" onClick={() => setAll(true)}>
          {LIVE_COPY.seeAll(mates.length)}
        </button>
      )}
      <LiveAnnouncer moments={live.moments} enabled />
      <PlayerLiveSheet lane={selected} moments={live.moments} now={now} coach={false} hours={hours} onClose={() => setOpen(null)} />
    </section>
  );
}
