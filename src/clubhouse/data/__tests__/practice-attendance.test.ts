import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * practice-49: attendance was taken and shown nowhere. The Roster now says how many practices a player came to this season, of those
 * their attendance was marked at, and the days they missed. A practice nobody took attendance at is not counted.
 */

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/teams', () => ({ getTeamJoinRequests: vi.fn(async () => ({ success: true, data: [] })) }));

import { chLogServer } from '../../lib/track-server';
import { loadRoster } from '../roster';

const member = (id: string, first: string) => ({ status: 'active', jersey_number: null, joined_at: null, availability: null, availability_updated_at: null, player: { id, first_name: first, last_name: 'Test', graduation_year: null, hometown: null, state: null, high_school_name: null, handicap: null, handicap_index: null } });
let n = 0;
const mark = (player_id: string, start_time: string, attendance_status: string | null, over: Record<string, unknown> = {}) => ({ id: `m${++n}`, player_id, attendance_status, checked_in: attendance_status === 'present' || attendance_status === 'late', checked_in_at: null, event: { start_time }, ...over });
const day = (i: number) => new Date(Date.UTC(2026, 8, 1 + i, 20)).toISOString();

const team = (attendance: unknown) => {
  tables.current = {
    golf_teams: { data: { name: 'Varsity', join_code: 'X', gender: 'men', timezone: 'America/New_York' } },
    golf_team_members: { data: [member('ada', 'Ada'), member('bo', 'Bo')] },
    golf_rounds: { data: [] },
    golf_player_focus_areas: { data: [] },
    golf_goals: { data: [] },
    golf_coach_player_intent: { data: [] },
    golf_event_attendance: attendance as import('../../__tests__/supabase-fake').ChFakeTables[string],
  };
  return loadRoster({ teamId: 't1', coachId: 'c1' });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-01T15:00:00Z') });
  vi.mocked(chLogServer).mockClear();
});
afterEach(() => vi.useRealTimers());

describe('Practices a player came to this season', () => {
  it('20 marked, 2 absent: 18 of 20 and the two days, oldest first', async () => {
    const rows = Array.from({ length: 20 }, (_, i) => mark('ada', day(i), i === 9 || i === 3 ? 'no_show' : i === 5 ? 'late' : 'present')).reverse();
    const data = await team({
      data: [
        ...rows,
        // No attendance taken at these two: a reply to the invitation is not a mark.
        mark('ada', day(25), null),
        mark('bo', day(25), null),
        // Last season's, by the team's own 1 August: late on 31 July in New York.
        mark('ada', '2026-08-01T02:00:00Z', 'no_show'),
      ],
    });
    const of = (id: string) => data.players.find((p) => p.id === id)!.practices;
    expect(of('ada')).toEqual({ taken: 20, attended: 18, missed: ['Sep 4', 'Sep 10'] });
    expect(of('bo')).toEqual({ taken: 0, attended: 0, missed: [] });
  });

  it('asks for this team’s practices only, not cancelled and not still to come', async () => {
    let asked: Array<[string, unknown[]]> = [];
    await team((filters: Array<[string, unknown[]]>) => {
      asked = filters;
      return { data: [] };
    });
    expect(asked).toEqual(
      expect.arrayContaining([
        ['eq', ['event.team_id', 't1']],
        ['eq', ['event.event_type', 'practice']],
        ['is', ['event.cancelled_at', null]],
        ['lte', ['event.start_time', '2026-11-01T15:00:00.000Z']],
      ]),
    );
  });

  it('a failed read says so, and the rest of the roster still opens', async () => {
    const data = await team({ data: null, error: { message: 'down' } });
    expect(data.players.map((p) => p.practices)).toEqual([null, null]);
    expect(chLogServer).toHaveBeenCalledWith('roster', 'practiceAttendance', expect.anything(), 'teams');
  });
});
