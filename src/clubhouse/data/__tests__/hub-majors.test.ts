import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

/** Team Hub's coach read: a list that didn't load is unknown, a "no" is not a traveler, and a finished event says so. */
vi.mock('server-only', () => ({}));
let fake: FakeSupabase;
const anns = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: anns }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: vi.fn() }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: vi.fn() }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(async () => ({ success: true, data: { items: [] } })) }));

import { goingTo, loadTeamHub } from '../hub';

const coach = () => loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
const base = {
  golf_team_settings: [{ team_id: 't1', timezone: 'America/New_York' }],
  golf_team_members: [{ team_id: 't1', status: 'active', player: { id: 'p1', first_name: 'Ann', last_name: 'Lee' } }],
};

beforeEach(() => {
  anns.mockResolvedValue({ success: true, data: [] });
});

describe('coach Team Hub', () => {
  it('a player’s posts are unknown when the posts didn’t load, not "all square" (HUB-C22)', async () => {
    fake = createFakeSupabase({ user: { id: 'u1' }, tables: base });
    expect((await coach()).ledger?.[0]).toMatchObject({ replies: [], posts: [], tasks: [] });
    anns.mockResolvedValue({ success: false, error: 'no' });
    expect((await coach()).ledger?.[0]?.posts).toBeNull();
  });

  it('a player who can’t go is not a traveler (HUB-C04)', () => {
    const rows = [
      { player: 'a', status: 'accepted' as const },
      { player: 'b', status: 'declined' as const },
      { player: 'c', status: 'pending' as const },
    ];
    expect(goingTo(rows)).toEqual({ going: ['a', 'c'], cantGo: ['b'] });
  });

  it('the week marks an event that is on and one that has ended (HUB-C19)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-14T16:30:00Z') });
    try {
      const ev = (id: string, start: string, end: string | null, all_day = false) => ({ id, team_id: 't1', title: id, event_type: 'practice', start_time: start, end_time: end, all_day, location: null, cancelled_at: null, status: 'scheduled' });
      fake = createFakeSupabase({
        user: { id: 'u1' },
        tables: {
          ...base,
          golf_events: [
            ev('over', '2026-10-14T13:00:00Z', '2026-10-14T15:00:00Z'),
            ev('noend', '2026-10-14T14:00:00Z', null),
            ev('on', '2026-10-14T16:00:00Z', '2026-10-14T18:00:00Z'),
            ev('later', '2026-10-14T20:00:00Z', null),
          ],
        },
      });
      const events = (await coach()).week.days.flatMap((d) => d.events);
      expect(Object.fromEntries(events.map((e) => [e.id, e.phase]))).toEqual({ over: 'over', noend: 'over', on: 'now', later: undefined });
    } finally {
      vi.useRealTimers();
    }
  });
});
