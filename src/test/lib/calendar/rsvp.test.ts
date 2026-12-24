/**
 * Regression tests for src/lib/calendar/rsvp.ts — calendar audit 2026-06-10.
 *
 *  - #16: updateRSVP locks (post-start, post-deadline, cancelled) and the
 *    coachOverride escape hatch
 *  - #18: notifyEventUpdate idempotency key is CONTENT-BEARING — every
 *    reschedule yields exactly one fresh notification, repeat saves of the
 *    same time still dedupe, and nothing is delete-then-reinserted
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';
import type { SupabaseClient } from '@supabase/supabase-js';

let adminFake: FakeSupabase;

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => adminFake),
}));

import {
  updateRSVP,
  notifyEventUpdate,
  RSVPLockedError,
  RSVPDeadlinePassedError,
} from '@/lib/calendar/rsvp';

type Row = Record<string, unknown>;

/** Known-key seed shape so indexed access is non-optional under strict TS. */
interface SeedTables extends Record<string, Row[]> {
  golf_events: Row[];
  golf_players: Row[];
  golf_event_attendance: Row[];
  golf_calendar_notifications: Row[];
  golf_team_members: Row[];
  golf_team_coach_staff: Row[];
}

const FUTURE = '2099-07-01T14:00:00+00:00';
const PAST = '2020-01-01T10:00:00+00:00';

function seed(eventOverrides: Row = {}): { tables: SeedTables; supabase: SupabaseClient } {
  const tables: SeedTables = {
    golf_events: [
      {
        id: 'event-1',
        team_id: 'team-1',
        title: 'Practice',
        event_type: 'practice',
        start_time: FUTURE,
        end_time: null,
        all_day: false,
        status: 'scheduled',
        rsvp_deadline: null,
        created_by: null,
        location: 'Range',
        ...eventOverrides,
      },
    ],
    golf_players: [
      { id: 'player-1', user_id: 'u-p1', first_name: 'Nick', last_name: 'Rini' },
    ],
    golf_event_attendance: [
      // player pre-embedded: the fake has no join support, and
      // notifyEventUpdate selects player:golf_players(user_id).
      { id: 'att-1', event_id: 'event-1', player_id: 'player-1', status: 'pending', player: { user_id: 'u-p1' } },
    ],
    golf_calendar_notifications: [],
    // Only players still on the active roster are told (calendar audit F6).
    golf_team_members: [{ id: 'tm-1', team_id: 'team-1', player_id: 'player-1', status: 'active' }],
    golf_team_coach_staff: [],
  };
  const fake = createFakeSupabase({ user: { id: 'u-p1' }, tables });
  adminFake = createFakeSupabase({ user: null, tables });
  return { tables, supabase: fake as unknown as SupabaseClient };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ===========================================================================
// updateRSVP locks
// ===========================================================================

describe('updateRSVP locks', () => {
  it('writes the RSVP for a live future event', async () => {
    const { tables, supabase } = seed();

    await updateRSVP('event-1', 'player-1', 'accepted', supabase);

    expect(tables.golf_event_attendance[0]!.status).toBe('accepted');
  });

  it('throws event_started once the event start time has passed', async () => {
    const { tables, supabase } = seed({ start_time: PAST });

    await expect(updateRSVP('event-1', 'player-1', 'accepted', supabase))
      .rejects.toMatchObject({ name: 'RSVPLockedError', code: 'event_started' });
    expect(tables.golf_event_attendance[0]!.status).toBe('pending');
  });

  it('takes replies to an all-day event until midnight after its last day in the team’s zone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const day = { start_time: '2026-10-16T00:00:00+00:00', end_time: '2026-10-17T00:00:00+00:00', all_day: true };
      const reply = async (now: string, timezone: string) => {
        vi.setSystemTime(new Date(now));
        const { tables, supabase } = seed(day);
        Object.assign(tables, { golf_team_settings: [{ id: 'ts-1', team_id: 'team-1', timezone }] });
        await updateRSVP('event-1', 'player-1', 'accepted', supabase);
        return tables.golf_event_attendance[0]!.status;
      };

      // Saturday Oct 17 is its last day: 11:59 PM Eastern is still open, midnight is not, and Pacific has 3 more hours.
      await expect(reply('2026-10-18T03:59:00Z', 'America/New_York')).resolves.toBe('accepted');
      await expect(reply('2026-10-18T04:00:00Z', 'America/New_York')).rejects.toBeInstanceOf(RSVPLockedError);
      await expect(reply('2026-10-18T06:59:00Z', 'America/Los_Angeles')).resolves.toBe('accepted');
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws RSVPDeadlinePassedError after the rsvp_deadline', async () => {
    const { supabase } = seed({ rsvp_deadline: PAST });

    await expect(updateRSVP('event-1', 'player-1', 'accepted', supabase))
      .rejects.toBeInstanceOf(RSVPDeadlinePassedError);
  });

  it('throws event_cancelled for soft-cancelled events', async () => {
    const { supabase } = seed({ status: 'cancelled' });

    await expect(updateRSVP('event-1', 'player-1', 'accepted', supabase))
      .rejects.toMatchObject({ code: 'event_cancelled' });
  });

  it('coachOverride bypasses every lock', async () => {
    const { tables, supabase } = seed({ start_time: PAST, rsvp_deadline: PAST });

    await updateRSVP('event-1', 'player-1', 'declined', supabase, { coachOverride: true });

    expect(tables.golf_event_attendance[0]!.status).toBe('declined');
  });

  it('throws when the event does not exist instead of writing blind', async () => {
    const { supabase } = seed();

    await expect(updateRSVP('event-404', 'player-1', 'accepted', supabase))
      .rejects.toThrow('Event not found');
  });
});

