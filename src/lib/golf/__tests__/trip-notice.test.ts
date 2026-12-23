import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ bell: vi.fn(async () => true), push: vi.fn(async () => ({ success: 1, failed: 0 })), log: vi.fn(async () => {}) }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/notifications/in-app', () => ({ recordInAppNotification: m.bell }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: m.push }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: m.log }));

import { notifyTrip } from '../trip-notice';
import { tripChangedNotice, tripIsOver, tripPlannedNotice, tripRemovedNotice, type TripFacts } from '../trip-notice-words';

const TRIP: TripFacts = {
  event_name: 'Fall Invitational', destination: 'Pinehurst', transportation_type: 'bus', departure_date: '2026-11-03', departure_time: '07:00:00',
  departure_location: null, return_date: '2026-11-05', return_time: null, hotel_name: 'Pine Inn', hotel_address: null,
};

/** A client that answers each table with its own rows, or an error. */
const sb = (tables: Record<string, { data?: unknown[]; error?: unknown }>) =>
  ({
    from: (t: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'eq']) q[k] = () => q;
      q.limit = async () => ({ data: tables[t]?.data ?? null, error: tables[t]?.error ?? null });
      q.maybeSingle = async () => ({ data: tables[t]?.data?.[0] ?? null, error: tables[t]?.error ?? null });
      return q;
    },
  }) as never;
const ROSTER = { data: [1, 2, 3].map((n) => ({ player_id: `p${n}`, player: { user_id: `u${n}` } })) };
const NOTICE = tripPlannedNotice(TRIP);
const told = () => (m.bell.mock.calls as unknown as Array<[{ userIds: string[] }]>)[0]?.[0].userIds;

describe('the words of a trip notice', () => {
  it('names the old and the new leave time', () => {
    expect(tripChangedNotice(TRIP, { ...TRIP, departure_time: '06:15' })).toEqual({ action: 'changed', title: 'Trip changed: Fall Invitational', body: 'Leaves at 6:15 AM, was 7:00 AM.' });
  });
  it('the same time saved with and without seconds is no change', () => {
    expect(tripChangedNotice(TRIP, { ...TRIP, departure_time: '07:00' })).toBeNull();
  });
  it('says every change in one notice, and one that was cleared', () => {
    expect(tripChangedNotice(TRIP, { ...TRIP, departure_date: '2026-11-02', hotel_name: null })?.body).toBe('Leaves Mon, Nov 2, was Tue, Nov 3. The hotel is no longer set. It was Pine Inn.');
  });
  it('planned and removed name the day', () => {
    expect(NOTICE.body).toBe('Leaves Tue, Nov 3 at 7:00 AM for Pinehurst.');
    expect(tripRemovedNotice(TRIP).body).toBe('Your coach took it off Team Hub. It was set to leave Tue, Nov 3.');
  });
  it('a trip is over the day after its last day', () => {
    expect(tripIsOver(TRIP, '2026-11-05')).toBe(false);
    expect(tripIsOver(TRIP, '2026-11-06')).toBe(true);
  });
});

describe('who a trip notice reaches', () => {
  beforeEach(() => vi.clearAllMocks());

  it('everyone invited who has not said no, once each', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER, golf_event_attendance: { data: [{ player_id: 'p1', status: 'accepted' }, { player_id: 'p2', status: 'declined' }, { player_id: 'gone', status: null }] } }), { id: 't', teamId: 'team', eventId: 'e' }, NOTICE);
    expect(told()).toEqual(['u1']);
    expect(m.push).toHaveBeenCalledWith('trip_changed', ['u1'], expect.objectContaining({ url: '/golf/dashboard/team-hub?tab=travel&trip=t' }));
  });
  it('the whole team when the trip has no event', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER }), { id: 't', teamId: 'team', eventId: null }, NOTICE);
    expect(told()).toEqual(['u1', 'u2', 'u3']);
  });
  it('only the players chosen, and only those on the roster', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER }), { id: 't', teamId: 'team', eventId: 'e', playerIds: ['p3', 'elsewhere'] }, NOTICE);
    expect(told()).toEqual(['u3']);
  });
  it('nobody when the travelers did not load, and it is recorded', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER, golf_event_attendance: { error: { message: 'down' } } }), { id: 't', teamId: 'team', eventId: 'e' }, NOTICE);
    expect(m.bell).not.toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
    expect(m.log).toHaveBeenCalledTimes(1);
  });

  // A trip keeps its own list of travelers (20261223080100): its notices go by that list, not the event's invitees.
  const own = (whole_team: boolean, players: string[] = []) => ({
    golf_travel_itineraries: { data: [{ whole_team }] },
    golf_trip_travelers: { data: players.map((player_id) => ({ player_id })) },
  });
  const replies = { golf_event_attendance: { data: [{ player_id: 'p1', status: 'accepted' }, { player_id: 'p2', status: 'declined' }] } };

  it('a trip with its own list tells that list, less whoever said no to its event', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER, ...own(false, ['p2', 'p3']), ...replies }), { id: 't', teamId: 'team', eventId: 'e' }, NOTICE);
    expect(told()).toEqual(['u3']);
  });
  it('a whole-team trip tells the team, less whoever said no', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER, ...own(true), ...replies }), { id: 't', teamId: 'team', eventId: 'e' }, NOTICE);
    expect(told()).toEqual(['u1', 'u3']);
  });
  it('before the list is in the database, the invitees are told', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER, golf_travel_itineraries: { error: { code: '42703' } }, ...replies }), { id: 't', teamId: 'team', eventId: 'e' }, NOTICE);
    expect(told()).toEqual(['u1']);
  });
  it('nobody when the list did not load, and it is recorded', async () => {
    await notifyTrip(sb({ golf_team_members: ROSTER, golf_travel_itineraries: { error: { code: '57014' } }, ...replies }), { id: 't', teamId: 'team', eventId: 'e' }, NOTICE);
    expect(m.bell).not.toHaveBeenCalled();
    expect(m.log).toHaveBeenCalledTimes(1);
  });
});
