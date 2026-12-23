import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

/**
 * Team Hub's badge counts posts the player hasn't had on screen (HUB-C12). It counted posts under a day old, so one they
 * had read stayed on it and one they never saw dropped off after 24 hours.
 */
let fake: FakeSupabase;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fake }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/resilient-get-user', () => ({ getUserResilient: async () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/auth/verify-player-access', () => ({
  verifyPlayerAccess: async () => ({ allowed: true, reason: 'self' }),
  verifyTeamAccess: async () => ({ allowed: true }),
}));

import { getPlayerNotificationCounts, markAnnouncementsSeen, markTravelSeen } from '../player-notifications';
import { setAllChannels, setCategoryChannel, setQuietMode } from '../v3/notification-prefs';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const post = (id: string, hours: number, over: Record<string, unknown> = {}) => ({ id, team_id: 't1', title: id, published_at: hoursAgo(hours), requires_acknowledgement: false, is_test: false, ...over });

function seed(posts: Array<Record<string, unknown>>, seen: string | null) {
  fake = createFakeSupabase({
    user: { id: 'u1' },
    tables: {
      golf_players: [{ id: 'p1', user_id: 'u1' }],
      golf_team_members: [{ id: 'tm1', team_id: 't1', player_id: 'p1', status: 'active' }],
      golf_player_notification_state: seen ? [{ player_id: 'p1', last_announcements_seen_at: seen, last_travel_seen_at: null }] : [],
      golf_announcements: posts,
      golf_announcement_acknowledgements: [],
      golf_announcement_recipients: [{ announcement_id: 'other', player_id: 'p2' }],
      golf_task_assignments: [],
      golf_calendar_notifications: [],
      golf_travel_itineraries: [],
      golf_conversation_participants: [],
    },
  });
}
const unread = async () => (await getPlayerNotificationCounts('p1', 'u1', 't1')).data!.unreadAnnouncements;

afterEach(() => vi.clearAllMocks());

describe('the Announcements badge', () => {
  it('counts an hour-old post until Announcements has been on screen, then doesn’t', async () => {
    const posted = post('new', 1);
    seed([posted], hoursAgo(5));
    expect(await unread()).toBe(1);
    expect((await markAnnouncementsSeen(posted.published_at)).success).toBe(true);
    expect(await unread()).toBe(0);
  });

  it('still counts a three-day-old post nobody has shown them, and everything for a player who never looked', async () => {
    seed([post('old', 72)], hoursAgo(100));
    expect(await unread()).toBe(1);
    seed([post('old', 72), post('new', 1)], null);
    expect(await unread()).toBe(2);
  });

  it('leaves out posts sent to others and test posts', async () => {
    seed([post('other', 1), post('test', 1, { is_test: true })], hoursAgo(5));
    expect(await unread()).toBe(0);
  });

  it('a post that asks for a Got it counts until it has one, seen or not', async () => {
    seed([post('ask', 1, { requires_acknowledgement: true })], hoursAgo(0));
    expect(await unread()).toBe(1);
  });

  it('a post that arrived after the page loaded still counts, and an older page never moves the time back', async () => {
    const shown = post('shown', 2);
    seed([post('since', 1), shown], hoursAgo(5));
    await markAnnouncementsSeen(shown.published_at);
    expect(await unread()).toBe(1);
    await markAnnouncementsSeen(hoursAgo(4));
    expect(await unread()).toBe(1);
  });

  it('refuses a time that isn’t one', async () => {
    seed([post('new', 1)], hoursAgo(5));
    expect((await markAnnouncementsSeen('soon')).success).toBe(false);
    expect(await unread()).toBe(1);
  });
});

/** Both seen columns fill themselves with now() when a new row leaves them out, so a first save has to write them empty. */
describe('a player’s first save', () => {
  const savedRow = async () => (await fake.from('golf_player_notification_state').select('*').eq('player_id', 'p1').maybeSingle()).data as Record<string, unknown>;

  it('opening Announcements first leaves trips unseen', async () => {
    seed([post('new', 1)], null);
    expect((await markAnnouncementsSeen()).success).toBe(true);
    expect(await savedRow()).toMatchObject({ last_announcements_seen_at: expect.any(String), last_travel_seen_at: null });
  });

  it('opening Travel first leaves posts unseen', async () => {
    seed([post('new', 1)], null);
    expect((await markTravelSeen()).success).toBe(true);
    expect(await savedRow()).toMatchObject({ last_travel_seen_at: expect.any(String), last_announcements_seen_at: null });
    expect(await unread()).toBe(1);
  });

  it.each([
    ['one kind of update', () => setCategoryChannel('new_insight', 'push', true)],
    ['every update', () => setAllChannels({ new_insight: { push: true, email: false, in_app: true } })],
    ['quiet mode', () => setQuietMode(true)],
  ])('saving %s first leaves both unseen', async (_name, save) => {
    seed([post('new', 1)], null);
    expect((await save()).ok).toBe(true);
    expect(await savedRow()).toMatchObject({ last_announcements_seen_at: null, last_travel_seen_at: null });
  });

  it('a later save leaves the other time as it was', async () => {
    const seen = hoursAgo(5);
    seed([], seen);
    await markTravelSeen();
    await setQuietMode(true);
    expect(await savedRow()).toMatchObject({ last_announcements_seen_at: seen, last_travel_seen_at: expect.any(String) });
  });
});
