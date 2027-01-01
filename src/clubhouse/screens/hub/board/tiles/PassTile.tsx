'use client';

/**
 * The boarding pass (RD-003, tile 2): the forest card TripFocal draws today. A pager ("1 of 2") when several trips are coming,
 * the event name as the tile's title, Leaves, Plays, days to go, faces and "5 traveling", and where the team stays. A player on
 * the trip reads "You’re traveling" in place of the faces. No trip planned: the bus in a dashed square, and a coach's one button.
 */
import { Backpack, Bus, ChevronLeft, ChevronRight, CircleCheck, Hourglass } from 'lucide-react';
import { useState } from 'react';
import type { ChHubTrip, ChTeamHub } from '../../../../data/hub';
import { countdownWords } from '../../../../lib/hub-tab-logic';
import { haptic } from '../../../../lib/haptics';
import { Icon } from '../../../../ui/Icon';
import { HubFigure } from '../../next/HubFigure';
import { tripWaiting, waitingLine } from '../../detail/model';
import { TileFoot } from '../../detail/TileFoot';
import { PassFace } from '../PassFace';
import { useBoardArrival } from '../arrival';
import { Tile, TileFailed, type OpenTile } from './Tile';

/** What is left before the bus: a coach reads who still has something open, a traveler what to bring. */
function BeforeLeaving({ t, coach, ledger }: { t: ChHubTrip; coach: boolean; ledger: ChTeamHub['ledger'] }) {
  if (coach) {
    const waiting = tripWaiting(ledger, t);
    const line = waitingLine(waiting, 'traveler');
    return line ? <TileFoot icon={waiting?.rows.length ? Hourglass : CircleCheck}>{line}</TileFoot> : null;
  }
  const bring = t.mine && t.phase !== 'past' ? [t.uniform, t.gear].filter(Boolean).join(' · ') : '';
  return bring ? <TileFoot icon={Backpack}>{bring}</TileFoot> : null;
}

export function PassTile({
  trips,
  ledger,
  error,
  role,
  covered,
  open,
  onPlan,
  onFocusTrip,
}: {
  trips: ChHubTrip[];
  ledger?: ChTeamHub['ledger'];
  error: boolean;
  role: ChTeamHub['role'];
  covered: boolean;
  open: OpenTile;
  onPlan?: () => void;
  /** Travel opens on the trip the card shows, not the first. */
  onFocusTrip?: (id: string) => void;
}) {
  const coach = role === 'coach';
  const { first } = useBoardArrival();
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState('');
  if (error) {
    return (
      <Tile index={1} tab="travel" title="Travel" open={open} className="is-failed">
        <TileFailed what="travel" code="CH-10207" covered={covered} />
      </Tile>
    );
  }
  if (!trips.length) {
    return (
      <Tile index={1} tab="travel" title="Travel" open={open} className="is-empty">
        <div className="ch-sl-empty">
          <span className="ch-sl-outline ch-sl-outline--icon" aria-hidden="true">
            <Icon icon={Bus} size={22} />
          </span>
          <b>No trips planned</b>
          {coach ? <span>Plan one and the team gets the itinerary.</span> : null}
          {coach && onPlan ? (
            <button data-ctl="CTL-P010-109" type="button" className="ch-sl-btn is-wide" data-slips-act onClick={onPlan}>
              Plan a trip
            </button>
          ) : null}
        </div>
      </Tile>
    );
  }
  const i = Math.min(at, trips.length - 1);
  const t = trips[i]!;
  const cd = countdownWords(t.toGo ?? t.inDays);
  const page = (d: 1 | -1) => {
    haptic('select');
    const to = Math.max(0, Math.min(trips.length - 1, i + d));
    setAt(to);
    const next = trips[to];
    if (next) setSaid(`Trip ${to + 1} of ${trips.length}: ${next.name}, ${next.dates}`);
  };
  const pager =
    trips.length > 1 ? (
      <span className="ch-sl-pager ch-num" data-slips-act>
        <button data-ctl="CTL-P010-110" type="button" aria-label="Previous trip" disabled={i === 0} onClick={() => page(-1)}>
          <Icon icon={ChevronLeft} size={16} />
        </button>
        <span>
          {i + 1} of {trips.length}
        </span>
        <button data-ctl="CTL-P010-111" type="button" aria-label="Next trip" disabled={i >= trips.length - 1} onClick={() => page(1)}>
          <Icon icon={ChevronRight} size={16} />
        </button>
        <span className="ch-sr-only" aria-live="polite">
          {said}
        </span>
      </span>
    ) : null;
  return (
    <Tile index={1} tab="travel" title={t.name} aside={pager} asideEnd chevron={false} open={(tab, el) => { onFocusTrip?.(t.id); open(tab, el); }} className="ch-sl-pass" label={`${t.name}, open Travel`}>
      <PassFace
        t={t}
        coach={coach}
        count={
          cd ? (
            <span className="ch-sl-count">
              {cd.figure != null ? <HubFigure value={cd.figure} slips={{ tile: 1, first }} className="ch-sl-count__n" /> : <b className="ch-sl-count__w">{cd.word}</b>}
              {cd.figure != null ? <small>{cd.word}</small> : null}
            </span>
          ) : null
        }
      />
      <BeforeLeaving t={t} coach={coach} ledger={ledger} />
    </Tile>
  );
}
