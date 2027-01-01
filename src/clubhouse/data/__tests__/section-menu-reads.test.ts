import { beforeEach, describe, expect, it, vi } from 'vitest';

const logs: string[] = [];
vi.mock('../../lib/track-server', () => ({ chLogServer: (_s: string, read: string) => void logs.push(read) }));

import { loadPlayerFigures, loadSectionMenuExtra, menuAverageOf, menuNextEventOf, menuScoresOf, menuTailsOf, menuWeekOf, SECTION_MENU_DEPS, unreadInsightsOf, type SectionMenuDeps } from '../section-menu-reads';
import type { ChHomeEvent, ChHomeWeek } from '../home';
import type { ChPlayerAsks } from '../player-home';
import type { ChRound } from '../season';

const TZ = 'America/New_York';
// Wed 14 Oct 2026, 2:40 PM in New York.
const NOW = new Date('2026-10-14T18:40:00Z');

const EVENT: ChHomeEvent = {
  id: 'e1',
  title: 'Short-game block',
  type: 'practice',
  date: '2026-10-14',
  timezone: TZ,
  startIso: '2026-10-14T19:30:00Z',
  endIso: '2026-10-14T21:00:00Z',
  allDay: false,
  startLabel: '3:30 PM',
  rangeLabel: '3:30 – 5:00 PM',
  location: 'Practice green',
  invitees: ['Eli Park', 'Sam Moss', 'Theo M'],
  going: 1,
  awaiting: [
    { id: 'p2', name: 'Sam Moss' },
    { id: 'p3', name: 'Theo M' },
  ],
  replyOpen: true,
  conflict: false,
};

const day = (date: string, weekday: string, competitionType: 'qualifier' | 'tournament' | null = null) => ({
  date,
  weekday,
  dayOfMonth: Number(date.slice(8)),
  isToday: date === '2026-10-14',
  eventCount: competitionType ? 1 : 0,
  hasCompetition: !!competitionType,
  competitionType,
  trip: null,
});

function week(over: Partial<ChHomeWeek> = {}): ChHomeWeek {
  return {
    today: '2026-10-14',
    weekStart: '2026-10-12',
    weekEnd: '2026-10-18',
    week: {
      days: [day('2026-10-12', 'Mon', 'qualifier'), day('2026-10-13', 'Tue'), day('2026-10-14', 'Wed'), day('2026-10-15', 'Thu'), day('2026-10-16', 'Fri', 'qualifier'), day('2026-10-17', 'Sat', 'tournament'), day('2026-10-18', 'Sun')],
      agenda: [],
      error: false,
    },
    nextCompetition: null,
    next: EVENT,
    todayEvents: [EVENT],
    weekNote: null,
    after: null,
    afterError: false,
    meetingIds: new Set(),
    ...over,
  };
}

const round = (over: Partial<ChRound>): ChRound =>
  ({ id: Math.random().toString(36), player_id: 'p1', course_name: null, tees_played: null, round_date: '2026-10-10', round_type: 'tournament', total_score: 72, score_to_par: 0, front_nine: null, back_nine: null, holes_played: 18, total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null, strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null, ...over }) as ChRound;

const ASKS: ChPlayerAsks = { rsvps: 2, acks: 1, tasksDue: 3 };

/** A chainable PostgREST stand-in: every filter returns the query; awaiting it answers the table's result. */
function client(answers: Record<string, unknown>) {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'is', 'or', 'not', 'order', 'limit', 'in', 'neq', 'gte', 'lt']) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
      const a = answers[table];
      return (a instanceof Error ? Promise.reject(a) : Promise.resolve(a ?? { data: null, error: { message: `no answer for ${table}` } })).then(ok, bad);
    };
    return q;
  };
  return { from } as never;
}

const ROSTER = { data: [{ player: { id: 'p1', first_name: 'Eli', last_name: 'Park' } }, { player: { id: 'p2', first_name: 'Sam', last_name: 'Moss' } }], error: null };
const JOINS = { count: 1, error: null };

