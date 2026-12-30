/**
 * Items 38 and 45: the app holds a message to the rules the database will hold it to (20261223090400,
 * 20261223090700), so they apply before those migrations do, and says each refusal in plain words.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

const USER = '11111111-1111-4111-8111-111111111111';
const CHAT = '33333333-3333-4333-8333-333333333333';
const MSG = '55555555-5555-4555-8555-555555555555';

const world = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/rls-denial', () => ({ maybeCaptureRlsDenial: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: unknown, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications/golf-message-fanout', () => ({ notifyGolfMessageRecipients: vi.fn() }));
vi.mock('@/lib/golf/departed', async (orig) => ({ ...(await orig<Record<string, unknown>>()), chatIsClosed: vi.fn(async () => false) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => world.client }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => world.client }));

import { leaveGolfGroup, sendGolfMessage, updateGolfMessage } from '@/app/golf/actions/messages';

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
let tables: Record<string, Array<Record<string, unknown>>>;
function seed(opts: { sentMinutesAgo?: number; team?: boolean; channel?: boolean } = {}) {
  tables = {
    golf_conversations: [{ id: CHAT, is_team_chat: opts.team ?? true, is_team_channel: opts.channel ?? false }],
    golf_conversation_participants: [{ id: 'p', conversation_id: CHAT, user_id: USER }],
    golf_messages: [{ id: MSG, sender_id: USER, conversation_id: CHAT, content: 'Bus at 6', created_at: minutesAgo(opts.sentMinutesAgo ?? 1), is_deleted: false }],
  };
  world.client = createFakeSupabase({ user: { id: USER }, tables });
}
const words = () => tables.golf_messages![0]!.content;

beforeEach(() => seed());

describe('editing a message', () => {
  it('works inside 15 minutes', async () => {
    seed({ sentMinutesAgo: 14 });
    expect(await updateGolfMessage(MSG, 'Bus at 7')).toMatchObject({ success: true });
    expect(words()).toBe('Bus at 7');
  });
  it('is refused after 15 minutes, in plain words, and changes nothing', async () => {
    seed({ sentMinutesAgo: 16 });
    expect(await updateGolfMessage(MSG, 'Bus at 7')).toMatchObject({ success: false, error: 'Messages can be edited for 15 minutes.' });
    expect(words()).toBe('Bus at 6');
  });
});

describe('a message’s words', () => {
  it.each(['   ', '\n\t '])('refuses %j before anything is written', async (blank) => {
    const res = await sendGolfMessage(CHAT, blank);
    expect(res).toMatchObject({ success: false, error: 'Message cannot be empty' });
    expect(tables.golf_messages).toHaveLength(1);
  });
  it('refuses more than 5,000 letters, counted after trimming', async () => {
    expect(await sendGolfMessage(CHAT, `  ${'x'.repeat(5001)}`)).toMatchObject({ success: false, error: 'Messages can be at most 5,000 characters.' });
    expect(tables.golf_messages).toHaveLength(1);
  });
  it('sends the words trimmed', async () => {
    await sendGolfMessage(CHAT, `  See you  `);
    expect(tables.golf_messages![1]).toMatchObject({ content: 'See you' });
  });
});

describe('leaving a chat', () => {
  const seat = () => tables.golf_conversation_participants!.length;
  it('a group can be left', async () => {
    expect(await leaveGolfGroup(CHAT)).toMatchObject({ success: true });
    expect(seat()).toBe(0);
  });
  it('a chat of two cannot', async () => {
    seed({ team: false });
    expect(await leaveGolfGroup(CHAT)).toMatchObject({ error: 'A chat between two people can’t be left. You can delete it from your list.' });
    expect(seat()).toBe(1);
  });
  it('nor the Team Channel', async () => {
    seed({ channel: true });
    expect(await leaveGolfGroup(CHAT)).toMatchObject({ error: 'The Team Channel follows the roster, so it can’t be left.' });
    expect(seat()).toBe(1);
  });
});
