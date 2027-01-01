/**
 * What the pulse hands CoachHelm Ask's home (Nick, 1 Jan 2027: more widgets, real data only): the next team
 * event, one under way included, with its replies. An event or a reply that did not read stays absent, never empty.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProgramPulse } from '@/lib/coachhelm/v3/chat/program-pulse';
import type { CoachChatContext } from '@/lib/coachhelm/v3/chat/context';

type Answer = { data?: unknown; error?: unknown };
function sbWith(tables: Record<string, Answer>) {
  const from = (table: string) => {
    const chain: object = new Proxy({}, {
      get(_, key: string) {
        if (key === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: null, ...tables[table] }).then(ok);
        return () => chain;
      },
    });
    return chain;
  };
  return { from } as never;
}

const player = (id: string, name: string) => ({ id, name, first_name: name.split(' ')[0]!, last_name: name.split(' ')[1]!, graduation_year: 2027 });
const ctx: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 't1', team_name: 'Finley', timezone: 'America/New_York', roster: [player('p1', 'Jonah Okafor'), player('p2', 'Eli Brandt')] };

const event = (id: string, over: Record<string, unknown> = {}) => ({ id, title: id, start_time: '2026-10-07T22:30:00Z', all_day: false, location: null, event_type: 'meeting', requires_rsvp: false, status: 'confirmed', ...over });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-05T15:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('the next event', () => {
  it('skips a cancelled one and counts its own replies only', async () => {
    const p = await getProgramPulse(
      sbWith({
        golf_events: { data: [event('off', { status: 'cancelled' }), event('dinner', { requires_rsvp: true, location: 'Clubhouse' }), event('film', { requires_rsvp: true })] },
        golf_event_attendance: { data: [{ event_id: 'dinner', player_id: 'p1', status: 'accepted' }, { event_id: 'dinner', player_id: 'p2', status: 'pending' }, { event_id: 'film', player_id: 'p1', status: 'accepted' }] },
      }),
      ctx,
    );
    expect(p.next_event).toMatchObject({ id: 'dinner', location: 'Clubhouse', replies: { asked: 2, going: 1, maybe: 0, out: 0 } });
  });
  it('says nothing of replies when they did not read, and nothing of events when those did not', async () => {
    const noReplies = await getProgramPulse(sbWith({ golf_events: { data: [event('dinner', { requires_rsvp: true })] }, golf_event_attendance: { data: null, error: { message: 'down' } } }), ctx);
    expect(noReplies.next_event).not.toHaveProperty('replies');
    expect(await getProgramPulse(sbWith({ golf_events: { data: null, error: { message: 'down' } } }), ctx)).not.toHaveProperty('next_event');
  });
  it('counts a maybe as a maybe, and the older words Calendar still reads', async () => {
    const statuses = ['tentative', 'attending', 'excused', null];
    const p = await getProgramPulse(sbWith({ golf_events: { data: [event('dinner', { requires_rsvp: true })] }, golf_event_attendance: { data: statuses.map((status, i) => ({ event_id: 'dinner', player_id: `p${i}`, status })) } }), ctx);
    expect(p.next_event!.replies).toEqual({ asked: 4, going: 1, maybe: 1, out: 1 });
  });
  it('keeps an all-day event through its own last day in the team’s zone, and drops it the day after', async () => {
    const allDay = (start: string, end = start) => sbWith({ golf_events: { data: [event('trip', { all_day: true, start_time: `${start}T00:00:00+00:00`, end_time: `${end}T00:00:00+00:00` })] } });
    // 9 PM on the 5th in New York is already the 6th in UTC.
    vi.setSystemTime(new Date('2026-10-06T01:00:00Z'));
    expect((await getProgramPulse(allDay('2026-10-06'), ctx)).next_event).toMatchObject({ id: 'trip' });
    expect((await getProgramPulse(allDay('2026-10-05'), ctx)).next_event).toMatchObject({ id: 'trip' });
    expect((await getProgramPulse(allDay('2026-10-03', '2026-10-05'), ctx)).next_event).toMatchObject({ id: 'trip' });
  });
  it('is null, not absent, with nothing on the calendar', async () => {
    expect((await getProgramPulse(sbWith({}), ctx)).next_event).toBeNull();
  });
});
