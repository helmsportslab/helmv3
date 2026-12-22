// It reads somebody's own calendar, so what it leaves alone matters as much as what it takes in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import type { Database } from '@/lib/types/database';
import { guestsOf, readBookings, type GoogleEvent } from '../calendar-bookings';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));

const NOW = Date.parse('2026-12-22T15:00:00Z');
const START = '2026-12-23T15:00:00.000Z';
const END = '2026-12-23T16:00:00.000Z';
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let asked: URL[];
let answers: Array<{ status?: number; items?: GoogleEvent[]; nextPageToken?: string }>;

const coach = (id: string, email: string, more: Row = {}) => ({ id, email, status: 'contacted', is_archived: false, next_follow_up_at: null, ...more });
const event = (more: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id: 'g1', status: 'confirmed', summary: 'Helm Demo', created: '2026-12-22T14:50:00Z', hangoutLink: 'https://meet.google.com/abc', organizer: { email: 'us@helmsportslabs.com', self: true },
  description: '<b>Booked by</b><br>Pat Sample<br>pat@x.edu', start: { dateTime: '2026-12-23T10:00:00-05:00' }, end: { dateTime: '2026-12-23T11:00:00-05:00' },
  attendees: [{ email: 'us@helmsportslabs.com', organizer: true, self: true }, { email: 'Pat@X.edu' }], ...more,
});
const saved = (more: Row = {}) => ({ id: 'e1', google_event_id: 'g1', status: 'scheduled', start_time: START, end_time: END, coach_id: 'c1', google_sync_status: 'synced', google_calendar_id: 'primary:u1', title: 'Mine', ...more });
const read = () => readBookings(createFakeSupabase({ tables }) as unknown as SupabaseClient<Database>, 'u1', NOW);
const token = () => tables.crm_google_calendar_tokens![0]!;

