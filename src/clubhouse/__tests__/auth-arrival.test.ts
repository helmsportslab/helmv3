import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChHomeEvent } from '../data/home';
import { changeWords, dayWords, shapeNext, shapeRound, shapeWeek } from '../data/arrival-shape';

/** What the welcome shows beside the greeting: the next team event, a player's last round, a coach's last seven days. */

const event = (over: Partial<ChHomeEvent> = {}): ChHomeEvent => ({ id: 'e1', title: 'Short game', type: 'practice', date: '2026-10-15', startIso: '2026-10-15T19:30:00Z', endIso: null, allDay: false, startLabel: '3:30 PM', rangeLabel: '3:30 PM', location: 'Range', invitees: null, going: null, conflict: false, ...over }) as ChHomeEvent;
const week = (over: object = {}) => ({ today: '2026-10-14', week: { error: false }, next: null, after: null, afterError: false, ...over });
const round = (id: string, toPar: number | null, holes = 18) => ({ id, score: 72 + (toPar ?? 0), toPar, holes, course: 'Pine', date: '2026-10-11' });

describe('the next team event', () => {
  it('says the day, the time and the place, and opens that event', () => {
    expect(shapeNext(week({ next: event({ mine: 'needed' }) }))).toEqual({ status: 'event', id: 'e1', title: 'Short game', kind: 'Practice', date: '2026-10-15', when: 'Tomorrow', time: '3:30 PM', place: 'Range', reply: 'needed', href: '/golf/dashboard/calendar?date=2026-10-15&event=e1' });
  });
  it('looks past this week when nothing is left in it', () => {
    expect(shapeNext(week({ after: event({ date: '2026-10-24' }) }))).toMatchObject({ status: 'event', when: 'Sat, Oct 24' });
  });
  it('a longer event that began earlier is under way, on today’s leaf, with no start time', () => {
    expect(shapeNext(week({ next: event({ date: '2026-10-12', allDay: true }) }))).toMatchObject({ when: 'Under way', date: '2026-10-14', time: null });
  });
  it('an all-day event has no clock, and a trip opens Team Hub', () => {
    expect(shapeNext(week({ next: event({ allDay: true, trip: { id: 't', leaves: null, back: '2026-10-17' } as never }) }))).toMatchObject({ time: null, href: '/golf/dashboard/team-hub?tab=travel&trip=t' });
  });
  it('nothing ahead is only said when everything loaded', () => {
    expect(shapeNext(week())).toEqual({ status: 'none' });
    expect(shapeNext(week({ afterError: true }))).toEqual({ status: 'failed' });
    expect(shapeNext(week({ week: { error: true } }))).toEqual({ status: 'failed' });
    expect(shapeNext(null)).toEqual({ status: 'failed' });
  });
  it('a weekday alone is only ever inside the next six days', () => {
    expect(dayWords('2026-10-20', '2026-10-14')).toBe('Tuesday');
    expect(dayWords('2026-10-21', '2026-10-14')).toBe('Wed, Oct 21');
  });
});

describe('a player’s last round', () => {
  it('compares to par with the one before of the same length', () => {
    expect(shapeRound([round('a', 2), round('n', -3, 9), round('b', 5)])).toMatchObject({ status: 'round', score: 74, day: 'Sun, Oct 11', change: -3, href: '/golf/dashboard/rounds/a' });
  });
  it('claims no change with nothing to compare', () => {
    expect(shapeRound([round('a', 2)])).toMatchObject({ change: null });
    expect(shapeRound([round('a', null), round('b', 1)])).toMatchObject({ change: null });
  });
  it('tells no rounds from a failed read', () => {
    expect(shapeRound([])).toEqual({ status: 'none' });
    expect(shapeRound(null)).toEqual({ status: 'failed' });
  });
  it('words', () => {
    expect(changeWords(-1, 18)).toBe('1 better to par than your last 18 holes');
    expect(changeWords(4, 9)).toBe('4 worse to par than your last 9 holes');
    expect(changeWords(0, 18)).toBe('Level to par with your last 18 holes');
    expect(changeWords(null, 18)).toBeNull();
  });
});

describe('a coach’s last seven days', () => {
  it('counts rounds by day and who posted, today last, and leaves out anything outside the seven', () => {
    const w = shapeWeek([{ player_id: 'a', round_date: '2026-10-14' }, { player_id: 'a', round_date: '2026-10-08' }, { player_id: 'b', round_date: '2026-10-08T00:00:00' }, { player_id: 'c', round_date: '2026-10-07' }], 8, '2026-10-14');
    expect(w).toMatchObject({ status: 'week', rounds: 3, posted: 2, roster: 8 });
    expect(w.status === 'week' && w.days.map((d) => d.rounds)).toEqual([2, 0, 0, 0, 0, 0, 1]);
    expect(w.status === 'week' && w.days.at(-1)).toMatchObject({ today: true, letter: 'W' });
  });
  it('is failed, not zero, when the rounds or the roster did not load', () => {
    expect(shapeWeek(null, 8, '2026-10-14')).toEqual({ status: 'failed' });
    expect(shapeWeek([], null, '2026-10-14')).toEqual({ status: 'failed' });
  });
});

