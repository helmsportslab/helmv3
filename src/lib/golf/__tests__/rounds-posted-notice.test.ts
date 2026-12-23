import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

const logServerError = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));

import { postedNoticeId, postedNoticeWords, recordRoundPosted } from '../rounds-posted-notice';

/**
 * SET-C4 (login-05): a player posted a round and a coach who had never opened Settings heard nothing, because the push is
 * a switch that starts off. Each coach now has one bell line a day for the team's rounds.
 */
const NOW = new Date('2027-03-10T20:00:00Z'); // 4 PM in New York
type Row = Record<string, unknown>;

const round = (id: string, over: Row = {}): Row => ({
  id, team_id: 't1', status: 'completed', is_test: false, total_score: 74, holes_played: 18, course_name: 'Fixture Links', created_at: '2027-03-10T15:00:00Z', ...over,
});

function world(rounds: Row[], over: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    golf_teams: [{ id: 't1', name: 'Fixture Golf', timezone: 'America/New_York' }],
    golf_team_coach_staff: [
      { team_id: 't1', coach: { user_id: 'coach-a' } },
      { team_id: 't1', coach: { user_id: 'coach-b' } },
      { team_id: 't2', coach: { user_id: 'coach-z' } },
    ],
    users: [{ id: 'coach-a', notification_preferences: null }, { id: 'coach-b', notification_preferences: { push_events: false } }],
    golf_rounds: rounds,
    notifications: [],
    ...over,
  };
  const admin = createFakeSupabase({ tables }) as unknown as Parameters<typeof recordRoundPosted>[0];
  const post = (roundId: string, now = NOW) => recordRoundPosted(admin, { teamId: 't1', roundId, playerName: 'Avery Lee', now });
  return { tables, post };
}
const lines = (t: Record<string, Row[]>) => t.notifications!;

beforeEach(() => logServerError.mockClear());

describe('one bell line a day for finished rounds', () => {
  it('names the player and the score when there is one round, and opens that round', async () => {
    const { tables, post } = world([round('r1')]);
    await post('r1');
    expect(lines(tables).map((l) => l.user_id)).toEqual(['coach-a', 'coach-b']);
    expect(lines(tables)[0]).toMatchObject({
      title: '1 round posted Wednesday, Mar 10', body: 'Avery Lee shot 74 at Fixture Links', action_url: '/golf/dashboard/rounds/r1', read: false,
    });
  });

  it('leaves one unread line per coach that says 2 after two rounds, even when the first was read', async () => {
    const { tables, post } = world([round('r1')]);
    await post('r1');
    for (const l of lines(tables)) Object.assign(l, { read: true, read_at: '2027-03-10T20:05:00Z' });
    tables.golf_rounds!.push(round('r2', { total_score: 71 }));
    await post('r2');
    expect(lines(tables)).toHaveLength(2);
    for (const l of lines(tables)) {
      expect(l).toMatchObject({ title: '2 rounds posted Wednesday, Mar 10', body: 'Low 71', action_url: '/golf/dashboard/rounds', read: false, read_at: null });
    }
  });

  it('counts a round started yesterday and finished today, and keeps it when the next one comes in', async () => {
    const { tables, post } = world([round('old', { created_at: '2027-03-09T22:00:00Z' }), round('last-week', { created_at: '2027-03-03T22:00:00Z' })]);
    await post('old');
    expect(lines(tables)[0]!.title).toBe('1 round posted Wednesday, Mar 10');
    tables.golf_rounds!.push(round('r2'));
    await post('r2');
    expect(lines(tables)[0]!.title).toBe('2 rounds posted Wednesday, Mar 10');
  });

  it("starts the day at midnight on the team's clock and starts a new line the next day", async () => {
    // 11 PM on the 9th and 1 AM on the 10th in New York.
    const { tables, post } = world([round('late', { created_at: '2027-03-10T04:00:00Z' }), round('early', { created_at: '2027-03-10T06:00:00Z' })]);
    await post('early');
    expect(lines(tables)[0]!.title).toBe('1 round posted Wednesday, Mar 10');
    tables.golf_rounds!.push(round('next', { created_at: '2027-03-11T15:00:00Z' }));
    await post('next', new Date('2027-03-11T20:00:00Z'));
    expect(lines(tables)).toHaveLength(4);
  });

  it('writes nothing for a coach in quiet mode, a test round, or another team', async () => {
    const quiet = world([round('r1')], { users: [{ id: 'coach-a', notification_preferences: { quiet_mode: true } }, { id: 'coach-b', notification_preferences: null }] });
    await quiet.post('r1');
    expect(lines(quiet.tables).map((l) => l.user_id)).toEqual(['coach-b']);
    const practice = world([round('r1', { is_test: true })]);
    await practice.post('r1');
    expect(lines(practice.tables)).toEqual([]);
    const other = world([round('r1', { team_id: 't2' })]);
    await other.post('r1');
    expect(lines(other.tables)).toEqual([]);
  });

  it('logs a failed read and never throws, so the saved round is not affected', async () => {
    const { tables, post } = world([round('r1')], { golf_teams: [] });
    await expect(post('r1')).resolves.toBeUndefined();
    expect(lines(tables)).toEqual([]);
    expect(logServerError).toHaveBeenCalledTimes(1);
  });
});

describe('the words and the id', () => {
  const r = (over: Row) => ({ id: 'x', total_score: 74, holes_played: 18, course_name: null, ...over }) as Parameters<typeof postedNoticeWords>[1][number];

  it('says a nine is a nine, and never lets one be the low', () => {
    expect(postedNoticeWords('2027-03-10', [r({ total_score: 37, holes_played: 9 })], 'Avery Lee').body).toBe('Avery Lee shot 37 for 9 holes');
    expect(postedNoticeWords('2027-03-10', [r({ total_score: 37, holes_played: 9 }), r({ total_score: 72 })], 'Avery Lee').body).toBe('Low 72');
    expect(postedNoticeWords('2027-03-10', [r({ holes_played: 9 }), r({ holes_played: 9 })], 'Avery Lee').body).toBeNull();
  });

  it('is the same id for the same coach, team and day, and a real uuid', () => {
    const id = postedNoticeId('coach-a', 't1', '2027-03-10');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(postedNoticeId('coach-a', 't1', '2027-03-10')).toBe(id);
    expect(new Set([id, postedNoticeId('coach-b', 't1', '2027-03-10'), postedNoticeId('coach-a', 't2', '2027-03-10'), postedNoticeId('coach-a', 't1', '2027-03-11')]).size).toBe(4);
  });
});