function deps(over: Partial<SectionMenuDeps> = {}): SectionMenuDeps {
  return {
    zone: async () => TZ,
    week: vi.fn(async () => week()),
    asks: vi.fn(async () => ASKS),
    rounds: vi.fn(async () => ({ rounds: [round({ total_score: 74, score_to_par: 2 }), round({ total_score: 70, score_to_par: -2 })], error: false })),
    insights: vi.fn(async () => ({ count: 2, newestTitle: 'Insight about Eli' })),
    hubAuthor: vi.fn(async () => 'Maya Lee'),
    ...over,
  };
}

const COACH = { role: 'coach', teamId: 't1', coachId: 'c1', userId: 'u1' } as const;
const PLAYER = { role: 'player', teamId: 't1', playerId: 'p1', userId: 'u2' } as const;

beforeEach(() => {
  logs.length = 0;
});

describe('loadSectionMenuExtra: a coach', () => {
  it('reads every field', async () => {
    const d = deps();
    const x = await loadSectionMenuExtra(client({ golf_team_members: ROSTER, golf_team_join_requests: JOINS }), COACH, NOW, d);
    expect(x.nextEvent).toMatchObject({ id: 'e1', kind: 'Practice', title: 'Short-game block', place: 'Practice green', href: '/golf/dashboard/calendar?date=2026-10-14&event=e1' });
    expect(x.nextEvent).not.toHaveProperty('rsvp');
    expect(x.waits).toEqual([
      { count: 1, text: 'join request', href: '/golf/dashboard/roster?tab=requests' },
      { count: 2, text: 'not accepted', href: '/golf/dashboard/calendar?date=2026-10-14&event=e1' },
    ]);
    expect(x.average).toEqual({ value: 72, toPar: 0 });
    expect(x.unreadInsights).toEqual({ count: 2, newestTitle: 'Insight about Eli' });
    expect(x.rosterSize).toBe(2);
    expect(x.tails).toEqual({ practice: { kind: 'when', text: 'Today' }, qualifiers: { kind: 'when', text: 'Fri' }, tournaments: { kind: 'when', text: 'Sat' } });
    expect(x).not.toHaveProperty('hubNewestAuthor');
    // The week is the coach's (names for who hasn't answered), and the average reads the roster's rounds of the last 30 days.
    expect(d.week).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ teamId: 't1', viewer: 'coach' }));
    expect(d.rounds).toHaveBeenCalledWith(expect.anything(), ['p1', 'p2'], expect.objectContaining({ since: '2026-09-14' }));
    // RND-C37: the same rounds Rounds and Stats count, a player's rounds for another team included.
    expect(vi.mocked(d.rounds!).mock.calls[0]![2]).not.toHaveProperty('teamId');
    expect(logs).toEqual([]);
  });

  it('an empty team reads as none: null, never a failure', async () => {
    const d = deps({ week: vi.fn(async () => week({ next: null, todayEvents: [], week: { days: [], agenda: [], error: false } })), insights: vi.fn(async () => null) });
    const x = await loadSectionMenuExtra(client({ golf_team_members: { data: [], error: null }, golf_team_join_requests: { count: 0, error: null } }), COACH, NOW, d);
    expect(x.nextEvent).toBeNull();
    expect(x.average).toBeNull();
    expect(x.unreadInsights).toBeNull();
    expect(x.rosterSize).toBe(0);
    expect(x.waits).toEqual([]);
    expect(x.tails).toEqual({});
    expect(d.rounds).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });

  it('no rounds at all, in 30 days or ever, is null ("No rounds yet")', async () => {
    const rounds = vi.fn(async () => ({ rounds: [], error: false }));
    const x = await loadSectionMenuExtra(client({ golf_team_members: ROSTER, golf_team_join_requests: JOINS }), COACH, NOW, deps({ rounds }));
    expect(x.average).toBeNull();
    // The window came back empty, so it looked again with no date limit before saying none.
    expect(rounds).toHaveBeenLastCalledWith(expect.anything(), ['p1', 'p2'], expect.objectContaining({ since: null }));
  });

  it('none in 30 days but older rounds: the newest ten, dated by the last one', async () => {
    const old = Array.from({ length: 12 }, (_, i) => round({ round_date: `2026-08-${String(20 - i).padStart(2, '0')}`, total_score: i < 10 ? 74 : 90, score_to_par: i < 10 ? 2 : 18 }));
    const rounds = vi.fn(async (_s: unknown, _ids: unknown, o: { since: string | null }) => ({ rounds: o.since ? [] : old, error: false }));
    const x = await loadSectionMenuExtra(client({ golf_team_members: ROSTER, golf_team_join_requests: JOINS }), COACH, NOW, deps({ rounds: rounds as never }));
    expect(x.average).toEqual({ value: 74, toPar: 2, lastOn: '2026-08-20', rounds: 10 });
  });

  it('a failed fallback read leaves the average unread, not "No rounds yet"', async () => {
    const rounds = vi.fn(async (_s: unknown, _ids: unknown, o: { since: string | null }) => ({ rounds: [], error: o.since === null }));
    const x = await loadSectionMenuExtra(client({ golf_team_members: ROSTER, golf_team_join_requests: JOINS }), COACH, NOW, deps({ rounds: rounds as never }));
    expect(x).not.toHaveProperty('average');
  });

  it('each failed read leaves only its own field unread, and is logged', async () => {
    const d = deps({
      week: vi.fn(async () => week({ next: null, todayEvents: [], week: { days: [], agenda: [], error: true } })),
      rounds: vi.fn(async () => ({ rounds: [], error: true })),
      insights: vi.fn(async () => {
        throw new Error('down');
      }),
    });
    const x = await loadSectionMenuExtra(client({ golf_team_members: ROSTER, golf_team_join_requests: { count: null, error: { message: 'x' } } }), COACH, NOW, d);
    expect(x).not.toHaveProperty('nextEvent');
    expect(x).not.toHaveProperty('tails');
    expect(x).not.toHaveProperty('waits');
    expect(x).not.toHaveProperty('average');
    expect(x).not.toHaveProperty('unreadInsights');
    expect(x.rosterSize).toBe(2);
    expect(logs).toEqual(expect.arrayContaining(['joinRequests', 'averageRounds', 'insights']));
  });

  it('a failed roster read leaves the roster and the average unread, the rest still answers', async () => {
    const d = deps();
    const x = await loadSectionMenuExtra(client({ golf_team_members: { data: null, error: { message: 'x' } }, golf_team_join_requests: JOINS }), COACH, NOW, d);
    expect(x).not.toHaveProperty('rosterSize');
    expect(x).not.toHaveProperty('average');
    expect(x.nextEvent).toMatchObject({ id: 'e1' });
    expect(x.unreadInsights).toMatchObject({ count: 2 });
    expect(logs).toContain('roster');
  });

  it('a week loader that throws is a failed read, not a crash', async () => {
    const x = await loadSectionMenuExtra(
      client({ golf_team_members: ROSTER, golf_team_join_requests: JOINS }),
      COACH,
      NOW,
      deps({
        week: vi.fn(async () => {
          throw new Error('boom');
        }),
      }),
    );
    expect(x).not.toHaveProperty('nextEvent');
    expect(x.rosterSize).toBe(2);
    expect(logs).toContain('week');
  });
});

