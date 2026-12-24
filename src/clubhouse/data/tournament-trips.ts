import type { ChTourTrip } from '../screens/tournaments/types';
import { tripBack, tripDates, tripTitle, type ChHomeTripRow } from './home-trips';

/**
 * A tournament and its trip (TRN-C19). The link is saved on the trip (golf_travel_itineraries.event_id): the calendar
 * entry of one of the tournament's rounds. Pure, so the loader and the tests share it.
 */

type TripRow = ChHomeTripRow;

/** Team Hub's Travel lists trips that left in the last this many days or are still ahead (data/hub.ts); an older one has no page to open. */
export const TRIP_DAYS_KEPT = 60;

const real = (t: TripRow) => t.is_test !== true;
const byLeaving = (a: TripRow, b: TripRow) => (a.departure_date ?? '9999').localeCompare(b.departure_date ?? '9999') || a.id.localeCompare(b.id);
const datesOf = (t: TripRow) => (t.departure_date ? tripDates(t.departure_date, tripBack(t) ?? t.departure_date) : null);

/** The trip saved against any of the event's rounds, or null. With more than one, the one that leaves first. */
export function tripFor(trips: readonly TripRow[], roundEventIds: readonly string[]): ChTourTrip | null {
  const t = trips.filter((x) => real(x) && !!x.event_id && roundEventIds.includes(x.event_id)).sort(byLeaving)[0];
  if (!t) return null;
  const title = tripTitle(t);
  return { id: t.id, title, dates: datesOf(t), place: t.destination && t.destination !== title ? t.destination : null };
}

/**
 * The trips a coach can choose for an event: its own, and those on no calendar event that are not over by `from` (the
 * event's first day, or today for a new one). A trip already on another event is not offered, so choosing never takes it.
 */
export function tripChoices(trips: readonly TripRow[], roundEventIds: readonly string[], from: string): Array<{ id: string; label: string }> {
  const own = tripFor(trips, roundEventIds)?.id;
  return trips
    .filter((t) => real(t) && (t.id === own || (!t.event_id && (tripBack(t) ?? '') >= from)))
    .sort(byLeaving)
    .map((t) => ({ id: t.id, label: [tripTitle(t), datesOf(t)].filter(Boolean).join(' · ') }));
}
