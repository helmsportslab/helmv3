import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Calendar audit 2026-12-03, the loaders' reads:
 * - F9: a class event whose class this viewer can't read (filed under another team, of no one on the roster) is not drawn
 *   for the coach as a block with no owner; a class filed under another team id that the coach may read is drawn with
 *   its owner.
 * - F15: the roster, the coach's blocked time and Practice hours' marks are read in full, not cut at 200, 500 and 200.
 * - F27: the demo seeder's "[demo-seed]" marker never shows in an event's notes.
 */

const logServer = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { loadCalendar } from '../calendar';
import { loadHours } from '../hours';

type Filters = Array<[string, unknown[]]>;
const TZ = 'America/New_York';

const ev = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Event ${id}`,
  event_type: 'practice',
  start_time: '2026-11-17T19:00:00Z',
  end_time: '2026-11-17T21:00:00Z',
  location: 'Range',
  description: null,
  status: 'confirmed',
  all_day: false,
  recurrence_rule: null,
  parent_event_id: null,
  requires_rsvp: false,
  team_id: 't1',
  ...over,
});
const classEv = (id: string, classId: string) =>
  ev(id, { title: 'Chemistry', event_type: 'class', description: `[class:${classId}]`, start_time: '2026-11-17T14:00:00Z', end_time: '2026-11-17T15:00:00Z' });
const member = (id: string) => ({ status: 'active', availability: null, player: { id, first_name: 'P', last_name: id, graduation_year: 2027, is_test: false } });

const coach = () => loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', view: 'week', date: '2026-11-17' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T15:00:00Z'));
  logServer.mockClear();
  tables.current = {
    golf_team_settings: { data: { timezone: TZ } },
    golf_teams: { data: { name: 'Varsity' } },
    golf_team_members: { data: [member('p1')] },
    golf_events: { data: [] },
    golf_player_classes: { data: [] },
    golf_coach_blocked_time: { data: [] },
    golf_travel_itineraries: { data: [] },
  };
});
afterEach(() => vi.useRealTimers());

describe('F9 · class blocks have an owner or are not drawn', () => {
  it('reads a class the team read missed by its id and draws it with its owner; a class nobody here owns is not drawn', async () => {
    const classReads: Filters[] = [];
    tables.current.golf_events = { data: [classEv('k-mine', 'cls-other-team'), classEv('k-orphan', 'cls-gone')] };
    tables.current.golf_player_classes = (filters) => {
      classReads.push(filters);
      const byId = filters.find(([k, a]) => k === 'in' && a[0] === 'id');
      // The team read returns nothing; by id, RLS returns only the class of a rostered player.
      if (!byId) return { data: [] };
      return { data: (byId[1][1] as string[]).includes('cls-other-team') ? [{ id: 'cls-other-team', player_id: 'p1', instructor: null, days: null, semester: null, building: null, room: null }] : [] };
    };

    const d = await coach();

    expect(classReads.some((f) => f.some(([k, a]) => k === 'in' && (a[1] as string[]).includes('cls-gone')))).toBe(true);
    expect(d.events.find((e) => e.id === 'k-mine')?.owner).toBe('p1');
    expect(d.events.some((e) => e.id === 'k-orphan')).toBe(false);
  });

  it('keeps the blocks when the classes could not be read, as before, since the page already says classes are missing', async () => {
    tables.current.golf_events = { data: [classEv('k-orphan', 'cls-gone')] };
    tables.current.golf_player_classes = { error: { message: 'boom', code: '500' } };

    const d = await coach();

    expect(d.events.some((e) => e.id === 'k-orphan')).toBe(true);
  });
});

describe('F15 · reads are paged, not capped', () => {
  it('pages the roster and the coach’s blocked time, ordered, with no row cap', async () => {
    const reads: Record<string, Filters[]> = { golf_team_members: [], golf_coach_blocked_time: [] };
    tables.current.golf_team_members = (f) => {
      reads.golf_team_members!.push(f);
      return { data: Array.from({ length: 230 }, (_, i) => member(`p${String(i).padStart(3, '0')}`)) };
    };
    tables.current.golf_coach_blocked_time = (f) => {
      reads.golf_coach_blocked_time!.push(f);
      return { data: [] };
    };

    const d = await coach();

    expect(d.people).toHaveLength(230);
    for (const t of ['golf_team_members', 'golf_coach_blocked_time']) {
      const f = reads[t]![0]!;
      expect(f.some(([k]) => k === 'range')).toBe(true);
      expect(f.some(([k]) => k === 'order')).toBe(true);
      expect(f.some(([k]) => k === 'limit')).toBe(false);
    }
  });

  it('Practice hours reads the marks of every event in the week, not the first 200', async () => {
    const many = Array.from({ length: 260 }, (_, i) => ev(`e${String(i).padStart(3, '0')}`));
    tables.current.golf_events = { data: many };
    tables.current.golf_event_attendance = (f) => {
      const ids = (f.find(([k, a]) => k === 'in' && a[0] === 'event_id')?.[1][1] ?? []) as string[];
      return { data: ids.map((id) => ({ id: `a-${id}`, event_id: id, player_id: 'p1', attendance_status: 'present', checked_in: true, checked_in_at: '2026-11-17T19:00:00Z', status: 'accepted' })) };
    };

    const h = await loadHours({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', date: '2026-11-17' });

    expect(h.partial).toBe(false);
    expect(Object.keys(h.marks)).toHaveLength(260);
    expect(h.marks['e259']?.['p1']).toBeTruthy();
  });
});

describe('F27 · the demo seed marker', () => {
  it('is not in an event’s notes', async () => {
    tables.current.golf_events = { data: [ev('seeded', { description: 'Bring wedges [demo-seed]' })] };

    const d = await coach();

    expect(d.events.find((e) => e.id === 'seeded')?.notes).toBe('Bring wedges');
  });
});

describe('F25 · a deep link to an event this viewer can’t open', () => {
  const ID = '11111111-2222-4333-8444-555555555555';
  const link = () => loadCalendar({ role: 'player', teamId: 't1', viewerPlayerId: 'p1', coachId: null, view: 'week', event: ID });

  it('is flagged when the event is not among the viewer’s events', async () => {
    tables.current.golf_events = (f) => (f.some(([k, a]) => k === 'eq' && a[0] === 'id') ? { data: { start_time: '2026-11-17T19:00:00Z', all_day: false } } : { data: [] });
    expect((await link()).eventUnavailable).toBe(true);
  });

  it('is not flagged when the event is there, or when its own read failed', async () => {
    tables.current.golf_events = (f) => (f.some(([k, a]) => k === 'eq' && a[0] === 'id') ? { data: { start_time: '2026-11-17T19:00:00Z', all_day: false } } : { data: [ev(ID)] });
    expect((await link()).eventUnavailable).toBe(false);
    tables.current.golf_events = (f) => (f.some(([k, a]) => k === 'eq' && a[0] === 'id') ? { error: { message: 'boom', code: '500' } } : { data: [] });
    expect((await link()).eventUnavailable).toBe(false);
  });
});

describe('an event with no end time (CAL-C56)', () => {
  it('is drawn as an hour, says it has no end, and gives practice hours nothing to count', async () => {
    tables.current.golf_events = { data: [ev('open', { end_time: null }), ev('timed')] };
    const cal = await coach();
    expect(cal.events.find((e) => e.id === 'open')).toMatchObject({ start: 14, end: 15, noEnd: true });
    expect(cal.events.find((e) => e.id === 'timed')).toMatchObject({ start: 14, end: 16 });
    expect(cal.events.find((e) => e.id === 'timed')!.noEnd).toBeUndefined();
    const hours = await loadHours({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', date: '2026-11-17' });
    expect(hours.events.find((e) => e.id === 'open')).toMatchObject({ start: 14, end: null });
  });
});
