import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

/** MSG-C16: the people list holds this team's coaches, not every coach the school employs. */
const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db.client }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/golf/player-profiles', () => ({ readGolfPlayerProfiles: async () => ({ data: [], error: null }) }));

import { loadMessagesDirectory } from '../messages';

const COACHES = [
  { id: 'c-men', user_id: 'u-men', full_name: 'Maya Reyes', title: 'Head Coach', organization_id: 'school' },
  { id: 'c-asst', user_id: 'u-asst', full_name: 'Theo Park', title: null, organization_id: 'school' },
  { id: 'c-women', user_id: 'u-women', full_name: 'Ana Diaz', title: 'Head Coach', organization_id: 'school' },
];
const load = (staff: Array<{ team_id: string; coach_id: string }>) => {
  db.client = createFakeSupabase({
    user: { id: 'u-player' },
    tables: {
      golf_teams: [{ id: 'men', name: 'Men', organization_id: 'school' }, { id: 'women', name: 'Women', organization_id: 'school' }],
      golf_team_settings: [],
      golf_team_members: [],
      golf_team_coach_staff: staff,
      golf_coaches: COACHES,
    },
  });
  return loadMessagesDirectory({ role: 'player', teamId: 'men', viewerUserId: 'u-player', viewerName: 'Eli', viewerPlayerId: 'p1' });
};

beforeEach(() => vi.clearAllMocks());

describe('the people a team can message', () => {
  it("leaves out the coach of the school's other team, and can still name them as an announcement's signer", async () => {
    const res = await load([{ team_id: 'men', coach_id: 'c-men' }, { team_id: 'men', coach_id: 'c-asst' }, { team_id: 'women', coach_id: 'c-women' }]);
    expect(res.directory.map((p) => p.name)).toEqual(['Maya Reyes', 'Theo Park']);
    expect(res.signers?.['c-women']?.name).toBe('Ana Diaz');
    expect(res.directoryError).toBe(false);
  });

  it("a team with no staff rows lists the program's coaches, so a player can always reach one", async () => {
    const res = await load([{ team_id: 'women', coach_id: 'c-women' }]);
    expect(res.directory).toHaveLength(3);
  });
});
