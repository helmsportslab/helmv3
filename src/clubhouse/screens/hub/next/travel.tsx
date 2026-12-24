'use client';

/**
 * Team Hub, Travel (RD-003 PR 3): the chosen trip as its boarding pass, then what the team needs to know about it (when and
 * where it leaves, stays and gets home, the plan, uniform, packing, rooms), the calendar day by day, who is traveling and
 * the later trips. The trip opened is remembered for the visit.
 */
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { ChHubTrip, ChHubTripEvent } from '../../../data/hub';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { Menu } from '../../../ui/Menu';
import { InlineNotice } from '../../../ui/Notices';
import { countdownWords } from '../../../lib/hub-tab-logic';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { PassFace } from '../board/PassFace';
import { PeopleChips } from '../board/PeopleChips';
import { HubCard, HubFailed, keepTokens } from './cards';
import type { HubNextProps } from './types';
import { Plane } from 'lucide-react';

/** The trip's calendar days from the trip builder's events (coach today; OPEN-DECISIONS 9 widens it to players). */
function tripDays(t: ChHubTrip, events: ReadonlyArray<ChHubTripEvent>): Array<{ date: string; label: string; rows: ChHubTripEvent[] }> {
  if (!t.departDate) return [];
  const end = t.returnDate ?? t.departDate;
  const inSpan = events.filter((e) => e.date <= end && (e.endDate ?? e.date) >= t.departDate!);
  const byDay = new Map<string, ChHubTripEvent[]>();
  for (const e of inSpan) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => ({ date, label: rows[0]!.label, rows }));
}

/** Days to go in words: the figure and its unit, or "Today" and "Tomorrow" on their own. */
function Countdown({ t }: { t: ChHubTrip }) {
  const cd = countdownWords(t.toGo ?? t.inDays);
  if (!cd) return null;
  return (
    <span className="ch-sl-count">
      {cd.figure != null ? <span className="ch-sl-count__n ch-num">{cd.figure}</span> : <b className="ch-sl-count__w">{cd.word}</b>}
      {cd.figure != null ? <small>{cd.word}</small> : null}
    </span>
  );
}