describe('loadSectionMenuExtra: a player', () => {
  it('reads every field', async () => {
    const mine = { ...EVENT, mine: 'needed' as const, awaiting: [], replyOpen: undefined };
    const d = deps({ week: vi.fn(async () => week({ next: mine, todayEvents: [mine] })) });
    const x = await loadSectionMenuExtra(client({}), PLAYER, NOW, d);
    expect(x.nextEvent).toMatchObject({ id: 'e1', rsvp: 'pending' });
    expect(x.waits).toEqual([
      { count: 2, text: 'to accept', href: '/golf/dashboard/team-hub' },
      { count: 1, text: 'to acknowledge', href: '/golf/dashboard/team-hub' },
    ]);
    expect(x.average).toEqual({ value: 72, toPar: 0 });
    expect(x.hubNewestAuthor).toBe('Maya Lee');
    expect(x).not.toHaveProperty('rosterSize');
    expect(x).not.toHaveProperty('unreadInsights');
    expect(d.week).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ viewer: 'player', playerId: 'p1' }));
    expect(d.rounds).toHaveBeenCalledWith(expect.anything(), ['p1'], expect.objectContaining({ since: '2026-09-14' }));
  });

  it('nothing to answer and nothing new are null or empty', async () => {
    const d = deps({ week: vi.fn(async () => week({ next: null })), asks: vi.fn(async () => ({ rsvps: 0, acks: 0, tasksDue: 0 })), rounds: vi.fn(async () => ({ rounds: [], error: false })), hubAuthor: vi.fn(async () => null) });
    const x = await loadSectionMenuExtra(client({}), PLAYER, NOW, d);
    expect(x.nextEvent).toBeNull();
    expect(x.waits).toEqual([]);
    expect(x.average).toBeNull();
    expect(x.hubNewestAuthor).toBeNull();
  });

  it('failed reads stay unread', async () => {
    const d = deps({
      week: vi.fn(async () => week({ week: { days: [], agenda: [], error: true }, next: null })),
      asks: vi.fn(async () => null),
      rounds: vi.fn(async () => ({ rounds: [], error: true })),
      hubAuthor: vi.fn(async () => {
        throw new Error('x');
      }),
    });
    const x = await loadSectionMenuExtra(client({}), PLAYER, NOW, d);
    expect(x).toEqual({});
    expect(logs).toEqual(expect.arrayContaining(['averageRounds', 'hubAuthor']));
  });
});

