/** What a trip notice says. The words name the trip, its days, times and places, and never a player. */
export interface TripNotice {
  action: 'planned' | 'changed' | 'removed';
  title: string;
  body: string;
}

/** The part of a saved trip its travelers act on. Dates are YYYY-MM-DD and times HH:MM or HH:MM:SS, as saved. */
export interface TripFacts {
  event_name: string | null;
  destination: string | null;
  transportation_type: string | null;
  departure_date: string | null;
  departure_time: string | null;
  departure_location: string | null;
  return_date: string | null;
  return_time: string | null;
  hotel_name: string | null;
  hotel_address: string | null;
}

export const TRIP_FACT_COLUMNS =
  'event_name, destination, transportation_type, departure_date, departure_time, departure_location, return_date, return_time, hotel_name, hotel_address';

const day = (ymd: string | null): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  return m ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : null;
};

const clock = (hms: string | null): string | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hms ?? '');
  return m ? `${+m[1]! % 12 || 12}:${m[2]} ${+m[1]! < 12 ? 'AM' : 'PM'}` : null;
};

const words = (s: string | null): string | null => s?.trim() || null;
const BY: Record<string, string> = { bus: 'bus', van: 'van', flight: 'plane', carpool: 'carpool' };

/** Each thing that changed, old and new both named. Notes, gear and rooms are not here: they change nothing a player must act on at once. */
export function tripChanges(was: TripFacts, now: TripFacts): string[] {
  const line = (label: string, noun: string, a: string | null, b: string | null) =>
    a === b ? [] : b === null ? [`The ${noun} is no longer set. It was ${a}.`] : [`${label} ${b}${a ? `, was ${a}` : ''}.`];
  return [
    ...line('Leaves', 'day it leaves', day(was.departure_date), day(now.departure_date)),
    ...line('Leaves at', 'time it leaves', clock(was.departure_time), clock(now.departure_time)),
    ...line('Leaves from', 'place it leaves from', words(was.departure_location), words(now.departure_location)),
    ...line('Going to', 'destination', words(was.destination), words(now.destination)),
    ...line('Going by', 'way there', BY[was.transportation_type ?? ''] ?? null, BY[now.transportation_type ?? ''] ?? null),
    ...line('Back', 'day back', day(was.return_date), day(now.return_date)),
    ...line('Back at', 'time back', clock(was.return_time), clock(now.return_time)),
    ...line('Hotel:', 'hotel', words(was.hotel_name), words(now.hotel_name)),
    ...line('Hotel address:', 'hotel address', words(was.hotel_address), words(now.hotel_address)),
  ];
}

const nameOf = (t: TripFacts) => words(t.event_name) ?? 'Trip';

export function tripPlannedNotice(t: TripFacts): TripNotice {
  const at = clock(t.departure_time);
  const from = words(t.departure_location);
  const where = words(t.destination);
  return {
    action: 'planned',
    title: `Trip planned: ${nameOf(t)}`,
    body: `Leaves ${day(t.departure_date) ?? 'on a day to be set'}${at ? ` at ${at}` : ''}${from ? ` from ${from}` : ''}${where ? ` for ${where}` : ''}.`,
  };
}

/** Null when nothing the travelers act on changed, so an edit to the notes tells nobody. */
export function tripChangedNotice(was: TripFacts, now: TripFacts): TripNotice | null {
  const changes = tripChanges(was, now);
  return changes.length ? { action: 'changed', title: `Trip changed: ${nameOf(now)}`, body: changes.join(' ') } : null;
}

export function tripRemovedNotice(t: TripFacts): TripNotice {
  const leaves = day(t.departure_date);
  return { action: 'removed', title: `Trip removed: ${nameOf(t)}`, body: `Your coach took it off Team Hub.${leaves ? ` It was set to leave ${leaves}.` : ''}` };
}

/** Over once its last day has passed. A trip with no date is not over. */
export function tripIsOver(t: Pick<TripFacts, 'departure_date' | 'return_date'>, today: string): boolean {
  const last = [t.departure_date, t.return_date].filter((d): d is string => !!d).sort().at(-1);
  return !!last && last.slice(0, 10) < today;
}
