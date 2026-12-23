/**
 * One alert per person per message (causes messages-07 and messages-09). A send that landed but lost its answer is sent again under the same
 * id; everyone used to get a second email, push and bell row. The bell row now carries the message id, one per person, and is written first:
 * only the people it was written for are alerted.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const email = vi.fn(async (..._a: unknown[]) => {});
const push = vi.fn(async (..._a: unknown[]) => ({ success: true, delivered: 1 }));
const log = vi.fn(async (..._a: unknown[]) => {});
vi.mock('@/lib/notifications', () => ({ notifyNewMessage: (...a: unknown[]) => email(...a) }));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: (...a: unknown[]) => push(...a) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: (...a: unknown[]) => log(...a) }));
vi.mock('@/lib/golf/user-blocks', () => ({ recipientsWhoBlocked: async () => new Set<string>() }));

const PREFS = { push_messages: true, email_messages: true };
let bell: Row[] = [];
/** The error the bell's upsert answers with; null writes it, one row per person per message, as the unique index does. */
let claimError: { code?: string; message: string } | null = null;
let people: string[] = [];

function reads(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'neq', 'in', 'update']) b[m] = () => b;
      // The recipients' rows are asked for by id: only those asked for come back.
      if (table === 'users') b.in = (column: string, values: unknown[]) => ((rows = rows.filter((r) => values.includes(r[column]))), b);
      b.insert = (values: Row[]) => {
        bell.push(...values);
        return b;
      };
      b.upsert = (values: Row[]) => {
        const written = claimError ? [] : values.filter((v) => !bell.some((r) => r.user_id === v.user_id && r.message_id === v.message_id));
        bell.push(...written);
        const answer = { data: claimError ? null : written.map((r) => ({ user_id: r.user_id })), error: claimError };
        const u: Record<string, unknown> = { select: () => u, then: (res: (v: unknown) => unknown) => Promise.resolve(answer).then(res) };
        return u;
      };
      b.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
      b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(res);
      return b;
    },
  };
}

/** The service role's memberships, for the departed test: empty means there is no team to go by. */
let teams: Record<string, Row[]> = {};

async function notify(opts?: { messageId?: string | null; duplicate?: boolean }) {
  vi.resetModules();
  vi.doMock('@/lib/supabase/server', () => ({
    createClient: async () => reads({ golf_conversation_participants: people.map((user_id) => ({ user_id })), golf_coaches: [{ full_name: 'Coach Reyes' }], golf_conversations: [{ team_id: null }] }),
  }));
  vi.doMock('@/lib/supabase/admin', () => ({
    createAdminClient: () => reads({ users: people.map((id) => ({ id, email: `${id}@helm.test`, notification_preferences: PREFS })), ...teams }),
  }));
  const { notifyGolfMessageRecipients } = await import('../golf-message-fanout');
  await notifyGolfMessageRecipients('c1', 's1', 'Bus at 6', opts);
}

beforeEach(() => {
  bell = [];
  claimError = null;
  people = ['r1'];
  teams = {};
});
afterEach(() => vi.clearAllMocks());

describe('one alert per person per message', () => {
  it('the same message sent twice: one push, one email and one bell row', async () => {
    await notify({ messageId: 'm1' });
    await notify({ messageId: 'm1', duplicate: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(email).toHaveBeenCalledTimes(1);
    expect(bell).toHaveLength(1);
    expect(bell[0]).toMatchObject({ user_id: 'r1', message_id: 'm1', message: 'Bus at 6' });
  });

  it('a resend reaches only the person the first try never got to', async () => {
    await notify({ messageId: 'm1' });
    people = ['r1', 'r2'];
    push.mockClear();
    await notify({ messageId: 'm1', duplicate: true });
    expect(push.mock.calls.map((c) => c[1])).toEqual(['r2']);
    expect(bell.map((r) => r.user_id)).toEqual(['r1', 'r2']);
  });

  it('two different messages ring twice', async () => {
    await notify({ messageId: 'm1' });
    await notify({ messageId: 'm2' });
    expect(push).toHaveBeenCalledTimes(2);
    expect(bell).toHaveLength(2);
  });

  it.each(['PGRST204', '42703', '42P10'])('before the migration (%s): a first send rings as it did, a resend rings nobody', async (code) => {
    claimError = { code, message: 'message_id' };
    await notify({ messageId: 'm1' });
    expect(push).toHaveBeenCalledTimes(1);
    expect(bell).toHaveLength(1);
    expect(bell[0]).not.toHaveProperty('message_id');
    await notify({ messageId: 'm1', duplicate: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(bell).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
  });

  it('a bell that could not be written never silences a first send, is reported, and never doubles a resend', async () => {
    claimError = { code: '57014', message: 'canceling statement due to statement timeout' };
    await notify({ messageId: 'm1' });
    expect(push).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    await notify({ messageId: 'm1', duplicate: true });
    expect(push).toHaveBeenCalledTimes(1);
  });
});

// Item 40: someone who left the team still had a seat in an old chat, and every message alerted them.
describe('someone who left the team', () => {
  it('gets no push, email or bell; the rest still do', async () => {
    people = ['r1', 'gone'];
    teams = {
      golf_conversations: [{ team_id: 'varsity', is_team_chat: true, is_team_channel: false }],
      golf_players: [{ id: 'p1', user_id: 'r1' }, { id: 'p2', user_id: 'gone' }],
      golf_team_members: [{ player_id: 'p1', team_id: 'varsity' }],
      golf_coaches: [],
    };
    await notify({ messageId: 'm9' });
    expect(push.mock.calls.map((c) => c[1])).toEqual(['r1']);
    expect(email).toHaveBeenCalledTimes(1);
    expect(bell.map((r) => r.user_id)).toEqual(['r1']);
  });
});