describe('the pieces', () => {
  it("a player's answer: going is accepted, needed is not answered, anything else claims nothing", () => {
    expect(menuNextEventOf({ ...EVENT, mine: 'going' }, TZ).rsvp).toBe('accepted');
    expect(menuNextEventOf({ ...EVENT, mine: 'needed' }, TZ).rsvp).toBe('pending');
    expect(menuNextEventOf({ ...EVENT, mine: null }, TZ)).not.toHaveProperty('rsvp');
  });

  it('an event with no saved end runs an hour; a trip opens on Team Hub and says when it leaves', () => {
    expect(menuNextEventOf({ ...EVENT, endIso: null }, TZ).endsAt).toBe('2026-10-14T20:30:00.000Z');
    const trip = menuNextEventOf({ ...EVENT, id: 'trip-t1', type: 'travel', trip: { id: 't1', leaves: '2026-10-16T10:15:00Z', back: '2026-10-18' } }, TZ);
    expect(trip).toMatchObject({ kind: 'Travel', href: '/golf/dashboard/team-hub?tab=travel&trip=t1', tripFirstLeg: 'Leaves 6:15 AM' });
  });

  it('an all-day event and a trip keep their days: the bounds are the team-local days, and a trip counts down to its departure', () => {
    // A Friday trip, stored at UTC midnights, leaving 6:15 AM New York time and back Sunday.
    const trip = menuNextEventOf(
      { ...EVENT, id: 'trip-t1', type: 'travel', date: '2026-10-16', lastDate: '2026-10-18', startIso: '2026-10-16T00:00:00Z', endIso: '2026-10-18T00:00:00Z', allDay: true, rangeLabel: 'Fri, Oct 16 – Sun 18', trip: { id: 't1', leaves: '2026-10-16T10:15:00Z', back: '2026-10-18' } },
      TZ,
    );
    // Midnight Friday to midnight after Sunday in New York, never Thursday 8 PM.
    expect(trip).toMatchObject({ startsAt: '2026-10-16T04:00:00.000Z', endsAt: '2026-10-19T04:00:00.000Z', days: { first: '2026-10-16', last: '2026-10-18', label: 'Fri, Oct 16 – Sun 18', leaves: '2026-10-16T10:15:00Z' } });
    const allDay = menuNextEventOf({ ...EVENT, date: '2026-10-15', lastDate: '2026-10-15', startIso: '2026-10-15T00:00:00Z', endIso: '2026-10-15T00:00:00Z', allDay: true, rangeLabel: 'All day' }, TZ);
    expect(allDay).toMatchObject({ startsAt: '2026-10-15T04:00:00.000Z', endsAt: '2026-10-16T04:00:00.000Z', days: { first: '2026-10-15', last: '2026-10-15', label: 'All day', leaves: null } });
    expect(menuNextEventOf(EVENT, TZ)).not.toHaveProperty('days');
  });

  it("the newest post's author is read by coach id, the key the post stores", async () => {
    const eqs: Array<[string, string, unknown]> = [];
    const answers: Record<string, unknown> = {
      golf_player_notification_state: { data: { last_announcements_seen_at: null }, error: null },
      golf_announcements: { data: [{ created_by: 'c1', published_at: '2026-10-14T12:00:00Z' }], error: null },
      golf_coaches: { data: { full_name: 'Maya Lee' }, error: null },
    };
    const from = (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'is', 'not', 'order', 'limit']) q[m] = () => q;
      q.eq = (c: string, v: unknown) => (eqs.push([table, c, v]), q);
      q.maybeSingle = () => Promise.resolve(answers[table]);
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve(answers[table]).then(ok);
      return q;
    };
    await expect(SECTION_MENU_DEPS.hubAuthor({ from } as never, 't1', 'p1')).resolves.toBe('Maya Lee');
    expect(eqs).toContainEqual(['golf_coaches', 'id', 'c1']);
    expect(eqs.some(([t, c]) => t === 'golf_coaches' && c === 'user_id')).toBe(false);
  });

  it('the tails: a practice already over today says nothing', () => {
    const over = { ...EVENT, startIso: '2026-10-14T12:00:00Z', endIso: '2026-10-14T13:00:00Z' };
    expect(menuTailsOf(week({ todayEvents: [over] }), NOW)).not.toHaveProperty('practice');
    expect(menuTailsOf(week({ week: { days: [], agenda: [], error: true } }), NOW)).toBeNull();
  });

  it('the average reads the rounds a figure may read: practice and a nine posted as a bare total stay out', () => {
    const a = menuAverageOf([round({ total_score: 72, score_to_par: 0 }), round({ total_score: 75, score_to_par: 3 }), round({ round_type: 'practice', total_score: 90, score_to_par: 18 }), round({ total_score: 37, score_to_par: 1, holes_played: 9 })]);
    expect(a!.value).toBeCloseTo(73.5);
    expect(a!.toPar).toBeCloseTo(1.5);
    expect(menuAverageOf([round({ score_to_par: null })])).toEqual({ value: 72, toPar: null });
    expect(menuAverageOf([round({ round_type: 'practice' })])).toBeNull();
  });

  it('insights: unread CoachHelm receipts whose insight is still visible, newest first', () => {
    const row = (id: string, insight: string | null, title = `T${id}`, type = 'dev_plan_assigned') => ({ id, type, title, created_at: null, data: insight ? { coachhelm_category: 'insight', insightId: insight } : { coachhelm_category: 'insight' } });
    expect(unreadInsightsOf([row('1', 'i1', 'Insight about Eli'), row('2', 'i2'), row('3', null)], new Set(['i1']))).toEqual({ count: 2, newestTitle: 'Insight about Eli' });
    expect(unreadInsightsOf([row('1', 'i1')], new Set())).toBeNull();
    expect(unreadInsightsOf([{ id: '9', type: 'message', title: 'Hi', created_at: null, data: {} }], new Set())).toBeNull();
  });
});

