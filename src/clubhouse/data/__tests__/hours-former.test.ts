import { beforeEach, describe, expect, it, vi } from 'vitest';

/** CAL-C22: a past week keeps the people who were at it, though they have left the team or been marked inactive since. */
vi.mock('server-only', () => ({}));
const asked: string[] = [];
const tables: Record<string, { data: unknown[] | null; error: { message: string } | null }> = {};
const query = (table: string) => {
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'order', 'range', 'neq', 'gte', 'lt']) q[k] = () => q;
  q.in = (_: string, ids: string[]) => (asked.push(...ids), q);
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve(tables[table] ?? { data: [], error: null }).then(ok);
  return q;
};
const db = { from: (t: string) => query(t) };
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db }));
vi.mock('@/lib/golf/practice-hours', async (orig) => ({ ...(await orig<object>()), hoursTables: () => db }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const cal = vi.fn();
vi.mock('../calendar', () => ({ loadCalendar: () => cal(), zoned: (iso: string, tz: string) => ({ date: new Date(iso).toLocaleDateString('en-CA', { timeZone: tz }), hour: 0 }) }));
const replies = vi.fn();
vi.mock('../attendance-counts', () => ({ loadAttendanceCounts: async (_: unknown, ids: string[]) => replies(ids) }));
vi.mock('../hours-settings', () => ({
  loadHoursSettings: async () => ({
    settings: { division: 'd1', autonomy: false, weekStartsOn: 1, fall: null, spring: null, custom: { day: null, week: null, daysOff: 1 } },
    untimedHours: null,
    settingsFrom: 'team',
    settingsError: false,
    storeMissing: false,
  }),
}));
const { loadHours } = await import('../hours');
const { draftHours, hoursCsv } = await import('../../screens/calendar/hours/model');
const { limitsFor } = await import('../../screens/calendar/hours/rules');

const practice = (id: string, date: string) => ({ id, type: 'practice', title: 'Practice', date, start: 15, end: 17, allDay: false, location: null, people: [], rsvp: {}, cancelled: false, span: null });
const mark = (event_id: string, player_id: string, attendance_status: string) => ({ event_id, player_id, attendance_status, checked_in: null, checked_in_at: null });
const load = (role: 'coach' | 'player' = 'coach') => loadHours({ role, teamId: 't1', viewerPlayerId: role === 'player' ? 'ann' : null, date: '2026-09-15' });

beforeEach(() => {
  asked.length = 0;
  replies.mockReset().mockReturnValue(null);
  cal.mockResolvedValue({
    anchor: '2026-09-15', timezone: 'America/New_York', today: '2026-12-01', nowHour: 9, teamName: 'Demo', eventsError: false, membersError: false,
    people: [{ id: 'ann', name: 'Ann Active', year: 'Jr' }],
    events: [practice('mon', '2026-09-14'), practice('tue', '2026-09-15')],
  });
  tables.golf_event_attendance = { data: [mark('mon', 'ann', 'present'), mark('mon', 'gone', 'present'), mark('mon', 'off', 'late'), mark('mon', 'never', 'no_show')], error: null };
  tables.golf_players = { data: [{ id: 'gone', first_name: 'Gia', last_name: 'Gone', graduation_year: 2028, is_test: false }], error: null };
  tables.golf_team_members = { data: [{ player_id: 'off' }], error: null };
});

describe('Practice hours for a past week', () => {
  it('keeps a row for a player who has left since, with only the hours attendance has them at', async () => {
    const data = await load();
    expect(data.people.map((p) => [p.id, p.name, p.former])).toEqual([
      ['ann', 'Ann Active', undefined],
      ['off', 'Former player', 'inactive'],
      ['gone', 'Gia Gone', 'left'],
    ]);
    const week = draftHours({ days: data.days, events: data.events, people: data.people, marks: data.marks, limits: limitsFor(data.settings, data.days[0]!) });
    // Both practices are the whole team's. Gia was marked at Monday's only.
    expect(week.rows.map((r) => [r.id, r.total])).toEqual([['ann', 4], ['off', 2], ['gone', 2]]);
    expect(hoursCsv(week, 'Demo').rows.some((r) => r[1] === 'Gia Gone (no longer on the team)')).toBe(true);
  });

  it('says the week is partial when their names fail to load, and shows a player only their own row', async () => {
    tables.golf_players = { data: null, error: { message: 'down' } };
    const data = await load();
    expect(data.people).toHaveLength(1);
    expect(data.partial).toBe(true);
    expect((await load('player')).people.map((p) => p.id)).toEqual(['ann']);
  });
});

describe('the weeks either side', () => {
  it('are drafted like this one, from their own marks, with a player who left since counted in their own week only', async () => {
    cal.mockResolvedValue({ ...(await cal()), events: [practice('before', '2026-09-08'), practice('mon', '2026-09-14'), practice('tue', '2026-09-15')] });
    tables.golf_event_attendance = { data: [mark('before', 'ann', 'no_show'), mark('before', 'gone', 'present'), mark('mon', 'ann', 'present')], error: null };
    tables.golf_team_members = { data: [], error: null };
    const data = await load();
    expect(data.weeks!.map((w) => [w.from, w.hours])).toEqual([['2026-08-17', 0], ['2026-08-24', 0], ['2026-08-31', 0], ['2026-09-07', 2], ['2026-09-14', 4], ['2026-09-21', 0], ['2026-09-28', 0]]);
    expect(data.people.map((p) => p.id)).toEqual(['ann']);
  });

  it('with a Team Hub trip among them, never ask the event tables for the trip’s own id', async () => {
    const trip = (date: string) => ({ ...practice(`trip-5f0c-${date}`, date), type: 'travel', allDay: true, start: null, end: null, trip: { id: '5f0c', leaves: null, returns: null } });
    cal.mockResolvedValue({ ...(await cal()), events: [trip('2026-09-08'), trip('2026-09-16'), practice('before', '2026-09-09'), practice('mon', '2026-09-14')] });
    const data = await load();
    expect(data.weeks).toHaveLength(7);
    expect([...asked, ...replies.mock.calls.flatMap((c) => c[0] as string[])].filter((id) => id.startsWith('trip-'))).toEqual([]);
    expect(data.events.some((e) => e.id === 'trip-5f0c-2026-09-16')).toBe(true);
  });

  it('are left out when who was invited to them didn’t load', async () => {
    cal.mockResolvedValue({ ...(await cal()), events: [practice('before', '2026-09-08'), practice('mon', '2026-09-14')] });
    replies.mockImplementation((ids: string[]) => (ids.includes('before') ? { kind: 'error', error: { message: 'down' } } : null));
    const data = await load();
    expect(data.weeks).toBeNull();
    expect(data.events).toHaveLength(1);
  });

  it('are left out, not guessed, when the attendance read fails', async () => {
    tables.golf_event_attendance = { data: null, error: { message: 'down' } };
    expect((await load()).weeks).toBeNull();
  });
});

describe('season dates to suggest', () => {
  const contest = (start_time: string, end_time: string | null, all_day = false) => ({ start_time, end_time, all_day });
  it('reads the season’s tournaments for the coach, on the team’s own days', async () => {
    tables.golf_events = { data: [contest('2026-09-12T12:00:00Z', '2026-09-14T01:00:00Z'), contest('2027-04-10T00:00:00Z', '2027-04-12T00:00:00Z', true)], error: null };
    expect((await load()).seasonIdea).toEqual({ fall: { from: '2026-09-07', to: '2026-09-13' }, spring: { from: '2027-04-05', to: '2027-04-12' } });
    expect((await load('player')).seasonIdea).toBeNull();
  });
  it('suggests nothing when the read fails', async () => {
    tables.golf_events = { data: null, error: { message: 'down' } };
    expect((await load()).seasonIdea).toBeNull();
  });
});
