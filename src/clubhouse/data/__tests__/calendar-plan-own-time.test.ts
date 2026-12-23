import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** PRAC-C9: Calendar keeps the event's time and says the plan's beside it, only when a coach gave the plan its own. */

const logServer = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { loadCalendar } from '../calendar';

const practice = (id: string) => ({
  id,
  title: `Practice ${id}`,
  event_type: 'practice',
  start_time: '2026-11-18T20:00:00Z',
  end_time: '2026-11-18T22:00:00Z',
  location: 'Range',
  description: null,
  status: 'confirmed',
  all_day: false,
  recurrence_rule: null,
  parent_event_id: null,
  requires_rsvp: false,
});
const live = (id: string) => ({ plan_id: `pl-${id}`, version: 1, title: 'Plan', kind: 'event', event_id: id, body: null, published_at: '2026-11-01T12:00:00Z' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T15:00:00Z'));
  logServer.mockClear();
});
afterEach(() => vi.useRealTimers());

const load = async (windows: { data: unknown; error?: unknown }) => {
  tables.current = {
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_teams: { data: { name: 'Varsity' } },
    golf_team_members: { data: [] },
    golf_events: () => ({ data: [practice('moved'), practice('kept')] }),
    'rpc:golf_practice_plan_player_live': { data: [live('moved'), live('kept')] },
    'rpc:golf_practice_plan_windows': windows as never,
  };
  const d = await loadCalendar({ role: 'player', teamId: 't1', viewerPlayerId: 'p2', coachId: null, view: 'week', date: '2026-11-18' });
  return (id: string) => d.events.find((e) => e.id === id)!;
};

describe('Calendar · a plan at its own time', () => {
  it('keeps the event where it is and says when the plan runs', async () => {
    const event = await load({ data: [{ event_id: 'moved', starts_at: '2026-11-19T14:00:00Z', ends_at: '2026-11-19T15:30:00Z' }] });
    expect(event('moved').date).toBe('2026-11-18');
    expect(event('moved').plan).toEqual({ id: 'pl-moved', state: 'published', runs: 'Thu, Nov 19 · 9:00 to 10:30 AM' });
    expect(event('kept').plan).toEqual({ id: 'pl-kept', state: 'published' });
  });

  it('a failed read leaves the plan as it was, and is reported', async () => {
    const event = await load({ data: null, error: { code: '57014', message: 'timeout' } });
    expect(event('moved').plan).toEqual({ id: 'pl-moved', state: 'published' });
    expect(logServer).toHaveBeenCalledWith('calendar', 'planTimes', expect.anything(), 'calendar');
  });
});
