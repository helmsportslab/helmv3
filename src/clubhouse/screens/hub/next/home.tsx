'use client';

/**
 * What the board's tiles and the Travel and Tasks workspaces share: the trip card with its rail and the task tick. Home
 * itself (the focal card, Waiting on, Your queue, the next 7 days, Updates, the latest post) went with the board (RD-003).
 */
import { Check, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ChHubTask, ChHubTrip } from '../../../data/hub';
import { Icon } from '../../../ui/Icon';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { countdownWords } from '../../../lib/hub-tab-logic';
import { categoryWord } from '../detail/Seat';
import { tripStay } from '../hub-summary';
import { useTaskSave } from '../parts';
import { HubFaces, keepTokens } from './cards';
import { HubFigure } from './HubFigure';
import type { HubNextProps } from './types';

/** The rail's three words for where the trip stands: what is still to come, and what has already happened. */
export const RAIL_WORDS = { before: ['Leaves', 'Stays', 'Home'], away: ['Left', 'Stays', 'Home'], past: ['Left', 'Stayed', 'Back'] } as const;

/** The focal card's name for the trip: the next one, the one the team is on, or one that is over. */
export function tripKicker(t: ChHubTrip, notMine: boolean): string {
  if (t.phase === 'past') return 'Past trip';
  if (notMine) return 'Team trip';
  if (t.phase !== 'away') return 'Next trip';
  return t.dayOf ? `On the road · Day ${t.dayOf[0]} of ${t.dayOf[1]}` : 'On the road';
}

