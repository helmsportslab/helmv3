'use client';

/**
 * Team Hub, Travel (RD-003 PR 3): the chosen trip as its boarding pass, then what the team needs to know about it (when and
 * where it leaves, stays and gets home, the plan, uniform, packing, rooms), the calendar day by day, who is traveling and
 * the later trips. The trip opened is remembered for the visit.
 */
import { Backpack, BedDouble, CalendarRange, ChevronRight, ClipboardList, Ellipsis, House, KeyRound, Navigation, Pencil, Phone, Shirt, Trash2, type LucideIcon } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { ChHubTrip, ChHubTripPlanEvent } from '../../../data/hub';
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
import { rideOf } from '../board/ride';
import { tripWaiting } from '../detail/model';
import { DateSeat, IconSeat } from '../detail/Seat';
import { WaitingOn } from '../detail/WaitingOn';
import { HubCard, HubFailed, keepTokens } from './cards';
import { RAIL_WORDS, tripKicker } from './home';
import type { HubNextProps } from './types';
import { Plane } from 'lucide-react';

/** The trip's plan by the day each event starts. */
function tripDays(plan: ReadonlyArray<ChHubTripPlanEvent>): Array<{ date: string; label: string; rows: ChHubTripPlanEvent[] }> {
  const byDay = new Map<string, ChHubTripPlanEvent[]>();
  for (const e of plan) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => ({ date, label: rows[0]!.label, rows }));
}

/** The hotel's address opens a map and its phone starts a call. */
function HotelLinks({ t }: { t: ChHubTrip }) {
  const dial = t.hotelPhone?.replace(/[^\d+]/g, '');
  if (!t.hotelAddress && !t.hotelPhone) return null;
  return (
    <span className="ch-hn-facts__links">
      {t.hotelAddress ? (
        <a data-ctl="CTL-P010-119" href={`https://maps.apple.com/?q=${encodeURIComponent(t.hotelAddress)}`} target="_blank" rel="noopener noreferrer">
          <Icon icon={Navigation} size={14} />
          <span>{t.hotelAddress}</span>
        </a>
      ) : null}
      {t.hotelPhone && dial ? (
        <a data-ctl="CTL-P010-120" href={`tel:${dial}`}>
          <Icon icon={Phone} size={14} />
          <span className="ch-num">{t.hotelPhone}</span>
        </a>
      ) : null}
    </span>
  );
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
        <div>
          <span className="ch-ws-pass__kick">{tripKicker(t, away)}</span>
          <h3 id={`ch-ws-trip-${t.id}`}>{t.name}</h3>
        </div>
        {coach && items.length ? (
          <Menu
            label={`More for ${t.name}`}
            align="end"
            items={items}
            trigger={(m) => (
              <button data-ctl="CTL-P010-129" type="button" className="ch-ws-pass__more" aria-label={`More for ${t.name}`} {...m}>
                <Icon icon={Ellipsis} size={18} />
              </button>
            )}
          />
        ) : null}
      </div>
      {away ? <p className="ch-ws-pass__away">{t.phase === 'past' ? 'You weren’t on this trip.' : 'Team away. You’re not on this trip.'}</p> : <PassFace t={t} coach={coach} count={<Countdown t={t} />} />}
    </section>
  );
}

const FACT_ICON: Record<string, LucideIcon> = { stays: BedDouble, home: House, flight: Plane, plan: ClipboardList, uniform: Shirt, pack: Backpack, rooms: KeyRound };

