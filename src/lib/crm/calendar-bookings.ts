import 'server-only';
/**
 * Reads the meetings coaches book. Google's booking page tells nobody but the calendar, so this looks there: a new event
 * with a coach as a guest becomes a CRM event, and one that is moved or cancelled on Google follows.
 *
 * It is somebody's own calendar, so an event is only taken in when it came from their booking page, or when a coach we know
 * is in it and they made it or accepted it. An invitation nobody answered proves nothing: anyone can send one. Everything
 * else is passed over and never stored or logged.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import type { Database } from '@/lib/types/database';
import { isOwnContact } from './activity-model';
import { describeError } from '@/lib/utils/describe-error';
import { calendarOf, getValidAccessToken } from './google-calendar-token';
import { htmlToText } from './html-to-text';

const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const DAY = 86_400_000;
/** The days that are read: a meeting from last month can still be marked as held, and nobody books further ahead. */
const BEHIND = 30 * DAY;
const AHEAD = 120 * DAY;
/** Read again from a little earlier, so a change made during the last run isn't missed. */
const OVERLAP = 10 * 60_000;
const MOST_PAGES = 10;
const PATIENCE = 15_000;

type When = { dateTime?: string; date?: string };
export interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  hangoutLink?: string;
  created?: string;
  start?: When;
  end?: When;
  organizer?: { email?: string; self?: boolean };
  attendees?: Array<{ email?: string; self?: boolean; organizer?: boolean; resource?: boolean; responseStatus?: string }>;
}

/** Google's booking page starts the description with this, then the name and the address of whoever booked. */
const BOOKED_BY = /^\s*booked by\b/i;
const ADDRESS = /[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}/gi;

/** Booked on their own page: the calendar's owner is the organizer. "Booked by" further down is somebody else's words. */
export const isBooking = (event: GoogleEvent): boolean => event.organizer?.self === true && BOOKED_BY.test(htmlToText(event.description ?? ''));

/** The calendar's owner made it, or said yes to it. */
const isOurs = (event: GoogleEvent) => event.organizer?.self === true || (event.attendees ?? []).some((a) => a.self && a.responseStatus === 'accepted');

const others = (event: GoogleEvent) => (event.attendees ?? []).filter((a) => !a.self && !a.resource);

/** Who else is in it, without us. A booking also names its guest in the description. */
export function guestsOf(event: GoogleEvent): string[] {
  const invited = others(event).map((a) => a.email ?? '');
  const booked = isBooking(event) ? htmlToText(event.description ?? '').match(ADDRESS) ?? [] : [];
  return [...new Set([...invited, ...booked].map((e) => e.trim().toLowerCase()))].filter((email) => email && !isOwnContact({ email }));
}

/** An all-day event has only a date. Noon keeps it on that day everywhere in the US. */
const at = (when: When | undefined): string | null => {
  const text = when?.dateTime ?? (when?.date ? `${when.date}T12:00:00Z` : null);
  return text && !Number.isNaN(Date.parse(text)) ? new Date(text).toISOString() : null;
};

/** The guest said no, or we did: Google keeps the event, but there is no meeting. */
const declined = (event: GoogleEvent) => {
  const guests = others(event);
  const no = (a: { responseStatus?: string }) => a.responseStatus === 'declined';
  return (guests.length > 0 && guests.every(no)) || (event.attendees ?? []).some((a) => a.self && no(a));
};
const isOff = (event: GoogleEvent) => event.status === 'cancelled' || declined(event);

class Expired extends Error {}

