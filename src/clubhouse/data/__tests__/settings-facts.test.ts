import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The facts under Settings' lead cards: each role's own, counted by the rules the jobs and the engine use, one failure at a time. */
vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: log }));
const terms = vi.hoisted(() => ({ current: { kind: 'ok', value: [] } as unknown }));
vi.mock('../class-day-read', () => ({ readTeamTerms: async () => terms.current }));

const engine = vi.hoisted(() => ({ coachId: 'c1' }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));
vi.mock('@/lib/coachhelm/engine-owner', () => ({ resolveEngineOwner: async () => ({ kind: 'ok', teamId: 't1', coachId: engine.coachId }) }));
vi.mock('@/lib/golf/player-signal-settings', () => ({ getPlayerSignalSettings: async () => ({ minRoundsForSignal: 6, patternLookbackDays: 120 }) }));

import { evalServer, type EvalDb, type Row } from '../../__tests__/supabase-eval-fake';
import { loadSettingsFacts } from '../settings-facts';

const NOW = Date.parse('2027-01-05T12:00:00Z');
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString();
const member = (id: string, joined: string | null, status = 'active'): Row => ({ id: `m-${id}`, team_id: 't1', player_id: id, joined_at: joined, status });
const round = (id: string, player: string, daysAgo: number, over: Row = {}): Row => ({ id, player_id: player, round_date: day(-daysAgo).slice(0, 10), total_score: 74, front_nine: 37, back_nine: 37, holes_played: 18, total_putts: 31, is_test: false, status: 'completed', ...over });
const event = (id: string, start: string, over: Row = {}): Row => ({ id, team_id: 't1', title: id, start_time: start, all_day: false, cancelled_at: null, status: 'scheduled', event_type: 'practice', requires_rsvp: true, ...over });

const db: { current: EvalDb | null } = { current: null };
const user = Promise.resolve({ data: { user: { created_at: day(-100), email_confirmed_at: day(-99), last_sign_in_at: day(-1) } } });
const load = async (role: 'coach' | 'player', teamId: string | null = 't1', break_: string | null = null) => {
  const supabase = await evalServer(db).createClient();
  const real = supabase.from.bind(supabase);
  if (break_)
    (supabase as { from: unknown }).from = (t: string) => {
      if (t === break_) throw new Error(`${t} is down`);
      return real(t);
    };
  return loadSettingsFacts(supabase as never, { role, userId: 'u1', coachId: role === 'coach' ? 'c1' : null, teamId }, user);
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  log.mockClear();
  engine.coachId = 'c1';
  terms.current = { kind: 'ok', value: [{ examsEnd: '2027-05-07' }] };
  db.current = {
    tables: {
      golf_coaches: [{ id: 'c0', full_name: 'Maya Reyes' }, { id: 'c1', full_name: 'Dan Whitfield' }],
      golf_players: [
        { id: 'p1', first_name: 'Ann', last_name: 'Lee' },
        { id: 'p2', first_name: 'Bea', last_name: null },
        // A test account: on no count, and never the latest to join.
        { id: 'demo', first_name: 'Test', last_name: 'Account', is_test: true },
      ],
      golf_team_members: [member('p1', day(-30)), member('p2', day(-3)), member('p3', day(-1), 'removed'), member('demo', day(-1))],
      golf_rounds: [round('r1', 'p1', 2), round('r2', 'p1', 40), round('r3', 'p1', 5, { is_test: true }), round('r4', 'p1', 6, { status: 'in_progress' }), round('r5', 'p2', 500)],
      golf_events: [event('past', day(-1)), event('class', day(0.1), { event_type: 'class' }), event('cancelled', day(0.2), { cancelled_at: day(-1) }), event('optional', day(0.5), { requires_rsvp: false }), event('asks', day(1)), event('later', day(2))],
      golf_event_attendance: [
        { id: 'a1', event_id: 'asks', player_id: 'p1', status: 'accepted' },
        { id: 'a2', event_id: 'asks', player_id: 'p2', status: 'pending' },
        { id: 'a3', event_id: 'asks', player_id: 'p3', status: 'pending' },
      ],
      notifications: [{ id: 'n1', user_id: 'u1', type: 'x', data: null, created_at: day(-1) }, { id: 'n2', user_id: 'u2', type: 'x', data: null, created_at: day(-1) }],
      golf_calendar_notifications: [{ id: 'c1', user_id: 'u1', notification_type: 'event_reminder', created_at: day(-10) }],
      device_tokens: [{ id: 'd1', user_id: 'u1', device_name: ' ', platform: 'ios', last_push_at: null, active: true }, { id: 'd2', user_id: 'u1', device_name: 'Old', platform: 'ios', last_push_at: null, active: false }],
      golf_team_settings: [{ id: 's1', team_id: 't1', course_latitude: null }],
    },
  };
});

