import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * P-10 Notify anyway, the send half. The flag is written only when the sender asked and the sport is golf. The fan-out is told the flag as the database KEPT it: the trigger resets it for
 * anyone who is not a coach of the conversation's team.
 */

const USER = '11111111-1111-4111-8111-111111111111';
const CONVERSATION = '33333333-3333-4333-8333-333333333333';
const MESSAGE = '55555555-5555-4555-8555-555555555555';
const CONTENT = 'Can you step out for two minutes';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/rls-denial', () => ({ maybeCaptureRlsDenial: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_name: unknown, _meta: unknown, fn: unknown) => fn }));
const fanout = vi.hoisted(() => ({ notify: vi.fn(async (..._a: unknown[]) => {}) }));
vi.mock('@/lib/notifications/golf-message-fanout', () => ({ notifyGolfMessageRecipients: fanout.notify }));

function harness(stored: { notify_anyway?: boolean } | 'duplicate' = {}, signedIn: string | null = USER) {
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) },
    from(table: string) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        neq() { return chain; },
        insert(row: Record<string, unknown>) { inserts.push({ table, row }); return chain; },
        update() { return chain; },
        async single() {
          if (table.endsWith('_conversation_participants')) return { data: { id: 'member' }, error: null };
          if (stored === 'duplicate') return { data: null, error: { code: '23505', message: 'duplicate key' } };
          return { data: { id: MESSAGE, created_at: '2026-10-26T14:00:00Z', ...stored }, error: null };
        },
        async maybeSingle() {
          return { data: stored === 'duplicate' ? { id: MESSAGE, conversation_id: CONVERSATION, sender_id: USER, content: CONTENT, reply_to_id: null } : null, error: null };
        },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve({ data: [], error: null }).then(resolve); },
      };
      return chain;
    },
  };
  vi.doMock('@/lib/supabase/server', () => ({ createClient: async () => client }));
  vi.doMock('@/lib/supabase/admin', () => ({ createAdminClient: () => client }));
  return { inserts };
}

async function send(stored: Parameters<typeof harness>[0], opts?: { notifyAnyway?: boolean; writerId?: string }, signedIn: string | null = USER) {
  const evidence = harness(stored, signedIn);
  const { sendGolfMessage } = await import('@/app/actions/messages');
  const result = await sendGolfMessage(CONVERSATION, CONTENT, MESSAGE, null, opts);
  return { result, ...evidence };
}
const messageInsert = (inserts: Array<{ table: string; row: Record<string, unknown> }>) => inserts.find((i) => i.table === 'golf_messages')?.row;

beforeEach(() => {
  vi.resetModules();
  fanout.notify.mockClear();
});

describe('sendGolfMessage with Notify anyway', () => {
  it('writes the flag when asked, and tells the fan-out the flag the database kept', async () => {
    const { result, inserts } = await send({ notify_anyway: true }, { notifyAnyway: true });
    expect(result.success).toBe(true);
    expect(messageInsert(inserts)).toMatchObject({ id: MESSAGE, sender_id: USER, notify_anyway: true });
    expect(fanout.notify).toHaveBeenCalledWith(CONVERSATION, USER, CONTENT, { notifyAnyway: true, messageId: MESSAGE });
  });

  it('when the trigger reset the flag (not a coach of the conversation’s team) the fan-out is told it was not flagged: the push goes out as it always would', async () => {
    const { inserts } = await send({ notify_anyway: false }, { notifyAnyway: true });
    expect(messageInsert(inserts)).toMatchObject({ notify_anyway: true });
    // The fan-out learns the message id (so a held push can be dropped if the player reads it first), never a bypass.
    expect(fanout.notify).toHaveBeenCalledWith(CONVERSATION, USER, CONTENT, { notifyAnyway: false, messageId: MESSAGE });
  });

  it('a send that did not ask never names the column', async () => {
    const { inserts } = await send({});
    expect(messageInsert(inserts)).not.toHaveProperty('notify_anyway');
    expect(fanout.notify).toHaveBeenCalledWith(CONVERSATION, USER, CONTENT, { notifyAnyway: false, messageId: MESSAGE });
  });

  it('a resend of a message that landed tells the fan-out it is one, so nobody is alerted twice; the caller sees a plain success', async () => {
    const { result } = await send('duplicate', { notifyAnyway: true });
    expect(result).toEqual({ success: true });
    expect(fanout.notify).toHaveBeenCalledWith(CONVERSATION, USER, CONTENT, { notifyAnyway: false, messageId: MESSAGE, duplicate: true });
  });
});

describe('sendGolfMessage from a page that says who wrote it', () => {
  it('sends when the writer is the person signed in', async () => {
    const { result, inserts } = await send({}, { writerId: USER });
    expect(result.success).toBe(true);
    expect(messageInsert(inserts)).toMatchObject({ sender_id: USER });
  });

  it.each([
    ['another person is signed in', '22222222-2222-4222-8222-222222222222'],
    ['nobody is signed in', null],
  ])('when %s it writes nothing, alerts nobody and says so in an answer the page can read', async (_when, signedIn) => {
    const { result, inserts } = await send({}, { writerId: USER }, signedIn);
    expect(result).toEqual({ success: false, error: expect.stringMatching(/signed in/), notWriter: true });
    expect(inserts).toEqual([]);
    expect(fanout.notify).not.toHaveBeenCalled();
  });
});