/** The trip's boarding pass, with the coach's Edit and Delete behind ⋯. A player not on it gets no countdown and no rail. */
function Pass({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const away = !coach && t.mine === false;
  const items = [
    ...(p.onEditTrip ? [{ label: 'Edit trip', icon: Pencil, onSelect: () => p.onEditTrip!(t) }] : []),
    ...(p.onDeleteTrip
      ? [
          {
            label: 'Delete trip',
            icon: Trash2,
            danger: true,
            onSelect: () => p.onDeleteTrip!(t),
          },
        ]
      : []),
  ];
  return (
    <section className="ch-sl-pass ch-ws-pass" aria-labelledby={`ch-ws-trip-${t.id}`}>
      <div className="ch-ws-pass__head">
        <h3 id={`ch-ws-trip-${t.id}`}>{t.name}</h3>
        {coach && items.length ? (
          <Menu
            label={`More for ${t.name}`}
            align="end"
            items={items}
            trigger={(m) => (
              <button data-ctl="CTL-P010-120" type="button" className="ch-ws-pass__more" aria-label={`More for ${t.name}`} {...m}>
                <Icon icon={Ellipsis} size={18} />
              </button>
            )}
          />
        ) : null}
      </div>
      {away ? <p className="ch-ws-pass__away">Team away. You’re not on this trip.</p> : <PassFace t={t} coach={coach} count={<Countdown t={t} />} />}
    </section>
  );
}

function Facts({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const days = p.data.tripEvents.error ? [] : tripDays(t, p.data.tripEvents.rows);
  const leaves = [t.depart ? keepTokens(t.depart) : null, t.from].filter(Boolean).join(' · ');
  const rows = (
    [
      ['Leaves', leaves],
      ['Stays', t.hotel],
      ['Home', t.back ? keepTokens(t.back) : null],
      ['Flight', t.flight],
      ['Plan', t.notes],
      ['Uniform', t.uniform],
      ['Pack', t.gear],
      ['Rooms', t.rooms],
    ] as Array<[string, string | null]>
  ).filter((x): x is [string, string] => !!x[1]);
  const missing = !t.hotel && !t.depart;
  return (
    <HubCard id={`ch-hn-itin-${t.id}`} className="ch-ws-facts">
      <h3 className="ch-sr-only">Itinerary</h3>
      {missing ? (
        <div className="ch-hn-quiet ch-hn-quiet--act">
          <span>{coach ? 'Add the hotel and bus time and players see them here.' : 'Your coaches haven’t added the hotel and bus time yet.'}</span>
          {coach && p.onEditTrip ? (
            <Button data-ctl="CTL-P010-097" size="sm" variant="secondary" onClick={() => p.onEditTrip!(t)}>
              Edit trip
            </Button>
          ) : null}
        </div>
      ) : null}
      {rows.length ? (
        <dl>
          {rows.map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      {days.length ? (
        <ol className="ch-hn-itin">
          {days.map((d) => (
            <li key={d.date}>
              <i className="ch-hn-itin__dot" aria-hidden="true" />
              <b className="ch-hn-itin__d">{d.label}</b>
              {d.rows.map((e) => (
                <span key={e.id} className="ch-hn-itin__e">
                  <b>{e.title}</b>
                  {e.location ? <em>{e.location}</em> : null}
                </span>
              ))}
            </li>
          ))}
        </ol>
      ) : null}
    </HubCard>
  );
}

function Travelers({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const going = t.travelers ?? [];
  const ids = new Set(t.travelerIds ?? []);
  const notGoing = !t.wholeTeam && t.travelerIds ? p.data.players.filter((x) => !ids.has(x.id)).map((x) => x.name) : [];
  const total = p.data.players.length || going.length;
  return (
    <section className="ch-ws-section" aria-labelledby={`ch-hn-trav-${t.id}`}>
      <div className="ch-ws-section__h">
        <h3 id={`ch-hn-trav-${t.id}`} className="ch-sr-only">
          Travelers
        </h3>
        <p className="ch-ws-section__big ch-num">
          {t.wholeTeam ? (
            'Whole team'
          ) : t.travelers == null ? (
            'Travelers'
          ) : (
            <>
              <span>{going.length}</span> of {total} traveling
            </>
          )}
        </p>
        {/* Travelers that didn't load can't be edited: a save would replace a list nobody saw. */}
        {p.onEditTravelers && (t.travelers != null || t.wholeTeam) ? (
          <Button data-ctl="CTL-P010-098" size="sm" variant="ghost" onClick={() => p.onEditTravelers!(t)}>
            Edit
          </Button>
        ) : null}
      </div>
      {!t.wholeTeam && t.travelers == null ? <p className="ch-hn-quiet">Who’s traveling didn’t load.</p> : null}
      <PeopleChips label="Travelers" people={[...going.map((name) => ({ name })), ...notGoing.map((name) => ({ name, out: 'Not traveling' }))]} />
    </section>
  );
}

function LaterTrips({ trips, onPick }: { trips: ChHubTrip[]; onPick: (t: ChHubTrip) => void }) {
  return (
    <section className="ch-ws-section" aria-labelledby="ch-hn-later">
      <div className="ch-ws-section__h">
        <h3 id="ch-hn-later">Later trips</h3>
      </div>
      <ul className="ch-ws-trips">
        {trips.map((t) => {
          const toGo = t.toGo ?? t.inDays;
          return (
            <li key={t.id}>
              <button data-ctl="CTL-P010-099" type="button" className="ch-ws-trips__b" onClick={() => onPick(t)}>
                <span>
                  <b>{t.name}</b>
                  <span>{[t.dates, t.destination].filter(Boolean).join(' · ')}</span>
                </span>
                {toGo != null && toGo >= 0 ? <em className="ch-num">{toGo === 0 ? 'Today' : toGo === 1 ? 'Tomorrow' : plural(toGo, 'day')}</em> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The trip opened last on Travel this visit (SPEC 2.1 4). */
let rememberedTrip: string | null = null;

export function HubTravel({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const reduced = useChReducedMotion();
  // Upcoming trips choose the default and list as later trips; any loaded trip (departures of the last 60 days too) can
  // be shown, so a link or Home's Itinerary naming a recent past trip opens that trip, not the first upcoming one.
  const pool = p.upcoming.length ? p.upcoming : p.tripRows;
  const [chosen, setChosen] = useState<string | null>(() => p.tripToFocus ?? rememberedTrip);
  const trip = p.tripRows.find((t) => t.id === chosen) ?? pool[0] ?? null;
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A trip that isn't here keeps its link, so "That trip isn't here" (CH-10391) shows until Travel is left (GAP-S-26).
    if (!p.tripToFocus || !p.tripRows.some((t) => t.id === p.tripToFocus)) return;
    setChosen(p.tripToFocus);
    p.onTripFocused();
    // Once, when a link names a trip.
  }, [p.tripToFocus]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t: ChHubTrip) => {
    haptic('select');
    rememberedTrip = t.id;
    setChosen(t.id);
    top.current?.scrollIntoView?.({
      block: 'start',
      behavior: reduced ? 'auto' : 'smooth',
    });
  };
  if (p.data.trips.error) return <HubFailed title="Travel" id="ch-hn-travel" code="CH-10207" what="travel" covered={p.covered} />;
  const notice = p.tripGone ? (
    <InlineNotice code="CH-10391" title="That trip isn’t here" body="It may have been removed, or it’s too far past to show in Team Hub." />
  ) : null;
  if (!trip) {
    return (
      <div className="ch-hn-stack">
        {notice}
        <EmptyState
          size="page"
          icon={Plane}
          next={coach ? 'page' : 'none'} // #2922: a coach acts from the page head; a player's coaches post
          code="CH-10308"
          shape="time"
          shapeCount={3}
          title="No trips planned"
          body={coach ? 'Plan a trip and players see the itinerary here.' : 'Trips your coaches plan show here with the bus time and hotel.'}
        />
      </div>
    );
  }
  const others = pool.filter((t) => t.id !== trip.id);
  // The itinerary is the travelers' (team-hub-12): a player not on the trip has the line on the pass instead.
  const facts = !coach && trip.mine === false ? null : <Facts t={trip} p={p} />;
  return (
    <div className="ch-hn-stack">
      {notice}
      <div ref={top}>
        <Pass key={trip.id} t={trip} p={p} />
      </div>
      {facts}
      {coach ? <Travelers t={trip} p={p} /> : null}
      {others.length ? <LaterTrips trips={others} onPick={pick} /> : null}
    </div>
  );
}