const src = vi.hoisted(() => ({
  session: vi.fn(),
  team: vi.fn(),
  week: vi.fn(),
  members: vi.fn(),
  rounds: { data: [] as unknown[] | null, error: null as unknown },
  asked: [] as Array<[string, unknown[]]>,
  log: vi.fn(),
}));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: src.session }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: src.team }));
vi.mock('../data/home', () => ({ loadHomeWeek: src.week }));
vi.mock('../data/home-clock', () => ({ homeClock: async () => ({ tz: 'America/New_York', day: '2026-10-14' }) }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ readActiveTeamMembersForRequest: src.members }));
vi.mock('../lib/track-server', () => ({ chLogServer: src.log }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(src.rounds).then(ok) };
      for (const k of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'limit', 'range', 'not']) q[k] = (...a: unknown[]) => (src.asked.push([`${table}.${k}`, a]), q);
      return q;
    },
  }),
}));
import { loadArrival } from '../data/arrival';
import { getFirstUp } from '../data/first-up';

describe('loadArrival', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    src.asked = [];
    src.rounds = { data: [], error: null };
    src.session.mockResolvedValue({ userId: 'u', role: 'player' });
    src.team.mockResolvedValue({ role: 'player', teamId: 't', playerId: 'p' });
    src.week.mockResolvedValue(week());
    src.members.mockResolvedValue({ data: [{ player_id: 'a' }, { player_id: 'b' }, { player_id: 'x', player: { is_test: true } }], error: null });
  });
  it('a player: only their own rounds are asked for, and the week is read as a player', async () => {
    expect(await loadArrival()).toEqual({ role: 'player', next: { status: 'none' }, round: { status: 'none' } });
    expect(src.asked).toContainEqual(['golf_rounds.eq', ['player_id', 'p']]);
    expect(src.week).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ teamId: 't', viewer: 'player', playerId: 'p' }));
  });
  it('a coach: the team’s active players, and the week as a coach', async () => {
    src.team.mockResolvedValue({ role: 'coach', teamId: 't', coachId: 'c' });
    // The second is finished with no score: Rounds, which the card opens, doesn't count it either.
    src.rounds = { data: [{ id: '1', player_id: 'a', round_date: '2026-10-14', total_score: 72 }, { id: '2', player_id: 'b', round_date: '2026-10-14', total_score: null }], error: null };
    expect(await loadArrival()).toMatchObject({ role: 'coach', week: { status: 'week', rounds: 1, posted: 1, roster: 2 } });
    expect(src.asked).toContainEqual(['golf_rounds.in', ['player_id', ['a', 'b']]]);
  });
  it('two rounds in a day: the one posted later is the last', async () => {
    await loadArrival();
    const orders = src.asked.filter(([what]: [string, unknown[]]) => what === 'golf_rounds.order').map(([, a]: [string, unknown[]]) => a[0]);
    expect(orders).toEqual(['round_date', 'created_at', 'id']);
  });
  it('CH-15307 finished rounds with no score are never called no rounds', async () => {
    src.rounds = { data: [{ id: '1', round_date: '2026-10-14', total_score: null, holes_played: 18 }], error: null };
    expect(await loadArrival()).toMatchObject({ round: { status: 'unscored' } });
  });
  it('one failed read leaves the other standing, and is logged', async () => {
    src.rounds = { data: null, error: { message: 'boom' } };
    expect(await loadArrival()).toMatchObject({ next: { status: 'none' }, round: { status: 'failed' } });
    src.rounds = { data: [], error: null };
    src.week.mockRejectedValue(new Error('boom'));
    expect(await loadArrival()).toMatchObject({ next: { status: 'failed' }, round: { status: 'none' } });
    expect(src.log).toHaveBeenCalledTimes(2);
  });
  it('the end of sign-up asks for the next event alone: no rounds, nothing sent from the browser, null with no team, failed when it did not load', async () => {
    expect(getFirstUp).toHaveLength(0);
    expect(await getFirstUp()).toEqual({ status: 'none' });
    expect(src.asked).toEqual([]);
    expect(src.week).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ teamId: 't', viewer: 'player', playerId: 'p' }));
    src.week.mockRejectedValue(new Error('boom'));
    expect(await getFirstUp()).toEqual({ status: 'failed' });
    src.session.mockResolvedValue(null);
    expect(await getFirstUp()).toBeNull();
  });
  it('someone with no team, or whose team did not load, gets the greeting alone; it never throws', async () => {
    src.team.mockResolvedValue(null);
    expect(await loadArrival()).toBeNull();
    src.team.mockRejectedValue(new Error('boom'));
    expect(await loadArrival()).toBeNull();
    src.session.mockResolvedValue(null);
    expect(await loadArrival()).toBeNull();
  });
});