describe('a coach', () => {
  it('gets the active roster, with who came last', async () => {
    const f = await load('coach');
    expect(f.roster).toEqual({ value: { players: 2, latest: { name: 'Bea', at: day(-3) } }, error: false });
  });

  it('gets only the rounds the engine counts, a year back at most', async () => {
    const f = await load('coach');
    expect(f.rounds!.value!.players).toEqual([{ id: 'p1', name: 'Ann Lee', days: [2, 40] }, { id: 'p2', name: 'Bea', days: [] }]);
  });

  it('is told whose settings CoachHelm runs on when they are not their own', async () => {
    expect((await load('coach')).rounds!.value!.runsOn).toBeNull();
    engine.coachId = 'c0';
    expect((await load('coach')).rounds!.value!.runsOn).toEqual({ name: 'Maya Reyes', minRounds: 6, lookbackDays: 120 });
  });

  it('gets the next event that asks for an answer, and whom its reminder reaches', async () => {
    const f = await load('coach');
    expect(f.reminder!.value).toMatchObject({ id: 'asks', reminded: 2, waiting: 1 });
    // Preferences shows the next event of any kind, never a class or a cancelled one.
    expect(f.next!.value).toMatchObject({ id: 'optional' });
  });

  it('leaves out a player who declined', async () => {
    db.current!.tables.golf_event_attendance![1]!.status = 'declined';
    expect((await load('coach')).reminder!.value).toMatchObject({ reminded: 1, waiting: 0 });
  });

  it('knows a term that has ended is no longer set', async () => {
    expect((await load('coach')).setUp!.value).toEqual({ term: true, course: false });
    terms.current = { kind: 'ok', value: [{ examsEnd: '2026-12-18' }] };
    expect((await load('coach')).setUp!.value!.term).toBe(false);
  });

  it('one read down takes its own card with it and nothing else', async () => {
    const f = await load('coach', 't1', 'golf_rounds');
    expect(f.rounds).toEqual({ value: null, error: true });
    expect(f.roster!.error).toBe(false);
    expect(f.inbox.error).toBe(false);
    expect(log).toHaveBeenCalledWith('settings', 'facts.rounds', expect.any(Error), 'coachhelm_ai');
  });

  it('a roster that can’t be read is said by every fact that counts it', async () => {
    const f = await load('coach', 't1', 'golf_team_members');
    expect([f.roster!.error, f.rounds!.error, f.reminder!.error]).toEqual([true, true, true]);
    expect(f.setUp!.error).toBe(false);
  });

  it('with no team has only their own facts', async () => {
    const f = await load('coach', null);
    expect(f.next).toBeNull();
    expect(f).not.toHaveProperty('roster');
  });
});

describe('a player', () => {
  it('never gets a teammate’s rounds, the roster or who has answered', async () => {
    const f = await load('player');
    for (const k of ['roster', 'rounds', 'reminder', 'setUp']) expect(f).not.toHaveProperty(k);
    expect(f.next!.value).toMatchObject({ id: 'optional' });
  });

  it('gets their own notices and phones', async () => {
    const f = await load('player');
    expect(f.inbox.value!.total).toBe(2);
    expect(f.phones.value).toEqual([{ id: 'd1', name: 'iPhone', lastPushAt: null }]);
    expect(f.account).toEqual({ since: day(-100), confirmed: true, lastSignIn: day(-1) });
  });
});
