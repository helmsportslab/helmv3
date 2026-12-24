import { addDays, hhmmToHour, spanDaysInWindow, type ChCalEvent } from '../screens/calendar/model';
import { tripBack, tripTitle, type ChHomeTripRow } from './home-trips';

/**
 * The team's trips on the Calendar (prod audit 2026-11-15, N13P-24). Team Hub's Plan trip makes the calendar event optional, so a
 * trip can stand alone; Calendar read golf_events only, so the team trip was missing from Week, Month and List while the Week legend
 * listed Travel, and the rail said nothing was on the team calendar on a travel day. Home reads trips the same way (home-trips.ts,
 * F-0001). Pure (no server-only), so the loader and the tests share it.
 */

/** The window read: a trip that ends on or after the window's first day and leaves on or before its last. */
export function tripsInWindowFilter(from: string): string {
  return `return_date.gte.${from},and(return_date.is.null,departure_date.gte.${from})`;
}

/** What the calendar knows of the event a trip is linked to: the days it is drawn on (null when it holds the trip off every day), and whether the viewer was left off its list. */
export type ChTripEvent = { days: { from: string; to: string } | null; leftOff?: boolean };

/**
 * One all-day Travel row per day of each trip in the window, as an all-day event spans (`span` on each day's entry). On the days its
 * event covers, a trip is that event (the event's detail names the trip's times, `LinkedTrip`); on the travel days outside it, the
 * trip is drawn, each run of days as an entry of its own (CAL-C14). A cancelled event keeps its trip off every day, and a test trip
 * never shows. `seesTimes` says whether the viewer is on the event's trip: when they leave and come back is the travelers' (Team
 * Hub's `awayTrip`). Read-only on the calendar: it is planned, moved and cancelled in Team Hub's Travel.
 */
export function calendarTripRows(
  trips: readonly ChHomeTripRow[],
  linked: ReadonlyMap<string, ChTripEvent>,
  range: { from: string; to: string },
  seesTimes: (eventId: string) => boolean = () => true,
  fits: ReadonlyMap<string, { id: string; title: string }> = new Map(),
): ChCalEvent[] {
  const out: ChCalEvent[] = [];
  for (const t of trips) {
    const back = tripBack(t);
    if (!back || !t.departure_date || t.is_test === true) continue;
    if (back < range.from || t.departure_date > range.to) continue;
    const event = t.event_id ? linked.get(t.event_id) : undefined;
    if (event && !event.days) continue;
    const whole = { from: t.departure_date, to: back };
    const times = !t.event_id || seesTimes(t.event_id);
    for (const run of outside(whole, event?.days ?? null)) {
      const part = run.from !== whole.from || run.to !== whole.to;
      const base: Omit<ChCalEvent, 'date'> = {
        id: part ? `trip-${t.id}-${run.from}` : `trip-${t.id}`,
        type: 'travel',
        title: tripTitle(t),
        start: null,
        end: null,
        allDay: true,
        // As Home: the destination is the place when the trip has its own name; otherwise it is already the title.
        location: t.event_name ? t.destination : null,
        notes: null,
        recurring: null,
        people: [],
        rsvp: {},
        rsvpRequired: false,
        ...(event?.leftOff ? { notInvited: true as const } : {}),
        owner: null,
        busyOnly: false,
        instructor: null,
        pattern: null,
        canEdit: false,
        cancelled: false,
        seriesId: null,
        startIso: `${run.from}T00:00:00Z`,
        span: run.from === run.to ? null : run,
        trip: {
          id: t.id,
          leaves: times ? hhmmToHour(t.departure_time) : null,
          returns: times && t.return_date ? hhmmToHour(t.return_time) : null,
          ...(part ? { dates: whole } : {}),
          ...(fits.has(t.id) ? { fits: fits.get(t.id)! } : {}),
        },
      };
      for (const d of spanDaysInWindow(run.from, run.to, range)) out.push({ ...base, date: d });
    }
  }
  return out;
}

/**
 * The tournament each trip with no event looks like it is for, by trip id (CAL-C15): the only one on the trip's days, and no
 * other trip's already. Two on the same days, or none, is no guess. It is only offered; nothing links until the coach says so.
 */
export function tripFits(
  trips: readonly ChHomeTripRow[],
  events: ReadonlyArray<Pick<ChCalEvent, 'id' | 'type' | 'title' | 'date' | 'span' | 'cancelled'>>,
): Map<string, { id: string; title: string }> {
  const taken = new Set(trips.map((t) => t.event_id));
  const out = new Map<string, { id: string; title: string }>();
  for (const t of trips) {
    const back = tripBack(t);
    if (t.event_id || !back || !t.departure_date) continue;
    const fits = new Map<string, string>();
    for (const e of events) {
      if (e.type !== 'tournament' || e.cancelled || taken.has(e.id)) continue;
      if ((e.span?.from ?? e.date) <= back && (e.span?.to ?? e.date) >= t.departure_date) fits.set(e.id, e.title);
    }
    const [only] = fits;
    if (only && fits.size === 1) out.set(t.id, { id: only[0], title: only[1] });
  }
  return out;
}

/** The runs of a trip's days that its event doesn't cover: before it, after it, or the whole trip when it covers none. */
function outside(trip: { from: string; to: string }, event: { from: string; to: string } | null): Array<{ from: string; to: string }> {
  if (!event || event.to < trip.from || event.from > trip.to) return [trip];
  return [
    ...(event.from > trip.from ? [{ from: trip.from, to: addDays(event.from, -1) }] : []),
    ...(event.to < trip.to ? [{ from: addDays(event.to, 1), to: trip.to }] : []),
  ];
}
