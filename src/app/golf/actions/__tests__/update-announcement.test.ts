/**
 * Coverage for updateAnnouncement — the coach edit action (title/body/urgency/
 * requires_acknowledgement only; recipients, attachments, and tasks stay
 * fixed — see the note on updateAnnouncement in ../announcements.ts).
 *
 * Same withGolfAction-inside-withAdminObserved nesting as deleteAnnouncement
 * (see announcements-with-golf-action.test.ts), and the same F036/F037
 * any-staffed-coach authorization via validateCoachTeamAccess — these tests
 * mirror that file's shape for the new action.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

let fake: FakeSupabase;

const { validateCoachTeamAccess, notify, push } = vi.hoisted(() => ({
  validateCoachTeamAccess: vi.fn(async () => true),
  notify: vi.fn(async () => {}),
  push: vi.fn(async () => ({ sent: 2, failed: 0 })),
}));

vi.mock('@/lib/notifications', () => ({ notifyTeamAnnouncement: notify }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: push }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => fake) }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => fake),
}));

vi.mock('@/lib/golf/resolve-team', () => ({
  validateCoachTeamAccess,
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
}));

import { updateAnnouncement } from '../announcements';

const VALID_INPUT = {
  title: 'Updated title',
  body: 'Updated body copy.',
  urgency: 'high' as const,
  requiresAcknowledgement: true,
};

function baseFake(): FakeSupabase {
  return createFakeSupabase({
    user: { id: 'coach-user' },
    tables: {
      golf_coaches: [{ id: 'coach-1', user_id: 'coach-user', organization_id: 'org-1' }],
      golf_announcements: [
        {
          id: 'ann-1',
          team_id: 'team-1',
          title: 'Original title',
          body: 'Original body.',
          urgency: 'normal',
          requires_acknowledgement: false,
        },
      ],
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  validateCoachTeamAccess.mockResolvedValue(true);
  fake = baseFake();
});

describe('updateAnnouncement — auth and scope guards', () => {
  it('returns { success: true } and persists the new field values on a normal update', async () => {
    const result = await updateAnnouncement('ann-1', VALID_INPUT);
    expect(result).toEqual({ success: true });

    const row = (
      await fake.from('golf_announcements').select('*').eq('id', 'ann-1').single()
    ).data as Record<string, unknown> | null;
    expect(row).toMatchObject({
      title: 'Updated title',
      body: 'Updated body copy.',
      urgency: 'high',
      requires_acknowledgement: true,
    });
  });

  it('rejects when there is no authenticated user', async () => {
    fake = createFakeSupabase({
      user: null,
      tables: { golf_coaches: [], golf_announcements: [] },
    });
    const result = await updateAnnouncement('ann-1', VALID_INPUT);
    expect(result).toEqual({ success: false, error: 'Not authenticated' });
  });

  it('rejects when the authenticated user has no coach row', async () => {
    fake = createFakeSupabase({
      user: { id: 'coach-user' },
      tables: { golf_coaches: [], golf_announcements: [] },
    });
    const result = await updateAnnouncement('ann-1', VALID_INPUT);
    expect(result).toEqual({ success: false, error: 'Coach not found' });
  });

  it('rejects when the announcement does not exist', async () => {
    const result = await updateAnnouncement('does-not-exist', VALID_INPUT);
    expect(result).toEqual({ success: false, error: 'Announcement not found' });
  });

  it('rejects a coach not staffed on the announcement\'s team (F036/F037 scope check)', async () => {
    validateCoachTeamAccess.mockResolvedValue(false);
    const result = await updateAnnouncement('ann-1', VALID_INPUT);
    expect(result).toEqual({ success: false, error: 'Not authorized to edit this announcement' });

    // And the row is untouched.
    const row = (
      await fake.from('golf_announcements').select('*').eq('id', 'ann-1').single()
    ).data as Record<string, unknown> | null;
    expect(row).toMatchObject({ title: 'Original title' });
  });

  it('rejects an empty title with the zod validation message, before touching the row', async () => {
    const result = await updateAnnouncement('ann-1', { ...VALID_INPUT, title: '' });
    expect(result).toEqual({ success: false, error: 'Title is required' });

    const row = (
      await fake.from('golf_announcements').select('*').eq('id', 'ann-1').single()
    ).data as Record<string, unknown> | null;
    expect(row).toMatchObject({ title: 'Original title' });
  });

  it('returns the generic ActionResult shape for an unexpected exception', async () => {
    validateCoachTeamAccess.mockRejectedValue(new Error('unexpected: connection reset'));
    const result = await updateAnnouncement('ann-1', VALID_INPUT);
    expect(result).toEqual({ success: false, error: 'An unexpected error occurred. Please try again.' });
  });
});

/** HUB-C09: an edited post can ask for the sign offs again, or leave them as they are. */
describe('updateAnnouncement — asking again after an edit', () => {
  const signedOff = (recipients: Array<{ announcement_id: string; player_id: string }>): FakeSupabase =>
    createFakeSupabase({
      user: { id: 'coach-user' },
      tables: {
        golf_coaches: [{ id: 'coach-1', user_id: 'coach-user', organization_id: 'org-1', full_name: 'Coach One' }],
        golf_announcements: [
          { id: 'ann-1', team_id: 'team-1', title: 'Bus at 6', body: 'Front lot.', urgency: 'normal', requires_acknowledgement: true },
        ],
        golf_announcement_recipients: recipients,
        golf_announcement_acknowledgements: [
          { id: 'ack-1', announcement_id: 'ann-1', player_id: 'p1' },
          { id: 'ack-2', announcement_id: 'ann-1', player_id: 'p2' },
          { id: 'ack-other', announcement_id: 'ann-2', player_id: 'p1' },
        ],
        golf_team_members: [
          { team_id: 'team-1', player_id: 'p1', status: 'active' },
          { team_id: 'team-1', player_id: 'p2', status: 'active' },
          { team_id: 'team-1', player_id: 'p3', status: 'active' },
          { team_id: 'team-1', player_id: 'p4', status: 'inactive' },
        ],
        golf_players: ['p1', 'p2', 'p3', 'p4'].map((id) => ({ id, user_id: `u-${id}` })),
        users: ['p1', 'p2', 'p3', 'p4'].map((id) => ({ id: `u-${id}`, email: `${id}@example.com` })),
        notifications: [],
      },
    });
  const rows = async (table: string) => ((await fake.from(table).select('*')).data ?? []) as Array<Record<string, unknown>>;

  it('clears only this post\'s sign offs and tells everyone it went to, once each', async () => {
    fake = signedOff([]);
    const result = await updateAnnouncement('ann-1', { ...VALID_INPUT, askAgain: true });
    expect(result).toEqual({ success: true });
    expect((await rows('golf_announcement_acknowledgements')).map((r) => r.id)).toEqual(['ack-other']);
    const bells = await rows('notifications');
    expect(bells.map((b) => b.user_id).sort()).toEqual(['u-p1', 'u-p2', 'u-p3']);
    expect(bells.every((b) => b.title === 'Updated title' && (b.data as { announcement_id: string }).announcement_id === 'ann-1')).toBe(true);
    expect(notify).toHaveBeenCalledTimes(3);
    expect(push).toHaveBeenCalledTimes(1);
    expect((push.mock.calls[0] as unknown[])[1]).toEqual(['u-p1', 'u-p2', 'u-p3']);
  });

  it('a post for chosen players tells only those players', async () => {
    fake = signedOff([{ announcement_id: 'ann-1', player_id: 'p2' }]);
    await updateAnnouncement('ann-1', { ...VALID_INPUT, askAgain: true });
    expect((await rows('notifications')).map((b) => b.user_id)).toEqual(['u-p2']);
  });

  it('without it, the sign offs stay and nobody is told', async () => {
    fake = signedOff([]);
    expect(await updateAnnouncement('ann-1', VALID_INPUT)).toEqual({ success: true });
    expect(await rows('golf_announcement_acknowledgements')).toHaveLength(3);
    expect(await rows('notifications')).toHaveLength(0);
    expect(notify).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('a post that no longer asks for a sign off cannot ask again', async () => {
    fake = signedOff([]);
    expect(await updateAnnouncement('ann-1', { ...VALID_INPUT, requiresAcknowledgement: false, askAgain: true })).toEqual({ success: true });
    expect(await rows('golf_announcement_acknowledgements')).toHaveLength(3);
    expect(notify).not.toHaveBeenCalled();
  });
});
