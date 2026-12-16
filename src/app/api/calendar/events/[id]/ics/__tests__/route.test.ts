import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * NA-6 (owner pick, 3 Dec 2026): one event as a calendar file. Access is the calendar page's: RLS first (the session
 * client), then the viewer's role on the event's team. Signed out is 401; another team's event, a class meeting, an
 * uninvited player's meeting and an unknown id are one indistinguishable 404. The file holds title, time and place only.
 */

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));

const TEAM_A = '11111111-1111-4111-8111-111111111111';
const EVENT = '6f1c2a90-aaaa-4bbb-8ccc-000000000001';
const MEETING = '6f1c2a90-aaaa-4bbb-8ccc-000000000002';
const CLASS = '6f1c2a90-aaaa-4bbb-8ccc-000000000003';
const OTHER_TEAM_EVENT = '6f1c2a90-aaaa-4bbb-8ccc-000000000004';

const ROWS: Record<string, Record<string, unknown>> = {
  [EVENT]: {
    id: EVENT,
    team_id: TEAM_A,
    title: 'Qualifier, round 1',
    start_time: '2026-12-05T15:00:00Z',
    end_time: '2026-12-05T20:00:00Z',
    all_day: false,
    location: 'Stonewall Links',
    event_type: 'qualifier',
    description: 'Private note: Theo is on the bubble',
  },
  [MEETING]: {
    id: MEETING,
    team_id: TEAM_A,
    title: 'Check-in with Coach',
    start_time: '2026-12-06T15:00:00Z',
    end_time: null,
    all_day: false,
    location: 'Office',
    event_type: 'meeting',
    description: null,
  },
  [CLASS]: {
    id: CLASS,
    team_id: TEAM_A,
    title: 'BIO 201',
    start_time: '2026-12-06T13:00:00Z',
    end_time: '2026-12-06T14:00:00Z',
    all_day: false,
    location: 'Science Hall',
    event_type: 'class',
    description: '[class:7605fd55-0000-4000-8000-000000000000]',
  },
};

/** Who is asking: signed out, a coach of team A, a player on team A (invited to `invited` meetings), or someone else. */
type Viewer = { kind: 'out' } | { kind: 'coach' } | { kind: 'player'; invited: string[] } | { kind: 'stranger' };
let viewer: Viewer = { kind: 'out' };

function client() {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    const node = {
      select: () => node,
      limit: () => node,
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return node;
      },
      in: (col: string, val: unknown) => {
        filters[col] = val;
        return node;
      },
      maybeSingle: async () => {
        if (table === 'golf_events') {
          // RLS: a row of another team is never returned; team A rows reach team A's coach and players only.
          const row = ROWS[filters.id as string];
          const onTeam = viewer.kind === 'coach' || viewer.kind === 'player';
          return { data: row && onTeam ? row : null, error: null };
        }
        if (table === 'golf_players') return { data: viewer.kind === 'player' ? { id: 'p1' } : null, error: null };
        if (table === 'golf_team_members') {
          return { data: viewer.kind === 'player' && filters.team_id === TEAM_A && filters.status === 'active' ? { team_id: TEAM_A } : null, error: null };
        }
        return { data: null, error: null };
      },
      then: (resolve: (v: unknown) => void) => {
        // golf_event_attendance: the player's own rows among the asked meeting ids.
        const ids = (filters.event_id as string[] | undefined) ?? [];
        const mine = viewer.kind === 'player' ? viewer.invited : [];
        resolve({ data: ids.filter((i) => mine.includes(i)).map((event_id) => ({ event_id, player_id: 'p1' })), error: null });
      },
    };
    return node;
  };
  return {
    auth: { getUser: async () => ({ data: { user: viewer.kind === 'out' ? null : { id: 'u1' } } }) },
    from,
    rpc: async (name: string, args: { team_uuid: string }) => ({ data: name === 'is_team_coach' && viewer.kind === 'coach' && args.team_uuid === TEAM_A, error: null }),
  };
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client() }));

import { GET } from '../route';

const get = (id: string, query = '') => GET(new Request(`https://example.test/api/calendar/events/${id}/ics${query}`) as never, { params: Promise.resolve({ id }) });
const getJson = (id: string) => get(id, '?format=json');

beforeEach(() => {
  viewer = { kind: 'out' };
});

