'use client';

/**
 * Team Hub "Next up", Travel (docs/clubhouse/team-hub SPEC 5): the chosen trip in forest, its itinerary (three facts and
 * the day by day), the travelers (coach), and the later trips. The trip opened is remembered for the visit.
 */
import { Bed, Bus, Car, ChevronRight, Clock, MapPin, Navigation, Phone, Plane, Trash2, Users, Van, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChHubTrip, ChHubTripPlanEvent } from '../../../data/hub';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { HubCard, HubFailed, HubQuiet, HubSquare, HubStep } from './cards';
import { HubFigure } from './HubFigure';
import { TripFocal } from './home';
import type { HubNextProps } from './types';

/** How the team travels, as its icon and who leaves: "Van leaves" before, "Van left" after. */
const RIDE: Record<string, [LucideIcon, string]> = { bus: [Bus, 'Bus'], van: [Van, 'Van'], flight: [Plane, 'Flight'], fly: [Plane, 'Flight'], carpool: [Car, 'Carpool'] };
const rideOf = (t: ChHubTrip): [LucideIcon, string | null] => RIDE[t.transport ?? ''] ?? [MapPin, null];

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
        <a data-ctl="CTL-P010-105" href={`https://maps.apple.com/?q=${encodeURIComponent(t.hotelAddress)}`} target="_blank" rel="noopener noreferrer">
          <Icon icon={Navigation} size={14} />
          <span>{t.hotelAddress}</span>
        </a>
      ) : null}
      {t.hotelPhone && dial ? (
        <a data-ctl="CTL-P010-106" href={`tel:${dial}`}>
          <Icon icon={Phone} size={14} />
          <span className="ch-num">{t.hotelPhone}</span>
        </a>
      ) : null}
    </span>
  );
}