beforeEach(() => {
  asked = [];
  answers = [];
  tables = {
    crm_google_calendar_tokens: [{ user_id: 'u1', is_active: true, access_token: 't', refresh_token: 'r', expires_at: '2099-01-01T00:00:00Z', bookings_read_at: null }],
    crm_coaches: [coach('c1', 'pat@x.edu'), coach('c2', 'lee@y.edu')],
    crm_events: [],
    crm_sequence_enrollments: [{ id: 's1', coach_id: 'c1', status: 'active' }, { id: 's2', coach_id: 'c2', status: 'active' }],
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    asked.push(new URL(url));
    const { status = 200, ...body } = answers.shift() ?? { items: [] };
    return new Response(JSON.stringify(body), { status });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('a coach books a time', () => {
  it('puts it in the CRM, moves the coach on and stops their sequence', async () => {
    answers = [{ items: [event()] }];
    expect(await read()).toEqual({ added: 1, moved: 0, cancelled: 0, strangers: 0 });
    expect(tables.crm_events![0]).toMatchObject({
      title: 'Helm Demo', event_type: 'demo', start_time: START, end_time: END, coach_id: 'c1', status: 'scheduled', source: 'google',
      booked_at: '2026-12-22T14:50:00Z', meeting_url: 'https://meet.google.com/abc', google_event_id: 'g1', google_calendar_id: 'primary:u1',
    });
    expect(tables.crm_events![0]!.description).toContain('Pat Sample');
    expect(tables.crm_coaches![0]).toMatchObject({ status: 'engaged', next_follow_up_at: START });
    expect(tables.crm_sequence_enrollments).toMatchObject([{ status: 'stopped', stop_reason: 'replied' }, { status: 'active' }]);
    expect(token().bookings_read_at).toBe('2026-12-22T15:00:00.000Z');
  });

  it('keeps a stage they are already past', async () => {
    tables.crm_coaches = [coach('c1', 'pat@x.edu', { status: 'won' })];
    answers = [{ items: [event()] }];
    await read();
    expect(tables.crm_coaches![0]).toMatchObject({ status: 'won', next_follow_up_at: START });
  });

  it('takes in a booking from someone it doesn’t know, with no coach', async () => {
    answers = [{ items: [event({ description: 'Booked by\nNew Person\nnew@z.edu', attendees: [{ email: 'new@z.edu' }] })] }];
    expect(await read()).toMatchObject({ added: 1, strangers: 1 });
    expect(tables.crm_events![0]!.coach_id).toBeNull();
  });

  it('finds the one still in the lists when an archived coach has the same address', async () => {
    tables.crm_coaches = [coach('new', 'pat@x.edu'), coach('old', 'pat@x.edu', { is_archived: true })];
    answers = [{ items: [event()] }];
    await read();
    expect(tables.crm_events![0]!.coach_id).toBe('new');
  });
});

describe('what it leaves alone', () => {
  it('passes over everything that is not with a coach', async () => {
    answers = [{ items: [
      event({ id: 'a', summary: 'Dentist', description: 'Bring the card', attendees: undefined }),
      event({ id: 'b', summary: 'Lunch', description: undefined, attendees: [{ email: 'friend@example.com' }] }),
      event({ id: 'c', summary: 'Team', description: undefined, attendees: [{ email: 'admin@helmsportslabs.com' }] }),
      event({ id: 'd', status: 'cancelled' }),
      event({ id: 'e', attendees: [{ email: 'pat@x.edu', responseStatus: 'declined' }] }),
    ] }];
    expect(await read()).toEqual({ added: 0, moved: 0, cancelled: 0, strangers: 0 });
    expect(tables.crm_events).toEqual([]);
  });

  // Anyone can send an invitation, and Google puts it on the calendar unasked.
  it('waits for a yes to an invitation from someone else', async () => {
    const theirs = (responseStatus: string) => event({ summary: 'Catch up', organizer: { email: 'pat@x.edu' }, attendees: [{ email: 'pat@x.edu', organizer: true, responseStatus: 'accepted' }, { email: 'us@helmsportslabs.com', self: true, responseStatus }] });
    answers = [{ items: [theirs('needsAction')] }, { items: [theirs('declined')] }];
    expect(await read()).toMatchObject({ added: 0 });
    expect(await read()).toMatchObject({ added: 0 });
    answers = [{ items: [theirs('accepted')] }];
    expect(await read()).toMatchObject({ added: 1, strangers: 0 });
    expect(tables.crm_events![0]).toMatchObject({ coach_id: 'c1', event_type: 'meeting', description: null });
  });

  it('is not fooled by the words of a booking in somebody else’s text', async () => {
    const stranger = { attendees: [{ email: 'new@z.edu' }, { email: 'us@helmsportslabs.com', self: true, responseStatus: 'accepted' }] };
    answers = [{ items: [
      event({ id: 'a', ...stranger, organizer: { email: 'new@z.edu' }, description: 'Booked by\nNew\nnew@z.edu' }),
      event({ id: 'b', ...stranger, description: 'The room was booked by Sam' }),
    ] }];
    expect(await read()).toMatchObject({ added: 0 });
  });

  it('leaves a meeting on another admin’s calendar to that calendar', async () => {
    tables.crm_events = [saved({ google_calendar_id: 'primary:u2' })];
    answers = [{ items: [event({ status: 'cancelled' })] }];
    expect(await read()).toMatchObject({ cancelled: 0 });
    expect(tables.crm_events![0]!.status).toBe('scheduled');
  });

  it('keeps no link that is not Google’s own', async () => {
    answers = [{ items: [event({ hangoutLink: 'https://meet.google.com.evil.example/abc' })] }];
    await read();
    expect(tables.crm_events![0]!.meeting_url).toBeNull();
  });

  it('keeps its own notes on a meeting with a coach out of the CRM', async () => {
    answers = [{ items: [event({ summary: 'Catch up', description: 'Private: ask about budget' })] }];
    await read();
    expect(tables.crm_events![0]).toMatchObject({ title: 'Catch up', event_type: 'meeting', description: null, coach_id: 'c1' });
  });

  it('never touches the title, the coach or what came of it', async () => {
    tables.crm_events = [saved({ status: 'completed' })];
    answers = [{ items: [event({ summary: 'Renamed', status: 'cancelled' })] }];
    expect(await read()).toEqual({ added: 0, moved: 0, cancelled: 0, strangers: 0 });
    expect(tables.crm_events).toEqual([saved({ status: 'completed' })]);
  });

  it('keeps a time changed in the CRM that Google doesn’t have yet', async () => {
    tables.crm_events = [saved({ google_sync_status: 'error', start_time: '2026-12-24T15:00:00.000Z' })];
    answers = [{ items: [event()] }];
    await read();
    expect(tables.crm_events![0]!.start_time).toBe('2026-12-24T15:00:00.000Z');
  });
});

describe('a meeting that changes on Google', () => {
  const later = { start: { dateTime: '2026-12-28T15:00:00Z' }, end: { dateTime: '2026-12-28T16:00:00Z' } };

  it('moves with it, and so does the next step it was', async () => {
    tables.crm_events = [saved()];
    tables.crm_coaches = [coach('c1', 'pat@x.edu', { next_follow_up_at: START })];
    answers = [{ items: [event(later)] }];
    expect(await read()).toMatchObject({ moved: 1 });
    expect(tables.crm_events![0]).toMatchObject({ title: 'Mine', start_time: '2026-12-28T15:00:00.000Z' });
    expect(tables.crm_coaches![0]!.next_follow_up_at).toBe('2026-12-28T15:00:00.000Z');
  });

  it('leaves a next step they were given since', async () => {
    tables.crm_events = [saved()];
    tables.crm_coaches = [coach('c1', 'pat@x.edu', { next_follow_up_at: '2026-12-26T15:00:00.000Z' })];
    answers = [{ items: [event(later)] }];
    await read();
    expect(tables.crm_coaches![0]!.next_follow_up_at).toBe('2026-12-26T15:00:00.000Z');
  });

  it('is off when it was cancelled, and finding another time is next', async () => {
    tables.crm_events = [saved()];
    tables.crm_coaches = [coach('c1', 'pat@x.edu', { next_follow_up_at: START })];
    answers = [{ items: [{ id: 'g1', status: 'cancelled' }] }];
    expect(await read()).toMatchObject({ cancelled: 1 });
    expect(tables.crm_events![0]!.status).toBe('cancelled');
    expect(tables.crm_coaches![0]!.next_follow_up_at).not.toBe(START);
  });
});

describe('how it reads', () => {
  it('leaves a coach with two meetings the first of them as the next step', async () => {
    answers = [{ items: [event(), event({ id: 'g2', start: { dateTime: '2026-12-30T15:00:00Z' }, end: { dateTime: '2026-12-30T16:00:00Z' } })] }];
    expect(await read()).toMatchObject({ added: 2 });
    expect(tables.crm_coaches![0]!.next_follow_up_at).toBe(START);
  });

  it('cuts a long title between characters', async () => {
    answers = [{ items: [event({ summary: `${'a'.repeat(199)}⛳️😀😀` })] }];
    await read();
    expect((tables.crm_events![0]!.title as string).isWellFormed()).toBe(true);
  });

  it('does nothing when no calendar is connected', async () => {
    token().is_active = false;
    expect(await read()).toBeNull();
    expect(asked).toEqual([]);
  });

  it('asks for what changed since last time, deleted ones too, on every page', async () => {
    token().bookings_read_at = '2026-12-22T14:45:00.000Z';
    answers = [{ items: [], nextPageToken: 'p2' }, { items: [event()] }];
    expect(await read()).toMatchObject({ added: 1 });
    expect(asked[0]!.searchParams.get('updatedMin')).toBe('2026-12-22T14:35:00.000Z');
    expect(asked[0]!.searchParams.get('showDeleted')).toBe('true');
    expect(asked[1]!.searchParams.get('pageToken')).toBe('p2');
  });

  it('starts over when Google no longer knows that far back', async () => {
    token().bookings_read_at = '2026-01-01T00:00:00.000Z';
    answers = [{ status: 410 }, { items: [event()] }];
    expect(await read()).toMatchObject({ added: 1 });
    expect(asked[1]!.searchParams.has('updatedMin')).toBe(false);
    // One cancelled while we weren't looking has to be cancelled here too.
    expect(asked[1]!.searchParams.get('showDeleted')).toBe('true');
  });

  it('says so when Google refuses, and reads the same stretch again next time', async () => {
    token().bookings_read_at = '2026-12-22T14:45:00.000Z';
    answers = [{ status: 403 }];
    await expect(read()).rejects.toThrow('403');
    expect(token().bookings_read_at).toBe('2026-12-22T14:45:00.000Z');
  });
});

it('finds the guest in Google’s own words when the invitation doesn’t name them', () => {
  expect(guestsOf(event({ attendees: undefined }))).toEqual(['pat@x.edu']);
  expect(guestsOf(event({ attendees: undefined, description: 'Call pat@x.edu about the invoice' }))).toEqual([]);
});
