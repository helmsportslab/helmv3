import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

const log = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: log }));

import { whoLeftTeam } from '../who-left-team';

const team = (organization_id: string | null = 'school') =>
  createFakeSupabase({
    tables: {
      golf_teams: [{ id: 'team-1', organization_id }],
      golf_team_members: [
        { team_id: 'team-1', status: 'active', player: { user_id: 'player' } },
        { team_id: 'team-1', status: 'inactive', player: { user_id: 'gone' } },
      ],
      golf_team_coach_staff: [{ team_id: 'team-1', coach: { user_id: 'staff-coach' } }],
      golf_coaches: [
        { user_id: 'program-coach', organization_id: 'school' },
        { user_id: 'other-school-coach', organization_id: 'other-school' },
      ],
    },
  });
const everyone = ['player', 'gone', 'staff-coach', 'program-coach', 'other-school-coach'];

describe('whoLeftTeam', () => {
  beforeEach(() => vi.clearAllMocks());

  it("counts a coach of the team's program as still here with no staff row, and another school's coach as gone", async () => {
    expect(await whoLeftTeam(team(), 'team-1', everyone, 'player')).toEqual(new Set(['gone', 'other-school-coach']));
  });

  it('answers when the one asking is a program coach with no staff row', async () => {
    expect(await whoLeftTeam(team(), 'team-1', ['gone', 'player'], 'program-coach')).toEqual(new Set(['gone']));
  });

  it('has no program coaches for a team with no program', async () => {
    expect(await whoLeftTeam(team(null), 'team-1', everyone, 'player')).toEqual(new Set(['gone', 'program-coach', 'other-school-coach']));
  });

  it.each(['golf_teams', 'golf_coaches', 'golf_team_members', 'golf_team_coach_staff'])("can't say when %s could not be read", async (table) => {
    const db = team();
    const answer = Promise.resolve({ data: null, error: { message: 'down' } });
    const failed = { select: () => ({ eq: () => Object.assign(answer, { eq: () => answer }) }) };
    const broken = { from: (name: string) => (name === table ? failed : db.from(name)) };
    expect(await whoLeftTeam(broken, 'team-1', everyone, 'player')).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