function Itinerary({ t, p, order }: { t: ChHubTrip; p: HubNextProps; order: number }) {
  const coach = p.data.role === 'coach';
  const days = tripDays(t.plan ?? []);
  const [rideIcon, ride] = rideOf(t);
  const gone = t.phase === 'away' || t.phase === 'past';
  const leaves = [ride, gone ? (ride ? 'left' : 'Left') : ride ? 'leaves' : 'Leaves'].filter(Boolean).join(' ');
  const hotel = t.hotel ?? (t.hotelAddress || t.hotelPhone ? 'Hotel' : null);
  const facts: Array<{ icon: LucideIcon; main: string | null; sub: string | null; links?: boolean }> = [
    { icon: rideIcon, main: t.depart ? `${leaves} ${t.depart}` : null, sub: t.from },
    // The address stands in for the trip's place once the coach has added it.
    { icon: Bed, main: hotel, sub: hotel && !t.hotelAddress ? t.destination : null, links: true },
    { icon: Clock, main: t.back ? `Back ${t.back}` : null, sub: null },
  ];
  const missing = !hotel && !t.depart && !t.back;
  return (
    <HubStep order={order}>
      <HubCard title="Itinerary" id={`ch-hn-itin-${t.id}`} aside={<span className="ch-hn-aside ch-num">{t.dates}</span>}>
        {missing ? (
          <div className="ch-hn-quiet ch-hn-quiet--act">
            <span>{coach ? 'Add the hotel and bus time and players see them here.' : 'Your coaches haven’t added the hotel and bus time yet.'}</span>
            {coach && p.onEditTrip ? (
              <Button data-ctl="CTL-P010-097" size="sm" variant="secondary" onClick={() => p.onEditTrip!(t)}>
                Edit trip
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="ch-hn-facts">
            {facts
              .filter((x) => x.main)
              .map((x, i) => (
                <li key={i}>
                  <Icon icon={x.icon} size={18} />
                  <span>
                    <b>{x.main}</b>
                    {x.sub ? <em>{x.sub}</em> : null}
                    {x.links ? <HotelLinks t={t} /> : null}
                  </span>
                </li>
              ))}
          </ul>
        )}
        {t.plan === null ? <p className="ch-hn-quiet">The day by day didn’t load.</p> : null}
        {days.length > 0 && (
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
        )}
        {[
          t.uniform && ['Uniform', t.uniform],
          t.gear && ['Gear', t.gear],
          t.rooms && ['Rooms', t.rooms],
          t.flight && ['Flight', t.flight],
          t.notes && ['Notes', t.notes],
        ]
          .filter((x): x is [string, string] => !!x)
          .map(([k, v]) => (
            <p key={k} className="ch-hn-note">
              <span className="ch-hn-k">{k}</span>
              <span>{v}</span>
            </p>
          ))}
      </HubCard>
    </HubStep>
  );
}

function Travelers({ t, p, order }: { t: ChHubTrip; p: HubNextProps; order: number }) {
  const going = t.travelers ?? [];
  const ids = new Set(t.travelerIds ?? []);
  const cantGo = t.cantGo ?? [];
  const notGoing = t.travelerIds ? p.data.players.filter((x) => !ids.has(x.id) && !cantGo.includes(x.name)).map((x) => x.name) : [];
  const total = p.data.players.length || going.length;
  return (
    <HubStep order={order}>
      <HubCard
        title="Travelers"
        id={`ch-hn-trav-${t.id}`}
        aside={
          // Travelers that didn't load can't be edited: a save would replace a list nobody saw.
          p.onEditTravelers && (t.travelers != null || t.wholeTeam) ? (
            <Button data-ctl="CTL-P010-098" size="sm" variant="ghost" onClick={() => p.onEditTravelers!(t)}>
              Edit
            </Button>
          ) : null
        }
      >
        {t.wholeTeam ? (
          <p className="ch-hn-big">
            Whole team{t.travelers?.length ? <span> · {plural(t.travelers.length, 'player')}</span> : null}
          </p>
        ) : t.travelers == null ? (
          <p className="ch-hn-quiet">Who’s traveling didn’t load.</p>
        ) : (
          <>
            <p className="ch-hn-big">
              <HubFigure value={going.length} of={total} />
              <span> traveling</span>
            </p>
            {going.length ? (
              <ul className="ch-hn-tgrid">
                {going.map((n) => (
                  <li key={n}>
                    <Icon icon={Users} size={14} />
                    {n}
                  </li>
                ))}
              </ul>
            ) : null}
            {cantGo.length ? <p className="ch-hn-meta is-warn">Can’t go: {cantGo.join(', ')}</p> : null}
            {notGoing.length ? <p className="ch-hn-meta">Not traveling: {notGoing.join(', ')}</p> : null}
          </>
        )}
      </HubCard>
    </HubStep>
  );
}

function LaterTrips({ trips, past, current, onPick, p }: { trips: ChHubTrip[]; past: boolean; current: string; onPick: (t: ChHubTrip) => void; p: HubNextProps }) {
  return (
    <HubCard title={past ? 'Past trips' : 'Later trips'} id={past ? 'ch-hn-past' : 'ch-hn-later'}>
      <ul className="ch-hn-rows">
        <ListPresence>
          {trips.map((t) => (
            <PresenceRow key={t.id} className="ch-hn-later">
              <button data-ctl="CTL-P010-099" type="button" className="ch-hn-row" aria-current={t.id === current || undefined} onClick={() => onPick(t)}>
                <HubSquare icon={rideOf(t)[0]} soft />
                <span className="ch-hn-row__b">
                  <b>{t.name}</b>
                  <span>{[t.destination, t.dates].filter(Boolean).join(' · ')}</span>
                </span>
                {t.toGo != null ? <span className="ch-hn-aside ch-num">{t.toGo === 0 ? 'Today' : t.toGo === 1 ? 'Tomorrow' : plural(t.toGo, 'day')}</span> : null}
                <Icon icon={ChevronRight} size={16} className="ch-hn-cv" />
              </button>
              {p.onDeleteTrip ? (
                <button data-ctl="CTL-P010-100" type="button" className="ch-hn-ibtn" aria-label={`Delete ${t.name}`} onClick={() => p.onDeleteTrip!(t)}>
                  <Icon icon={Trash2} size={16} />
                </button>
              ) : null}
            </PresenceRow>
          ))}
        </ListPresence>
      </ul>
    </HubCard>
  );
}

/** The trip opened last on Travel this visit (SPEC 2.1 4). */
let rememberedTrip: string | null = null;

export function HubTravel({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const reduced = useChReducedMotion();
  // Upcoming trips choose the default and list as later trips; this season's finished ones list under Past trips, newest
  // first. Any of them can be shown, so a link naming a past trip opens that trip, not the first upcoming one. With none
  // coming, the trip just taken leads.
  const none = p.upcoming.length === 0;
  const taken = p.tripRows.filter((t) => !t.upcoming).sort((a, b) => (b.departDate ?? '').localeCompare(a.departDate ?? ''));
  const [chosen, setChosen] = useState<string | null>(() => p.tripToFocus ?? rememberedTrip);
  const trip = p.tripRows.find((t) => t.id === chosen) ?? p.upcoming[0] ?? taken[0] ?? null;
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
  const later = p.upcoming.filter((t) => t.id !== trip.id);
  const before = taken.filter((t) => t.id !== trip.id);
  const main = (
    <>
      {none ? (
        <HubStep order={0}>
          <HubQuiet icon={Plane}>No trips coming up.</HubQuiet>
        </HubStep>
      ) : null}
      <HubStep order={0}>
        <div ref={top}>
          <TripFocal key={trip.id} trips={[trip]} coach={coach} onEdit={p.onEditTrip} onDelete={p.onDeleteTrip} />
        </div>
      </HubStep>
      {/* The itinerary is the travelers' (team-hub-12): a player not on the trip has the line in the focal card instead. */}
      {!coach && trip.mine === false ? null : <Itinerary t={trip} p={p} order={1} />}
    </>
  );
  const side = (
    <>
      {later.length > 0 && (
        <HubStep order={2}>
          <LaterTrips trips={later} past={false} current={trip.id} onPick={pick} p={p} />
        </HubStep>
      )}
      {coach && <Travelers t={trip} p={p} order={3} />}
      {before.length > 0 && (
        <HubStep order={4}>
          <LaterTrips trips={before} past current={trip.id} onPick={pick} p={p} />
        </HubStep>
      )}
    </>
  );
  return (
    <div className="ch-hn-stack">
      {notice}
      {p.phone ? (
        <div className="ch-hn-stack">
          {main}
          {side}
        </div>
      ) : (
        <div className="ch-hn-cols">
          <div className="ch-hn-stack">{main}</div>
          <div className="ch-hn-stack">{side}</div>
        </div>
      )}
    </div>
  );
}
