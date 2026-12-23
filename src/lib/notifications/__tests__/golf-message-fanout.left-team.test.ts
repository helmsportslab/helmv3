/**
 * messages-40: someone who left the team keeps their seat in its two-person chats, and kept getting an alert for every
 * new message there. The fan-out leaves them out, and carries on as before whenever it cannot tell.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

const s = vi.hoisted(() => ({ rls: null as unknown, admin: null as unknown, push: vi.fn(async (..._a: unknown[]) => ({ success: true, delivered: 1 })), log: vi.fn(async () => undefined) }));
vi.mock('@/lib/notifications', () => ({ notifyNewMessage: vi.fn(async () => undefined) }));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: s.push }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: s.log }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => s.rls }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => s.admin }));

import { notifyGolfMessageRecipients } from '@/lib/notifications/golf-message-fanout';

const setUp = (over: Record<string, Record<string, unknown>[]> = {}): FakeSupabase => {
  s.rls = createFakeSupabase({
    user: { id: 'coach' },
    tables: {
      golf_conversations: [{ id: 'chat', team_id: 'team-1', ...(over.chat?.[0] ?? {}) }],
      golf_conversation_participants: ['coach', 'gone', 'here'].map((id) => ({ conversation_id: 'chat', user_id: id })),
      golf_coaches: [{ user_id: 'coach', full_name: 'Maya Reyes' }],
      golf_players: [],
      users: [],
    },
  });
  const admin = createFakeSupabase({
    tables: {
      users: ['gone', 'here'].map((id) => ({ id, email: null, notification_preferences: { push_messages: true } })),
      golf_calendar_notifications: [],
      golf_team_members: [
        { team_id: 'team-1', status: 'removed', player: { user_id: 'gone' } },
        { team_id: 'team-1', status: 'active', player: { user_id: 'here' } },
      ],
      golf_team_coach_staff: [{ team_id: 'team-1', coach: { user_id: 'coach' } }],
      ...over,
    },
  });
  s.admin = admin;
  return admin;
};
const alerted = () => s.push.mock.calls.map((c) => c[1]).sort();

beforeEach(() => vi.clearAllMocks());

describe('a message in a chat with someone who left the team', () => {
  it('alerts everyone still on the team and not them', async () => {
    setUp();
    await notifyGolfMessageRecipients('chat', 'coach', 'Range at four');
    expect(alerted()).toEqual(['here']);
  });

  it('alerts everyone when the chat has no team, or the team does not even list the sender', async () => {
    setUp({ chat: [{ team_id: null }] });
    await notifyGolfMessageRecipients('chat', 'coach', 'Range at four');
    expect(alerted()).toEqual(['gone', 'here']);
    vi.clearAllMocks();
    setUp({ golf_team_coach_staff: [] });
    await notifyGolfMessageRecipients('chat', 'coach', 'Range at four');
    expect(alerted()).toEqual(['gone', 'here']);
  });

  it("still alerts a coach of the program who isn't on this team's staff list", async () => {
    setUp({
      golf_teams: [{ id: 'team-1', organization_id: 'school' }],
      golf_coaches: [{ user_id: 'gone', organization_id: 'school' }],
    });
    await notifyGolfMessageRecipients('chat', 'coach', 'Range at four');
    expect(alerted()).toEqual(['gone', 'here']);
  });
});
