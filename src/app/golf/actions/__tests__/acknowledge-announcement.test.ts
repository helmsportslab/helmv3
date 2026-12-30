/**
 * acknowledgeAnnouncement counts a player's Got it only for the words that were on their screen. A page read before the
 * coach's edit still shows the old words; its tap used to be saved as a sign off of the new ones.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';
import { ANNOUNCEMENT_CHANGED, announcementVersion } from '@/lib/golf/announcement-version';

let fake: FakeSupabase;

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
}));

import { acknowledgeAnnouncement } from '../communication';

const OLD = { title: 'Bus time', body: 'The bus leaves at 6:15.' };
const NEW = { title: 'Bus time', body: 'The bus leaves at 5:45.' };

const saved = async () => (await fake.from('golf_announcement_acknowledgements').select('*')).data as Array<Record<string, unknown>>;

beforeEach(() => {
  vi.clearAllMocks();
  fake = createFakeSupabase({
    user: { id: 'player-user' },
    tables: {
      golf_players: [{ id: 'player-1', user_id: 'player-user' }],
      golf_team_members: [{ id: 'member-1', player_id: 'player-1', team_id: 'team-1', status: 'active' }],
      golf_announcements: [{ id: 'ann-1', team_id: 'team-1', ...NEW }],
      golf_announcement_acknowledgements: [],
    },
  });
});

describe('acknowledgeAnnouncement', () => {
  it('saves the sign off when the words on screen are the post’s words now', async () => {
    expect(await acknowledgeAnnouncement('ann-1', announcementVersion(NEW))).toEqual({ success: true });
    expect(await saved()).toMatchObject([{ announcement_id: 'ann-1', player_id: 'player-1' }]);
  });

  it('refuses a tap on the old words, saves nothing and says to read it again', async () => {
    expect(await acknowledgeAnnouncement('ann-1', announcementVersion(OLD))).toEqual({ success: false, error: ANNOUNCEMENT_CHANGED });
    expect(await saved()).toHaveLength(0);
  });

  it('still saves for a screen that doesn’t say what it showed', async () => {
    expect(await acknowledgeAnnouncement('ann-1')).toEqual({ success: true });
    expect(await saved()).toHaveLength(1);
  });
});
