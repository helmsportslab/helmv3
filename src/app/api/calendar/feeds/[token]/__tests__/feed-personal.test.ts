import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * "My schedule" (CAL-C01): a link saved with no team used to answer with an empty calendar. It now sends what its row on
 * the calendar page promises. A player: the events they are invited to and their own classes, never a teammate's class or
 * an event whose invite list leaves them out. A coach: the events they run and their busy time. Both only for the teams
 * they are on today, and a failed read is an error, never a calendar with events missing.
 */

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));

type Row = Record<string, unknown>;
const DAY = 86_400_000;
const soon = new Date(Date.now() + 3 * DAY).toISOString();
const soonDay = soon.slice(0, 10);
const LONG_AGO = new Date(Date.now() - 100 * DAY).toISOString();
const MINE = '11111111-1111-4111-8111-111111111111';
const THEIRS = '22222222-2222-4222-8222-222222222222';

let db: Record<string, Row[]>;
let failing: string | null;

/** A small in-memory PostgREST: the filters are applied, so a missing filter shows up as a row that shouldn't be there. */
function builder(table: string) {
  let rows = [...(db[table] ?? [])];
  let page: [number, number] | null = null;
  const keep = (fn: (r: Row) => boolean) => {
    rows = rows.filter(fn);
    return node;
  };
  const answer = () => (failing === table ? { data: null, error: { message: 'timeout' } } : { data: page ? rows.slice(page[0], page[1] + 1) : rows, error: null });
  const one = async () => {
    const { data, error } = answer();
    return { data: data?.[0] ?? null, error };
  };
  const node: Record<string, unknown> = {
    select: () => node,
    update: () => node,
    order: () => node,
    limit: () => node,
    eq: (c: string, v: unknown) => keep((r) => r[c] === v),
    neq: (c: string, v: unknown) => keep((r) => r[c] !== v),
    gte: (c: string, v: string) => keep((r) => String(r[c]) >= v),
    lte: (c: string, v: string) => keep((r) => String(r[c]) <= v),
    in: (c: string, v: unknown[]) => keep((r) => v.includes(r[c])),
    like: (c: string, v: string) => keep((r) => String(r[c] ?? '').includes(v.replace(/^%|%$/g, ''))),
    range: (from: number, to: number) => {
      page = [from, to];
      return node;
    },
    single: one,
    maybeSingle: one,
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(answer()).then(resolve, reject),
  };
  return node;
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t), rpc: async () => ({ data: true, error: null }) }) }));

import { GET } from '@/app/api/calendar/feeds/[token]/route';

let counter = 0;
async function feed(): Promise<{ status: number; text: string }> {
  const token = `personal-feed-token-${String(++counter).padStart(20, '0')}`;
  db.golf_calendar_feeds = [{ id: 'feed-1', feed_token: token, feed_type: 'all_events', team_id: null, user_id: 'user-1', name: 'My schedule', is_active: true, last_synced_at: null }];
  const res = await GET(new Request(`http://x/api/calendar/feeds/${token}`) as never, { params: Promise.resolve({ token }) });
  return { status: res.status, text: await res.text() };
}
const event = (id: string, over: Row = {}): Row => ({
  id,
  team_id: 'team-1',
  title: id,
  description: null,
  location: null,
  event_type: 'practice',
  start_time: soon,
  end_time: soon,
  all_day: false,
  status: 'confirmed',
  created_by: 'coach-1',
  created_at: new Date(Date.now() - 10 * DAY).toISOString(),
  change: null,
  ...over,
});

beforeEach(() => {
  failing = null;
  db = {
    golf_players: [{ id: 'p1', user_id: 'user-1' }],
    golf_team_members: [{ player_id: 'p1', team_id: 'team-1', status: 'active', joined_at: LONG_AGO }],
    golf_player_classes: [{ id: MINE, player_id: 'p1' }, { id: THEIRS, player_id: 'p2' }],
    golf_team_settings: [{ team_id: 'team-1', timezone: 'America/New_York' }],
    golf_events: [
      event('Team practice'),
      event('Travel squad', { event_type: 'travel' }),
      event('Short game group'),
      event('Captains', { event_type: 'meeting' }),
      event('Biology', { event_type: 'class', description: `Credits: 3\n[class:${MINE}]` }),
      event('Chemistry', { event_type: 'class', description: `[class:${THEIRS}]` }),
      event('Other team practice', { team_id: 'team-2' }),
    ],
    golf_event_attendance: [
      { id: 'a1', event_id: 'Travel squad', player_id: 'p1', notified_at: soon },
      { id: 'a2', event_id: 'Travel squad', player_id: 'p2', notified_at: soon },
      { id: 'a3', event_id: 'Short game group', player_id: 'p2', notified_at: soon },
      // A teammate's own reply to an open event is not an invite list.
      { id: 'a4', event_id: 'Team practice', player_id: 'p2', notified_at: null },
    ],
  };
});