function Facts({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const days = tripDays(t.plan ?? []);
  const [rideIcon, ride] = rideOf(t);
  const [left, stays, home] = RAIL_WORDS[t.phase ?? 'before'];
  // "Van leaves" before the trip, "Van left" once it has.
  const leaves = ride ? `${ride} ${left.toLowerCase()}` : left;
  const hotel = t.hotel ?? (t.hotelAddress || t.hotelPhone ? 'Hotel' : null);
  const rows = (
    [
      ['ride', leaves, [t.depart ? keepTokens(t.depart) : null, t.from].filter(Boolean).join(' · ')],
      ['stays', stays, hotel],
      ['home', home, t.back ? keepTokens(t.back) : null],
      ['flight', 'Flight', t.flight],
      ['plan', 'Plan', t.notes],
      ['uniform', 'Uniform', t.uniform],
      ['pack', 'Pack', t.gear],
      ['rooms', 'Rooms', t.rooms],
    ] as Array<[string, string, string | null]>
  ).filter((x): x is [string, string, string] => !!x[2]);
  const missing = !hotel && !t.depart;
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
          {rows.map(([k, label, v]) => (
            <Fragment key={k}>
              <dt>
                <IconSeat icon={k === 'ride' ? rideIcon : FACT_ICON[k]!} />
                {label}
              </dt>
              <dd>
                {v}
                {k === 'stays' ? <HotelLinks t={t} /> : null}
              </dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      {t.plan === null ? <p className="ch-hn-quiet">The day by day didn’t load.</p> : null}
      {days.length ? (
        <div className="ch-hd-days">
        <h4 className="ch-hd-subhead">
          <Icon icon={CalendarRange} size={16} />
          Day by day
        </h4>
        <ol className="ch-hn-itin">
          {days.map((d) => (
            <li key={d.date}>
              <i className="ch-hn-itin__dot" aria-hidden="true" />
              <b className="ch-hn-itin__d">{d.label}</b>
              {d.rows.map((e) => {
                const meta = [e.time, e.location, e.through ? `through ${e.through}` : null].filter(Boolean).join(' · ');
                return (
                  <span key={e.id} className="ch-hn-itin__e">
                    <b>{e.title}</b>
                    {meta ? <em>{meta}</em> : null}
                  </span>
                );
              })}
            </li>
          ))}
        </ol>
        </div>
      ) : null}
    </HubCard>
  );
}

function Travelers({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const going = t.travelers ?? [];
  const ids = new Set(t.travelerIds ?? []);
  const cantGo = t.cantGo ?? [];
  const notGoing = !t.wholeTeam && t.travelerIds ? p.data.players.filter((x) => !ids.has(x.id) && !cantGo.includes(x.name)).map((x) => x.name) : [];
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
      {cantGo.length ? <p className="ch-hn-meta is-warn">Can’t go: {cantGo.join(', ')}</p> : null}
    </section>
  );
}

function LaterTrips({ trips, past, onPick }: { trips: ChHubTrip[]; past: boolean; onPick: (t: ChHubTrip) => void }) {
  return (
    <section className="ch-ws-section" aria-labelledby="ch-hn-later">
      <div className="ch-ws-section__h">
        <h3 id="ch-hn-later">{past ? 'Past trips' : 'Later trips'}</h3>
      </div>
      <ul className="ch-ws-trips">
        {trips.map((t) => {
          const toGo = t.toGo ?? t.inDays;
          return (
            <li key={t.id}>
              <button data-ctl="CTL-P010-099" type="button" className="ch-ws-trips__b" onClick={() => onPick(t)}>
                {t.departDate ? <DateSeat iso={t.departDate} /> : null}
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

/** What the trip's travelers still have open, so a coach settles it before the bus. */
function BeforeLeaving({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const waiting = tripWaiting(p.data.ledger, t);
  return waiting ? <WaitingOn key={t.id} waiting={waiting} id="ch-hd-before" title="Before you leave" who="traveler" onOpenItem={p.openItem} /> : null;
}

/** A traveler's own open things, one press from the list that settles them. */
function MineFirst({ t, p }: { t: ChHubTrip; p: HubNextProps }) {
  const left = p.queue?.left ?? 0;
  if (!t.mine || t.phase === 'past' || t.phase === 'away' || !left) return null;
  return (
    <button data-ctl="CTL-P010-135" type="button" className="ch-hn-card ch-hd-mine ch-br-press" onClick={() => p.go('tasks')}>
      <IconSeat icon={ClipboardList} />
      <span>
        <b className="ch-num">{plural(left, 'thing')} waiting on you</b>
        <span>Settle it before you leave</span>
      </span>
      <Icon icon={ChevronRight} size={18} />
    </button>
  );
}

/** The trip opened last on Travel this visit (SPEC 2.1 4). */
let rememberedTrip: string | null = null;

export function HubTravel({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const reduced = useChReducedMotion();
  // Upcoming trips choose the default and list as later trips; any loaded trip (departures of the last 60 days too) can
  // be shown, so a link or Home's Itinerary naming a recent past trip opens that trip, not the first upcoming one.
  // With none coming, the trip just taken leads and the ones before it follow.
  const past = p.upcoming.length === 0;
  const pool = past ? [...p.tripRows].sort((a, b) => (b.departDate ?? '').localeCompare(a.departDate ?? '')) : p.upcoming;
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
      <div className="ch-hn-stack ch-br-empty">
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
      {coach ? <BeforeLeaving t={trip} p={p} /> : <MineFirst t={trip} p={p} />}
      {coach ? <Travelers t={trip} p={p} /> : null}
      {others.length ? <LaterTrips trips={others} past={past} onPick={pick} /> : null}
    </div>
  );
}
