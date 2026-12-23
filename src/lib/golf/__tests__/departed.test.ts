/**
 * Item 40: who has left a chat's team. A group goes by its team; a two person chat by whether the two still share one.
 */
import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));

import { closedDirectChats, recipientsWhoLeft } from '../departed';

const tables = () => ({
  golf_conversations: [
    { id: 'group', team_id: 'varsity', is_team_chat: true, is_team_channel: false },
    { id: 'dm-gone', team_id: 'varsity', is_team_chat: false, is_team_channel: false },
    { id: 'dm-moved', team_id: 'varsity', is_team_chat: false, is_team_channel: false },
    { id: 'dm-old', team_id: null, is_team_chat: false, is_team_channel: false },
    { id: 'dm-theirs', team_id: 'varsity', is_team_chat: false, is_team_channel: false },
  ],
  golf_conversation_participants: [
    ...['coach', 'gone'].map((user_id) => ({ conversation_id: 'dm-gone', user_id })),
    ...['coach', 'moved'].map((user_id) => ({ conversation_id: 'dm-moved', user_id })),
    ...['coach', 'gone'].map((user_id) => ({ conversation_id: 'dm-old', user_id })),
    ...['other', 'gone'].map((user_id) => ({ conversation_id: 'dm-theirs', user_id })),
  ],
  golf_players: ['stays', 'gone', 'moved'].map((u) => ({ id: `p-${u}`, user_id: u })),
  golf_team_members: [
    { player_id: 'p-stays', team_id: 'varsity', status: 'active' },
    { player_id: 'p-gone', team_id: 'varsity', status: 'inactive' },
    { player_id: 'p-moved', team_id: 'jv', status: 'active' },
  ],
  golf_coaches: [{ id: 'c-coach', user_id: 'coach', organization_id: 'org' }],
  golf_team_coach_staff: [
    { coach_id: 'c-coach', team_id: 'varsity' },
    { coach_id: 'c-coach', team_id: 'jv' },
  ],
  golf_teams: [{ id: 'varsity', organization_id: 'org' }, { id: 'jv', organization_id: 'org' }],
});
const admin = (t = tables()) => createFakeSupabase({ tables: t }) as never;

describe('who hears nothing', () => {
  it('a group: anyone not on its team now', async () => {
    expect([...(await recipientsWhoLeft(admin(), 'group', 'coach', ['stays', 'gone', 'moved']))!].sort()).toEqual(['gone', 'moved']);
  });
  it('a two person chat: only someone who shares no team with the sender', async () => {
    expect([...(await recipientsWhoLeft(admin(), 'dm-gone', 'coach', ['gone']))!]).toEqual(['gone']);
    expect([...(await recipientsWhoLeft(admin(), 'dm-moved', 'coach', ['moved']))!]).toEqual([]);
  });
  it('a chat with no team, or a failed read, answers nothing to go by', async () => {
    expect(await recipientsWhoLeft(admin(), 'dm-old', 'coach', ['gone'])).toBeNull();
    const broken = createFakeSupabase({ tables: tables(), queryErrors: { golf_conversations: { message: 'down' } } }) as never;
    expect(await recipientsWhoLeft(broken, 'group', 'coach', ['gone'])).toBeNull();
  });
  it('a coach with no staff rows is on every team of their program', async () => {
    const t = tables();
    t.golf_team_coach_staff = [];
    expect([...(await recipientsWhoLeft(admin(t), 'group', 'stays', ['coach']))!]).toEqual([]);
  });
});

describe('which two person chats are read only', () => {
  it('the viewer’s own, where the two share no team', async () => {
    expect(await closedDirectChats(admin(), 'coach', ['group', 'dm-gone', 'dm-moved', 'dm-old', 'dm-theirs'])).toEqual(['dm-gone']);
  });
  it('the person who left is told the same of their chat', async () => {
    expect(await closedDirectChats(admin(), 'gone', ['dm-gone'])).toEqual(['dm-gone']);
  });
});