// ===========================================================================
// notifyEventUpdate — content-bearing idempotency (audit #18)
// ===========================================================================

describe('notifyEventUpdate reschedule re-notification', () => {
  it('each reschedule yields exactly one fresh notification; repeats of the same time dedupe', async () => {
    const { tables, supabase } = seed({ requires_rsvp: true });

    // First update notification.
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(1);

    // Saving again with UNCHANGED timing must not duplicate.
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(1);

    // Reschedule: the event's timing changes → a SECOND, fresh notification.
    tables.golf_events[0]!.start_time = '2099-07-02T16:00:00+00:00';
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(2);

    // A third reschedule notifies again (the old one-shot key never did).
    tables.golf_events[0]!.start_time = '2099-07-03T09:00:00+00:00';
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(3);

    // Every row carries a distinct content-bearing type; none were deleted.
    const types = tables.golf_calendar_notifications.map((n) => String(n.notification_type));
    expect(new Set(types).size).toBe(3);
    for (const t of types) {
      expect(t.startsWith('event_updated:')).toBe(true);
    }
  });

  it('a move back to a time it had before is told again: 4 PM, 3 PM, 4 PM is three notices (calendar-08)', async () => {
    const { tables, supabase } = seed({ requires_rsvp: true });
    const at = async (start: string) => {
      tables.golf_events[0]!.start_time = start;
      await notifyEventUpdate('event-1', supabase);
      return tables.golf_calendar_notifications.length;
    };
    expect(await at('2099-07-01T16:00:00+00:00')).toBe(1);
    expect(await at('2099-07-01T15:00:00+00:00')).toBe(2);
    expect(await at('2099-07-01T16:00:00+00:00')).toBe(3);
    // A double tap of that last save is still one notice, and the next move back is a fourth.
    expect(await at('2099-07-01T16:00:00+00:00')).toBe(3);
    expect(await at('2099-07-01T15:00:00+00:00')).toBe(4);
  });

  it('a place-only or title-only edit at the same time gets its own notice (audit F9)', async () => {
    const { tables, supabase } = seed({ requires_rsvp: true });

    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(1);

    tables.golf_events[0]!.location = 'Putting green';
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(2);

    tables.golf_events[0]!.title = 'Short game';
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(3);

    // Same place, same title, same time: still one notice.
    await notifyEventUpdate('event-1', supabase);
    expect(tables.golf_calendar_notifications).toHaveLength(3);
  });

  it('notification rows target the attendee user ids', async () => {
    const { tables, supabase } = seed({ requires_rsvp: true });

    await notifyEventUpdate('event-1', supabase, 'Moved to the back nine');

    expect(tables.golf_calendar_notifications).toHaveLength(1);
    const notif = tables.golf_calendar_notifications[0]!;
    expect(notif.user_id).toBe('u-p1');
    expect(notif.message).toBe('Moved to the back nine');
  });

  it('a player who left the team is not told, though their attendance row remains (calendar audit F6)', async () => {
    const { tables, supabase } = seed({ requires_rsvp: true });
    tables.golf_players.push({ id: 'player-2', user_id: 'u-p2', first_name: 'Gone', last_name: 'Player' });
    tables.golf_event_attendance.push({ id: 'att-2', event_id: 'event-1', player_id: 'player-2', status: 'accepted', player: { user_id: 'u-p2' } });
    tables.golf_team_members.push({ id: 'tm-2', team_id: 'team-1', player_id: 'player-2', status: 'inactive' });

    await notifyEventUpdate('event-1', supabase, 'Moved to the back nine');

    expect(tables.golf_calendar_notifications.map((n) => n.user_id)).toEqual(['u-p1']);
  });

  it('an event that does not ask for replies notifies nobody (owner, 2026-10-08)', async () => {
    const { tables, supabase } = seed({ requires_rsvp: false });

    await notifyEventUpdate('event-1', supabase, 'Moved to the back nine');

    expect(tables.golf_calendar_notifications).toHaveLength(0);
  });
});