async function readChanges(token: string, since: string | null, now: number): Promise<GoogleEvent[]> {
  const events: GoogleEvent[] = [];
  let page: string | undefined;
  for (let turn = 0; turn < MOST_PAGES; turn++) {
    const params = new URLSearchParams({
      // Deleted ones too: a cancelled booking has to be cancelled here.
      singleEvents: 'true', maxResults: '250', showDeleted: 'true',
      timeMin: new Date(now - BEHIND).toISOString(), timeMax: new Date(now + AHEAD).toISOString(),
    });
    if (since) params.set('updatedMin', new Date(Date.parse(since) - OVERLAP).toISOString());
    if (page) params.set('pageToken', page);
    const response = await fetch(`${EVENTS}?${params}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(PATIENCE) });
    // Google only remembers changes for so long.
    if (response.status === 410 && since) throw new Expired();
    if (!response.ok) throw new Error(`Google Calendar answered ${response.status}`);
    const body = (await response.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
    events.push(...(body.items ?? []));
    page = body.nextPageToken;
    if (!page) return events;
  }
  throw new Error('The calendar has more events than one run can read');
}

interface Known { id: string; google_event_id: string; status: string | null; start_time: string; end_time: string; coach_id: string | null; google_sync_status: string | null; google_calendar_id: string | null }
interface CoachRow { id: string; email: string | null; is_archived: boolean | null }

export interface BookingsRead {
  /** Meetings that are new in the CRM. */
  added: number;
  moved: number;
  cancelled: number;
  /** Booked by somebody the CRM doesn't have. In `added` too. */
  strangers: number;
}

type Admin = SupabaseClient<Database>;
const must = (error: { message: string } | null, what: string) => { if (error) throw new Error(`${what}: ${error.message}`); };
const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** Reads one admin's calendar and brings the CRM up to date. Null when they have no calendar connected. Throws when it can't be read. */
export async function readBookings(admin: Admin, userId: string, now = Date.now()): Promise<BookingsRead | null> {
  const access = await getValidAccessToken(admin, userId);
  if (access.state === 'not_connected') return null;
  if (access.state === 'unavailable') throw new Error('Google Calendar stopped accepting this connection. Reconnect it in Settings.');

  const place = (await fromUntyped(admin, 'crm_google_calendar_tokens').select('bookings_read_at').eq('user_id', userId).maybeSingle()) as { data: { bookings_read_at: string | null } | null; error: { message: string } | null };
  must(place.error, 'How far the calendar was read couldn’t be found');
  const since = place.data?.bookings_read_at ?? null;
  const events = await readChanges(access.token, since, now).catch((error: unknown) => {
    if (error instanceof Expired) return readChanges(access.token, null, now);
    throw error;
  });

  const known = new Map<string, Known>();
  for (const ids of chunkIds(events.map((e) => e.id), 50)) {
    const { data, error } = await admin.from('crm_events').select('id, google_event_id, status, start_time, end_time, coach_id, google_sync_status, google_calendar_id').in('google_event_id', ids);
    must(error, 'The CRM’s events couldn’t be read');
    for (const row of (data ?? []) as Known[]) known.set(row.google_event_id, row);
  }

  const result: BookingsRead = { added: 0, moved: 0, cancelled: 0, strangers: 0 };
  let coaches: Map<string, string> | null = null;
  const take = async (event: GoogleEvent): Promise<void> => {
    const row = known.get(event.id);
    if (row) {
      // Every guest has a copy with the same id. Only the calendar it was read from says what becomes of the meeting.
      if (row.google_calendar_id && row.google_calendar_id !== calendarOf(userId)) return;
      const change = await follow(admin, event, row);
      if (change) result[change]++;
      return;
    }
    const start = at(event.start);
    const end = at(event.end);
    const guests = guestsOf(event);
    if (isOff(event) || !isOurs(event) || !start || !end || (guests.length === 0 && !isBooking(event))) return;
    coaches ??= await coachesByEmail(admin);
    const coachId = guests.map((g) => coaches!.get(g)).find(Boolean) ?? null;
    if (!coachId && !isBooking(event)) return;
    if (await add(admin, { event, start, end, coachId, userId, now })) {
      result.added++;
      if (!coachId) result.strangers++;
    }
  };
  // The latest first, so a coach with several meetings is left with the first of them as their next step.
  const failures: unknown[] = [];
  for (const event of [...events].sort((a, b) => (at(b.start) ?? '').localeCompare(at(a.start) ?? ''))) {
    await take(event).catch((error: unknown) => failures.push(error));
  }
  // One that can't be saved doesn't keep the others out. The same stretch is read again next time, and it is reported.
  if (failures.length > 0) throw new Error(`${failures.length} of ${events.length} events couldn’t be taken in: ${describeError(failures[0])}`);

  const { error } = (await fromUntyped(admin, 'crm_google_calendar_tokens').update({ bookings_read_at: new Date(now).toISOString() }).eq('user_id', userId)) as { error: { message: string } | null };
  must(error, 'How far the calendar was read couldn’t be saved');
  return result;
}

async function coachesByEmail(admin: Admin): Promise<Map<string, string>> {
  const { data, error } = await fetchAllRowsResult<CoachRow>((from, to) =>
    admin.from('crm_coaches').select('id, email, is_archived').order('id').range(from, to));
  must(error, 'The coaches couldn’t be read');
  const byEmail = new Map<string, string>();
  // Archived ones first, so of two with one address the one still in the lists stays.
  for (const archived of [true, false]) {
    for (const c of data ?? []) if (c.email && Boolean(c.is_archived) === archived) byEmail.set(c.email.trim().toLowerCase(), c.id);
  }
  return byEmail;
}

/** A meeting already in the CRM: only its time and whether it is still on come from Google. What came of it is ours to say. */
async function follow(admin: Admin, event: GoogleEvent, row: Known): Promise<'moved' | 'cancelled' | null> {
  if (row.status !== 'scheduled' && row.status !== 'rescheduled') return null;
  const step = { coachId: row.coach_id, was: row.start_time };
  // The coach first, here and below: when the second write fails the event still looks unread, and both are done again.
  if (isOff(event)) {
    // It was their next step. Now the next step is to find another time.
    await nextStep(admin, step, new Date().toISOString());
    const { error } = await admin.from('crm_events').update({ status: 'cancelled' }).eq('id', row.id);
    must(error, 'A cancelled meeting couldn’t be saved');
    return 'cancelled';
  }
  // Changed here and not on Google yet: Google's time is the old one.
  if (row.google_sync_status === 'pending' || row.google_sync_status === 'error') return null;
  const start = at(event.start);
  const end = at(event.end);
  if (!start || !end || (same(start, row.start_time) && same(end, row.end_time))) return null;
  await nextStep(admin, step, start);
  const { error } = await admin.from('crm_events').update({ start_time: start, end_time: end }).eq('id', row.id);
  must(error, 'A moved meeting couldn’t be saved');
  return 'moved';
}

/** Moves the coach's next step along with the meeting it was. One they were given since stays. */
async function nextStep(admin: Admin, { coachId, was }: { coachId: string | null; was: string }, to: string): Promise<void> {
  if (!coachId) return;
  const { error } = await admin.from('crm_coaches').update({ next_follow_up_at: to }).eq('id', coachId).eq('next_follow_up_at', new Date(was).toISOString());
  must(error, 'The coach’s next step couldn’t be saved');
}

/** Cut by whole characters: half an emoji is no text, and the database refuses it. */
const cut = (text: string, most: number) => [...text.replace(/\0/g, '').trim()].slice(0, most).join('');

/** False when another run had it already. */
async function add(admin: Admin, { event, start, end, coachId, userId, now }: { event: GoogleEvent; start: string; end: string; coachId: string | null; userId: string; now: number }): Promise<boolean> {
  const booking = isBooking(event);
  // Whoever booked wrote the answers in the description, so they belong in the CRM. Notes on any other event stay on the calendar.
  const words = booking ? cut(htmlToText(event.description ?? ''), 2000) : '';
  const title = cut(event.summary ?? '', 200) || 'Meeting';
  if (coachId && Date.parse(start) > now) await moveCoachOn(admin, coachId, start);
  const { error } = (await fromUntyped(admin, 'crm_events').insert({
    title,
    description: words || null,
    event_type: booking || /\bdemo\b/i.test(title) ? 'demo' : 'meeting',
    start_time: start,
    end_time: end,
    all_day: !event.start?.dateTime,
    location: cut(event.location ?? '', 500) || null,
    meeting_url: event.hangoutLink?.startsWith('https://meet.google.com/') ? event.hangoutLink : null,
    coach_id: coachId,
    status: 'scheduled',
    source: 'google',
    booked_at: event.created ?? new Date(now).toISOString(),
    google_event_id: event.id,
    google_calendar_id: calendarOf(userId),
    google_sync_status: 'synced',
    google_last_synced_at: new Date(now).toISOString(),
  })) as { error: { message: string; code?: string } | null };
  if (error?.code === '23505') return false;
  must(error, 'A booked meeting couldn’t be saved');
  return true;
}

/** They have a time with us: that is their next step, they are talking to us, and no sequence should write to them. */
export async function moveCoachOn(admin: Admin, coachId: string, start: string): Promise<void> {
  const stamp = new Date().toISOString();
  const [step, stage, sequence] = await Promise.all([
    admin.from('crm_coaches').update({ next_follow_up_at: start }).eq('id', coachId),
    admin.from('crm_coaches').update({ status: 'engaged' }).eq('id', coachId).in('status', ['new_lead', 'contacted', 'nurture']),
    admin.from('crm_sequence_enrollments').update({ status: 'stopped', stopped_at: stamp, stop_reason: 'replied', next_send_at: null }).eq('coach_id', coachId).in('status', ['active', 'paused']),
  ]);
  must(step.error ?? stage.error ?? sequence.error, 'The coach who booked couldn’t be moved on');
}