describe("a player's My schedule link", () => {
  it('sends the events open to the team, the ones they are invited to and their own classes', async () => {
    const { status, text } = await feed();
    expect(status).toBe(200);
    expect(text).toContain('SUMMARY:Team practice');
    expect(text).toContain('SUMMARY:Travel squad');
    expect(text).toContain('SUMMARY:Biology');
    expect(text).toContain('Credits: 3');
    expect(text).not.toContain('[class:');
  });

  it("never sends a teammate's class, an event they are not on, a meeting they are not in or another team's event", async () => {
    const { text } = await feed();
    for (const title of ['Chemistry', 'Short game group', 'Captains', 'Other team practice']) expect(text).not.toContain(title);
  });

  it('sends the events made before they joined: inviting everyone could not list them', async () => {
    db.golf_team_members![0]!.joined_at = new Date(Date.now() - 2 * DAY).toISOString();
    const { text } = await feed();
    expect(text).toContain('SUMMARY:Short game group');
    expect(text).not.toContain('SUMMARY:Captains');
  });

  it('sends nothing once they have left the team', async () => {
    db.golf_team_members = [{ player_id: 'p1', team_id: 'team-1', status: 'removed' }];
    const { status, text } = await feed();
    expect(status).toBe(200);
    expect(text).not.toContain('BEGIN:VEVENT');
  });

  it.each(['golf_players', 'golf_team_members', 'golf_team_settings', 'golf_events', 'golf_player_classes', 'golf_event_attendance'])('answers with an error, not a shorter calendar, when %s fails to read', async (table) => {
    failing = table;
    const { status, text } = await feed();
    expect(status).toBe(500);
    expect(text).not.toContain('BEGIN:VCALENDAR');
  });
});

describe("a coach's My schedule link", () => {
  beforeEach(() => {
    db.golf_players = [];
    db.golf_coaches = [{ id: 'coach-1', user_id: 'user-1' }];
    db.golf_team_coach_staff = [{ coach_id: 'coach-1', team_id: 'team-1' }];
    db.golf_events!.push(event('Assistant range session', { created_by: 'coach-2' }));
    db.golf_coach_blocked_time = [
      { id: 'b1', coach_id: 'coach-1', title: 'Dentist', reason: null, start_date: soonDay, end_date: soonDay, start_time: '09:00:00', end_time: '10:30:00', all_day: false, recurrence_rule: null },
      { id: 'b2', coach_id: 'coach-2', title: 'Not theirs', reason: null, start_date: soonDay, end_date: soonDay, start_time: null, end_time: null, all_day: true, recurrence_rule: null },
    ];
  });

  it('sends the events they run and their busy time, and no classes', async () => {
    const { status, text } = await feed();
    expect(status).toBe(200);
    expect(text).toContain('SUMMARY:Team practice');
    expect(text).toContain('SUMMARY:Captains');
    expect(text).toContain('SUMMARY:Dentist');
    for (const title of ['Biology', 'Chemistry', 'Assistant range session', 'Not theirs', 'Other team practice']) expect(text).not.toContain(title);
  });

  it("puts busy time on the team's clock", async () => {
    const { text } = await feed();
    const block = text.split('BEGIN:VEVENT').find((b) => b.includes('SUMMARY:Dentist')) ?? '';
    const at = /DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(block)!;
    const iso = `${at[1]}-${at[2]}-${at[3]}T${at[4]}:${at[5]}:${at[6]}Z`;
    expect(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))).toBe('9:00 AM');
  });

  it('sends nothing for a team they no longer coach', async () => {
    db.golf_team_coach_staff = [];
    const { text } = await feed();
    expect(text).not.toContain('BEGIN:VEVENT');
  });
});
