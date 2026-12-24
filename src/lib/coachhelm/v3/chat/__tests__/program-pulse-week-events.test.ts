/**
 * The pulse counts the team's events in the next seven days for CoachHelm Ask option A's first-time card ("Add this week’s
 * schedule"): cancelled events are not on the schedule, an event eight days out is next week's, and a failed events read leaves the
 * count out, because an unread calendar is not an empty one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProgramPulse } from '@/lib/coachhelm/v3/chat/program-pulse';
import type { CoachChatContext } from '@/lib/coachhelm/v3/chat/context';

/** A Supabase double that answers each table with its rows, whatever the chain; a table in `failing` answers with an error. */
function sbWith(tables: Record<string, unknown[]>, failing: string[] = []) {
  const query = (table: string) => {
    const chain: object = new Proxy(
      {},
      {
        get(_, key: string) {
          if (key === 'then') {
            const res = failing.includes(table) ? { data: null, error: { message: 'boom' }, count: null } : { data: tables[table] ?? [], error: null, count: null };
            return (ok: (v: unknown) => unknown) => Promise.resolve(res).then(ok);
          }
          return () => chain;
        },
      },
    );
    return chain;
  };
  return { from: query } as never;
}

const ctx: CoachChatContext = {
  coach_id: 'c1',
  user_id: 'u1',
  team_id: 't1',
  team_name: 'Finley',
  timezone: 'America/New_York',
  roster: [{ id: 'p1', name: 'Jonah Okafor', first_name: 'Jonah', last_name: 'Okafor', graduation_year: 2027 }],
};
const NOW = Date.parse('2026-12-14T15:00:00Z');
const event = (id: string, daysOut: number, status = 'confirmed') => ({
  id,
  title: id,
  start_time: new Date(NOW + daysOut * 86_400_000).toISOString(),
  event_type: 'practice',
  requires_rsvp: false,
  status,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('getProgramPulse, the week’s events', () => {
  it('counts events in the next seven days, leaving out the cancelled and next week’s', async () => {
    const p = await getProgramPulse(sbWith({ golf_events: [event('a', 1), event('b', 6.9), event('c', 3, 'cancelled'), event('d', 8)] }), ctx);
    expect(p.upcoming_week_events).toBe(2);
  });

  it('no events is zero, a fact', async () => {
    const p = await getProgramPulse(sbWith({ golf_events: [] }), ctx);
    expect(p.upcoming_week_events).toBe(0);
  });

  it('a failed events read leaves the count out', async () => {
    const p = await getProgramPulse(sbWith({}, ['golf_events']), ctx);
    expect(p.failed).toContain('events');
    expect(p).not.toHaveProperty('upcoming_week_events');
  });
});