describe('the marks (more detail, 1 Jan 2027)', () => {
  it('the week carries each day’s count and its competition', () => {
    const days = menuWeekOf(week(), NOW);
    expect(days).toHaveLength(7);
    expect(days[2]).toEqual({ date: '2026-10-14', weekday: 'Wed', day: 14, today: true, events: 0, mark: null });
    expect(days[5]?.mark).toBe('tournament');
    // Today once everything on it has finished.
    const busy = week({ todayEvents: [{ ...EVENT, startIso: '2026-10-14T12:00:00Z', endIso: '2026-10-14T13:00:00Z' }] });
    busy.week.days[2] = { ...busy.week.days[2]!, eventCount: 1 };
    expect(menuWeekOf(busy, NOW)[2]).toMatchObject({ events: 1, over: true });
    expect(menuWeekOf({ ...busy, todayEvents: [{ ...EVENT, endIso: '2026-10-14T23:59:00Z' }] }, NOW)[2]).not.toHaveProperty('over');
  });

  it('the scoring line is one point a day, oldest first, over the rounds the average counts', () => {
    const rounds = [round({ round_date: '2026-10-12', total_score: 74 }), round({ round_date: '2026-10-10', total_score: 70 }), round({ round_date: '2026-10-10', total_score: 72 }), round({ round_date: '2026-10-11', round_type: 'practice', total_score: 60 })];
    expect(menuScoresOf(rounds)).toEqual([{ day: '2026-10-10', value: 71 }, { day: '2026-10-12', value: 74 }]);
  });

  it('an event says accepted of asked to a coach only when the week knows both', () => {
    expect(menuNextEventOf({ ...EVENT, inviteeIds: ['p1', 'p2', 'p3'] }, TZ).replies).toEqual({ going: 1, invited: 3 });
    expect(menuNextEventOf({ ...EVENT, going: null }, TZ).replies).toBeUndefined();
  });
});