describe('GET /api/calendar/events/[id]/ics', () => {
  it('signed out: 401, and nothing read', async () => {
    const res = await get(EVENT);
    expect(res.status).toBe(401);
  });

  it('a coach of the team gets the event as a calendar file, uncached', async () => {
    viewer = { kind: 'coach' };
    const res = await get(EVENT);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('content-disposition')).toBe('inline; filename="event.ics"');
    const body = await res.text();
    expect(body).toContain('BEGIN:VEVENT');
    expect(body).toContain('SUMMARY:Qualifier\\, round 1');
    expect(body).toContain('LOCATION:Stonewall Links');
    expect(body).toContain('DTSTART:20261205T150000Z');
    expect(body).toContain('DTEND:20261205T200000Z');
    expect(body).not.toContain('REFRESH-INTERVAL');
  });

  it('carries no more than the event view: no description, invitees or organizer', async () => {
    viewer = { kind: 'coach' };
    const body = await (await get(EVENT)).text();
    expect(body).not.toMatch(/DESCRIPTION|ATTENDEE|ORGANIZER|bubble/);
  });

  it('a player on the team gets a team event', async () => {
    viewer = { kind: 'player', invited: [] };
    const res = await get(EVENT);
    expect(res.status).toBe(200);
  });

  it('a meeting: its coach and an invited player get it; an uninvited player gets 404', async () => {
    viewer = { kind: 'coach' };
    expect((await get(MEETING)).status).toBe(200);
    viewer = { kind: 'player', invited: [MEETING] };
    expect((await get(MEETING)).status).toBe(200);
    viewer = { kind: 'player', invited: [] };
    expect((await get(MEETING)).status).toBe(404);
  });

  it('another team’s event, someone on no team, a class meeting and a bad id are the same 404', async () => {
    viewer = { kind: 'coach' };
    const other = await get(OTHER_TEAM_EVENT);
    expect(other.status).toBe(404);
    expect((await get(CLASS)).status).toBe(404);
    viewer = { kind: 'player', invited: [] };
    expect((await get(CLASS)).status).toBe(404);
    viewer = { kind: 'stranger' };
    const stranger = await get(EVENT);
    expect(stranger.status).toBe(404);
    expect((await get('not-a-uuid')).status).toBe(404);
    expect(await stranger.text()).toBe(await other.text());
  });

  it('a row that reaches a viewer who is neither the team’s coach nor on its roster is still 404', async () => {
    // As if a policy let the row through to a player of another team: the role check refuses it.
    viewer = { kind: 'player', invited: [] };
    ROWS[OTHER_TEAM_EVENT] = { ...ROWS[EVENT], id: OTHER_TEAM_EVENT, team_id: '22222222-2222-4222-8222-222222222222' };
    try {
      expect((await get(OTHER_TEAM_EVENT)).status).toBe(404);
    } finally {
      delete ROWS[OTHER_TEAM_EVENT];
    }
  });

  describe('?format=json: the iPhone app’s Add to Calendar (native premium pass, 2026-12-16)', () => {
    it('the same event, the same fields, uncached: a timed event as UTC instants and a link back to it', async () => {
      viewer = { kind: 'coach' };
      const res = await getJson(EVENT);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toMatch(/^application\/json/);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(await res.json()).toEqual({
        title: 'Qualifier, round 1',
        location: 'Stonewall Links',
        allDay: false,
        start: '2026-12-05T15:00:00.000Z',
        end: '2026-12-05T20:00:00.000Z',
        url: `/golf/dashboard/calendar?event=${EVENT}`,
      });
    });

    it('carries no description, invitees or anything the file leaves out', async () => {
      viewer = { kind: 'coach' };
      const text = await (await getJson(EVENT)).text();
      expect(text).not.toMatch(/bubble|description|attendee|organizer|team_id|event_type/i);
    });

    it('an all-day event as its first and last days (inclusive), read as the file reads them', async () => {
      viewer = { kind: 'coach' };
      ROWS[OTHER_TEAM_EVENT] = { ...ROWS[EVENT], id: OTHER_TEAM_EVENT, all_day: true, start_time: '2026-12-05T00:00:00Z', end_time: '2026-12-07T00:00:00Z' };
      try {
        const body = await (await getJson(OTHER_TEAM_EVENT)).json();
        expect(body).toMatchObject({ allDay: true, startDay: '2026-12-05', endDay: '2026-12-07' });
        expect(body).not.toHaveProperty('start');
      } finally {
        delete ROWS[OTHER_TEAM_EVENT];
      }
    });

    it('the same access: signed out 401; an uninvited player’s meeting, a class and a stranger are the same 404', async () => {
      expect((await getJson(EVENT)).status).toBe(401);
      viewer = { kind: 'player', invited: [] };
      expect((await getJson(MEETING)).status).toBe(404);
      expect((await getJson(CLASS)).status).toBe(404);
      viewer = { kind: 'stranger' };
      expect((await getJson(EVENT)).status).toBe(404);
    });
  });
});