// ===========================================================================
// The coach's line about replies (settings-19, settings-20)
// ===========================================================================

describe('the reply line in a coach\'s bell', () => {
  const setup = (event: Row = {}) => {
    const { tables, supabase } = seed(event);
    tables.golf_team_coach_staff = [
      { id: 's-1', team_id: 'team-1', coach_id: 'c-head', coach: { user_id: 'u-head' } },
      { id: 's-2', team_id: 'team-1', coach_id: 'c-asst', coach: { user_id: 'u-asst' } },
      { id: 's-3', team_id: 'team-2', coach_id: 'c-other', coach: { user_id: 'u-other-team' } },
    ];
    tables.golf_event_attendance[0]!.player = { user_id: 'u-p1', first_name: 'Avery', last_name: 'Lane' };
    tables.golf_event_attendance.push({
      id: 'att-2', event_id: 'event-1', player_id: 'player-2', status: 'pending', player: { user_id: 'u-p2', first_name: 'Sam', last_name: 'Reed' },
    });
    tables.golf_team_members.push({ id: 'tm-2', team_id: 'team-1', player_id: 'player-2', status: 'active' });
    return { tables, supabase, lines: () => tables.golf_calendar_notifications };
  };
  const readAll = (rows: Row[]) => rows.forEach((row) => Object.assign(row, { read_at: '2026-01-02T00:00:00Z', created_at: '2026-01-01T00:00:00Z' }));

  it('an event an assistant made tells every coach on that team, one line each', async () => {
    const { supabase, lines } = setup({ created_by: 'c-asst', creator: { user_id: 'u-asst' } });
    await updateRSVP('event-1', 'player-1', 'accepted', supabase);
    expect(lines().map((n) => n.user_id)).toEqual(['u-head', 'u-asst']);
    expect(lines()[0]).toMatchObject({ title: 'Practice: 1 going', message: '1 has not answered.' });
  });

  it('an imported event, with no maker, tells them too', async () => {
    const { supabase, lines } = setup({ created_by: null });
    await updateRSVP('event-1', 'player-1', 'declined', supabase);
    expect(lines()).toHaveLength(2);
    expect(lines()[0]).toMatchObject({ title: 'Practice: 0 going, 1 not going', message: 'Not going: Avery Lane. 1 has not answered.' });
  });

  it('yes, the coach reads it, then no: the line is unread again with a new time', async () => {
    const { supabase, lines } = setup();
    await updateRSVP('event-1', 'player-1', 'accepted', supabase);
    readAll(lines());
    await updateRSVP('event-1', 'player-1', 'declined', supabase);
    expect(lines()).toHaveLength(2);
    expect(lines()[0]!.read_at).toBeNull();
    expect(String(lines()[0]!.created_at) > '2026-01-01T00:00:00Z').toBe(true);
    expect(lines()[0]!.message).toContain('Not going: Avery Lane.');
  });

  it('no, then yes, says who changed', async () => {
    const { supabase, lines } = setup();
    await updateRSVP('event-1', 'player-1', 'declined', supabase);
    readAll(lines());
    await updateRSVP('event-1', 'player-1', 'accepted', supabase);
    expect(lines()[0]).toMatchObject({ read_at: null, message: 'Avery Lane changed to going. 1 has not answered.' });
  });

  it('another first yes moves the counts and leaves a read line read', async () => {
    const { supabase, lines } = setup();
    await updateRSVP('event-1', 'player-1', 'accepted', supabase);
    readAll(lines());
    await updateRSVP('event-1', 'player-2', 'accepted', supabase);
    expect(lines()).toHaveLength(2);
    expect(lines()[0]).toMatchObject({ title: 'Practice: 2 going', message: 'Everyone has answered.', read_at: '2026-01-02T00:00:00Z' });
  });

  it('the same answer again writes nothing', async () => {
    const { supabase, lines } = setup();
    await updateRSVP('event-1', 'player-1', 'declined', supabase);
    readAll(lines());
    await updateRSVP('event-1', 'player-1', 'declined', supabase);
    expect(lines()[0]!.read_at).toBe('2026-01-02T00:00:00Z');
  });
});