/** The focal card's rail: Leaves, Stays, Home (SPEC 3.1). */
function Rail({ t }: { t: ChHubTrip }) {
  const [leaves, stays, home] = RAIL_WORDS[t.phase ?? 'before'];
  const stops: Array<[string, string | null, string | null]> = [
    // A date or a time keeps its spaces whole (A24); a stop's place breaks only after its " · ".
    [leaves, t.depart ? keepTokens(t.depart) : null, t.from],
    [stays, tripStay(t), t.hotel && t.destination ? t.destination.replace(/ · /g, '\u00a0· ') : null],
    [home, t.back ? keepTokens(t.back) : null, null],
  ];
  return (
    <dl className="ch-hn-rail">
      {stops.map(([k, b, em]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            <b>{b ?? 'Not set'}</b>
            {em ? <em>{em}</em> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The next trip, in forest, with its countdown, rail and travelers; a pager when more than one is coming. */
export function TripFocal({
  trips,
  coach,
  order,
  onItinerary,
  onEdit,
  onDelete,
}: {
  trips: ChHubTrip[];
  coach: boolean;
  order: number;
  onItinerary?: (t: ChHubTrip) => void;
  onEdit?: (t: ChHubTrip) => void;
  /** Travel's shown trip carries its own Delete, so a lone trip can be deleted too. */
  onDelete?: (t: ChHubTrip) => void;
}) {
  const [at, setAt] = useState(0);
  // What a page turn says, once, to a screen reader (GAP-H-20): empty until the first turn, so nothing is read on arrival.
  const [said, setSaid] = useState('');
  const i = Math.min(at, trips.length - 1);
  const t = trips[i]!;
  // A player who isn't on the trip gets no countdown and no rail: it isn't theirs to leave on (GAP-H-02, team-hub-12).
  const away = !coach && t.mine === false;
  const cd = away ? null : countdownWords(t.toGo ?? t.inDays);
  const page = (d: 1 | -1) => {
    haptic('select');
    const to = Math.max(0, Math.min(trips.length - 1, i + d));
    setAt(to);
    const next = trips[to];
    if (next) setSaid(`Trip ${to + 1} of ${trips.length}: ${next.name}, ${next.dates}`);
  };
  return (
    <section className="ch-hn-focal" aria-labelledby={`ch-hn-trip-${t.id}`}>
      <div className="ch-hn-focal__top">
        <span className="ch-hn-kick">{tripKicker(t, away)}</span>
        {trips.length > 1 && (
          <span className="ch-hn-pager ch-num">
            <button data-ctl="CTL-P010-079" type="button" aria-label="Previous trip" disabled={i === 0} onClick={() => page(-1)}>
              <Icon icon={ChevronLeft} size={16} />
            </button>
            {/* Not a live region: the turn is said once, below (GAP-H-20). */}
            <span>
              {i + 1} of {trips.length}
            </span>
            <button data-ctl="CTL-P010-080" type="button" aria-label="Next trip" disabled={i >= trips.length - 1} onClick={() => page(1)}>
              <Icon icon={ChevronRight} size={16} />
            </button>
          </span>
        )}
        {trips.length > 1 && (
          <span className="ch-sr-only" aria-live="polite">
            {said}
          </span>
        )}
      </div>
      <div className="ch-hn-focal__main">
        {cd && (
          <span className="ch-hn-count">
            {cd.figure != null ? <HubFigure value={cd.figure} order={order} className="ch-hn-count__n" /> : <b className="ch-hn-count__w">{cd.word}</b>}
            {cd.figure != null ? <small>{cd.word}</small> : null}
          </span>
        )}
        <span className="ch-hn-focal__name">
          <b id={`ch-hn-trip-${t.id}`}>{t.name}</b>
          <span>{[t.destination, t.dates ? keepTokens(t.dates) : null].filter(Boolean).join(' · ')}</span>
        </span>
      </div>
      {away ? null : <Rail t={t} />}
      <div className="ch-hn-focal__foot">
        {coach ? (
          t.travelers && t.travelers.length ? (
            <span className="ch-hn-focal__who">
              <HubFaces names={t.travelers} max={3} onForest />
              <span>
                {t.phase === 'past' ? `${plural(t.travelerCount ?? t.travelers.length, 'player')} traveled` : plural(t.travelerCount ?? t.travelers.length, 'player traveling', 'players traveling')}
                {t.cantGo?.length ? ` · ${t.cantGo.length} ${t.phase === 'past' ? 'couldn’t go' : 'can’t go'}` : ''}
              </span>
            </span>
          ) : t.cantGo?.length ? (
            <span className="ch-hn-focal__who">{plural(t.cantGo.length, 'player')} {t.phase === 'past' ? 'couldn’t go' : 'can’t go'}</span>
          ) : null
        ) : t.mine ? (
          <span className="ch-hn-focal__who">
            <Icon icon={Check} size={15} />
            <span>{t.phase === 'past' ? 'You traveled' : 'You’re traveling'}</span>
          </span>
        ) : away ? (
          <span className="ch-hn-focal__who">{t.phase === 'past' ? 'You weren’t on this trip.' : 'Team away. You’re not on this trip.'}</span>
        ) : null}
        <span className="ch-hn-focal__sp" />
        {onItinerary && (
          <button data-ctl="CTL-P010-081" type="button" className="ch-hn-fbtn" onClick={() => onItinerary(t)}>
            Itinerary
          </button>
        )}
        {coach && onEdit && (
          <button data-ctl="CTL-P010-082" type="button" className="ch-hn-fbtn is-solid" onClick={() => onEdit(t)}>
            <Icon icon={Pencil} size={15} />
            Edit trip
          </button>
        )}
        {coach && onDelete && (
          <button data-ctl="CTL-P010-101" type="button" className="ch-hn-fbtn" aria-label={`Delete ${t.name}`} onClick={() => onDelete(t)}>
            <Icon icon={Trash2} size={15} />
            Delete
          </button>
        )}
      </div>
    </section>
  );
}

/** A task row a player ticks (the Tasks tile and the Tasks workspace share it). */
export function TaskTick({ t, done, pending, onToggle }: { t: ChHubTask; done: boolean; pending: boolean; onToggle: HubNextProps['onToggle'] }) {
  const save = useTaskSave(done, onToggle);
  return (
    <button
      data-ctl="CTL-P010-086"

      type="button"
      // The hub's one task tick (hub.css .ch-hb-check): its fill draws from aria-pressed.
      className="ch-hb-check"
      aria-pressed={done}
      aria-label={`${t.title}${done ? ', done' : ''}`}
      disabled={pending}
      aria-busy={pending}
      onClick={() => {
        haptic('select');
        void save.run(t, !done);
      }}
    >
      <Icon icon={Check} size={15} />
    </button>
  );
}

/** A tick in flight (CH-10410): the row says it is saving, by name, until the server answers. */
export function TaskSaving({ t, className }: { t: ChHubTask; className?: string }) {
  return (
    <span className={className} role="status" data-ch-code="CH-10410" aria-label={`Saving ${t.title}`}>
      Saving…
    </span>
  );
}

/** A task's own words in one line: what the coach wrote, else its category. */
export const taskLine = (t: ChHubTask): string | null => t.description?.split('\n').find((l) => l.trim())?.trim() ?? categoryWord(t.category);
