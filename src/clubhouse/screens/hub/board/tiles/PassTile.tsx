'use client';

/**
 * The boarding pass (RD-003, tile 2): the forest card TripFocal draws today. A pager ("1 of 2") when several trips are coming,
 * the event name as the tile's title, Leaves, Plays, days to go, faces and "5 traveling", and where the team stays. A player on
 * the trip reads "You’re traveling" in place of the faces. No trip planned: the bus in a dashed square, and a coach's one button.
 */
import { Bus, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { ChHubTrip, ChTeamHub } from '../../../../data/hub';
import { countdownWords, initials } from '../../../../lib/hub-tab-logic';
import { haptic } from '../../../../lib/haptics';
import { Icon } from '../../../../ui/Icon';
import { keepTokens } from '../../next/cards';
import { HubFigure } from '../../next/HubFigure';
import { tripStay } from '../../hub-summary';
import { useBoardArrival } from '../arrival';
import { Tile, TileFailed, type OpenTile } from './Tile';

export function PassTile({
  trips,
  error,
  role,
  covered,
  open,
  onPlan,
  onFocusTrip,
}: {
  trips: ChHubTrip[];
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
      <dl className="ch-sl-pass__rail">
        <div>
          <dt>Leaves</dt>
          <dd>
            <b>{t.from ?? 'Not set'}</b>
            <em>{t.depart ? keepTokens(t.depart) : 'Not set'}</em>
          </dd>
        </div>
        <span className="ch-sl-pass__way" aria-hidden="true">
          <Icon icon={Bus} size={18} />
        </span>
        <div className="is-end">
          <dt>Plays</dt>
          <dd>
            <b>{t.destination ?? 'Not set'}</b>
            <em>{t.dates ? keepTokens(t.dates) : 'Not set'}</em>
          </dd>
        </div>
      </dl>
      <div className="ch-sl-pass__perf" aria-hidden="true" />
      <div className="ch-sl-pass__foot">
        <span className="ch-sl-pass__left">
          {cd ? (
            <span className="ch-sl-count">
              {cd.figure != null ? <HubFigure value={cd.figure} slips={{ tile: 1, first }} className="ch-sl-count__n" /> : <b className="ch-sl-count__w">{cd.word}</b>}
              {cd.figure != null ? <small>{cd.word}</small> : null}
            </span>
          ) : null}
          {coach && t.travelers && t.travelers.length ? (
            <span className="ch-sl-faces is-forest" aria-hidden="true">
              {t.travelers.slice(0, 3).map((n, k) => (
                <i key={`${n}-${k}`}>{initials(n)}</i>
              ))}
            </span>
          ) : null}
        </span>
        <span className="ch-sl-pass__right">
          {coach ? (
            t.travelers && t.travelers.length ? <b>{`${t.travelerCount ?? t.travelers.length} traveling`}</b> : null
          ) : t.mine ? (
            <b className="ch-sl-pass__you">
              <Icon icon={Check} size={15} />
              You’re traveling
            </b>
          ) : null}
          <span>{t.hotel ? `Stays at ${t.hotel}` : tripStay(t)}</span>
        </span>
      </div>
    </Tile>
  );
}