describe('loadPlayerFigures: the search’s top hit', () => {
  const deps = (rounds: ChRound[], error = false) => ({ rounds: vi.fn(async () => ({ rounds, error })) as unknown as SectionMenuDeps['rounds'] });
  const db = (answer: unknown) => client({ golf_team_members: answer }) as unknown as Parameters<typeof loadPlayerFigures>[0];

  it('a player on the team: their average, their line and their last round', async () => {
    const f = await loadPlayerFigures(db({ data: [{ player_id: 'p1' }], error: null }), 't1', 'p1', deps([round({ round_date: '2026-10-12', total_score: 74, score_to_par: 2, course_name: 'Pine' }), round({ total_score: 70, score_to_par: -2 })]));
    expect(f).toEqual({ average: { value: 72, rounds: 2 }, scores: [{ day: '2026-10-10', value: 70 }, { day: '2026-10-12', value: 74 }], last: { score: 74, toPar: 2, day: '2026-10-12', course: 'Pine' } });
  });

  it('a player who isn’t on the coach’s team gets nothing, and their rounds are never read', async () => {
    const d = deps([round({})]);
    expect(await loadPlayerFigures(db({ data: [], error: null }), 't1', 'p9', d)).toBeNull();
    expect(d.rounds).not.toHaveBeenCalled();
  });

  it('failed rounds are no figures, not "No rounds yet"; none at all is', async () => {
    const on = { data: [{ player_id: 'p1' }], error: null };
    expect(await loadPlayerFigures(db(on), 't1', 'p1', deps([], true))).toBeNull();
    expect(await loadPlayerFigures(db(on), 't1', 'p1', deps([]))).toEqual({ average: null, scores: [], last: null });
  });

  it('says the average their page opens on: nine-hole and practice rounds stay out, and only-practice still has a last round', async () => {
    const on = { data: [{ player_id: 'p1' }], error: null };
    const nine = round({ round_date: '2026-10-13', total_score: 41, score_to_par: 5, holes_played: 9, course_name: 'Pine' });
    const f = await loadPlayerFigures(db(on), 't1', 'p1', deps([nine, round({ total_score: 75, score_to_par: 3 })]));
    expect(f).toMatchObject({ average: { value: 75, rounds: 1 }, last: { score: 41, holes: 9 } });
    const only = await loadPlayerFigures(db(on), 't1', 'p1', deps([round({ round_type: 'practice', total_score: 80, score_to_par: 8 })]));
    expect(only).toMatchObject({ average: null, scores: [], last: { score: 80 } });
  });
});
