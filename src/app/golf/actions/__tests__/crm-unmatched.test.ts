import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data?: unknown; error?: { message: string; code?: string } | null; count?: number | null };
const mocks = vi.hoisted(() => ({
  role: 'admin',
  createAdminClient: vi.fn(),
  getWaiting: vi.fn(async () => [{}, {}]),
  results: {} as Record<string, Result[]>,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role }, error: null }) }) }) }),
  }),
}));
vi.mock('@/app/golf/actions/crm-activity', () => ({ getWaiting: mocks.getWaiting }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { getInboxCounts, linkUnmatchedToCoach, listUnmatchedMail, markUnmatchedReviewed } from '../crm-unmatched';

const MAIL = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';

function from(table: string) {
  const result = () => mocks.results[table]?.shift() ?? { data: null, error: null };
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'or', 'in', 'order', 'range', 'insert', 'update', 'upsert', 'single']) {
    chain[method] = (...args: unknown[]) => {
      mocks.calls.push({ table, method, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => unknown) => Promise.resolve(result()).then(resolve);
  return chain;
}
const args = (table: string, method: string) => mocks.calls.filter((c) => c.table === table && c.method === method).map((c) => c.args);

beforeEach(() => {
  mocks.role = 'admin';
  mocks.results = {};
  mocks.calls = [];
  mocks.createAdminClient.mockReset().mockReturnValue({ from });
});

describe('unmatched mail', () => {
  it('never opens the service-role client for someone who is not an admin', async () => {
    mocks.role = 'coach';
    await expect(listUnmatchedMail()).rejects.toThrow('Forbidden');
    await expect(getInboxCounts()).rejects.toThrow('Forbidden');
    await expect(markUnmatchedReviewed([MAIL])).rejects.toThrow('Forbidden');
    await expect(linkUnmatchedToCoach(MAIL, COACH)).rejects.toThrow('Forbidden');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('suggests the customer at the sender’s school first', async () => {
    const row = (id: string, from_address: string) =>
      ({ id, from_address, subject: 'Hi', body_text: 'Text', received_at: '2026-12-01T00:00:00Z' });
    mocks.results.crm_unmatched_inbound = [
      { data: [row('a', 'ap@finance.example.edu'), row('b', 'no-reply@mail.example.com')], error: null, count: 2 },
    ];
    mocks.results.crm_coaches = [{
      data: [
        { id: 'c1', name: 'Assistant', school: 'Example', email: 'asst@example.edu', status: 'new_lead', is_primary_contact: false },
        { id: 'c2', name: 'Head', school: 'Example', email: 'head@example.edu', status: 'won', is_primary_contact: true },
      ],
      error: null,
    }];
    const { mail, total } = await listUnmatchedMail();
    expect(total).toBe(2);
    expect(mail.map((m) => m.kind)).toEqual(['school', 'bulk']);
    expect(mail[0]!.suggestions.map((c) => c.name)).toEqual(['Head', 'Assistant']);
  });

  it('leaves out sender domains that could change the filter', async () => {
    mocks.results.crm_unmatched_inbound = [{
      data: [{ id: 'a', from_address: 'x@example.com),id.not.is.null,(a.b,c', subject: null, body_text: null, received_at: '2026-12-01T00:00:00Z' }],
      error: null,
      count: 1,
    }];
    await listUnmatchedMail();
    expect(mocks.calls.some((c) => c.table === 'crm_coaches')).toBe(false);
  });

  it('counts who is waiting, and leaves newsletters out of other mail', async () => {
    mocks.results.crm_unmatched_inbound = [{
      data: [{ from_address: 'pat@example.edu', subject: '' }, { from_address: 'no-reply@example.com', subject: '' }],
      error: null,
    }];
    expect(await getInboxCounts()).toEqual({ waiting: 2, other: 1 });
  });

  it('counts mail from a coach’s domain as the list does, even from an address that looks automated', async () => {
    mocks.results.crm_unmatched_inbound = [{ data: [{ from_address: 'info@golfacademy.com', subject: '' }], error: null }];
    mocks.results.crm_coaches = [{ data: [{ id: 'c1', name: 'Pat', school: 'Academy', email: 'pat@golfacademy.com', status: 'engaged', is_primary_contact: true }], error: null }];
    expect((await getInboxCounts()).other).toBe(1);
  });

  it('files a message as an unread reply, then clears it', async () => {
    mocks.results.crm_unmatched_inbound = [
      { data: { message_id: 'm-1', from_address: 'pat@example.edu', to_addresses: null }, error: null },
      { error: null },
    ];
    await linkUnmatchedToCoach(MAIL, COACH);
    expect(args('crm_replies', 'insert')[0]![0]).toMatchObject({ message_id: 'm-1', coach_id: COACH, is_read: false, to_addresses: [] });
    expect(args('crm_unmatched_inbound', 'update')[0]![0]).toEqual({ reviewed: true, promoted_coach_id: COACH });
  });

  it('keeps the message waiting when the reply could not be filed', async () => {
    mocks.results.crm_unmatched_inbound = [{ data: { message_id: 'm-1' }, error: null }];
    mocks.results.crm_replies = [{ error: { message: 'boom', code: '23503' } }];
    await expect(linkUnmatchedToCoach(MAIL, COACH)).rejects.toThrow('Could not file the reply');
    expect(args('crm_unmatched_inbound', 'update')).toEqual([]);
  });

  it('clears a message that was already filed', async () => {
    mocks.results.crm_unmatched_inbound = [{ data: { message_id: 'm-1' }, error: null }, { error: null }];
    mocks.results.crm_replies = [{ error: { message: 'duplicate', code: '23505' } }, { data: { coach_id: COACH }, error: null }];
    await linkUnmatchedToCoach(MAIL, COACH);
    expect(args('crm_unmatched_inbound', 'update')).toHaveLength(1);
  });

  it('does not claim a message that is filed under someone else', async () => {
    mocks.results.crm_unmatched_inbound = [{ data: { message_id: 'm-1' }, error: null }];
    mocks.results.crm_replies = [{ error: { message: 'duplicate', code: '23505' } }, { data: { coach_id: 'someone-else' }, error: null }];
    expect(await linkUnmatchedToCoach(MAIL, COACH)).toEqual({ error: expect.stringContaining('already filed under another coach') });
    expect(args('crm_unmatched_inbound', 'update')).toEqual([]);
  });

  it('stops the email to a coach who asked from another address, before it clears the message', async () => {
    const mail = { data: { message_id: 'm-1', subject: 'Re: Golf stats', body_text: 'Please remove me from your list.' }, error: null };
    mocks.results.crm_unmatched_inbound = [mail, { error: null }];
    mocks.results.crm_replies = [{ error: null }];
    mocks.results.crm_coaches = [{ data: { email: 'Pat@example.edu' }, error: null }, { error: null }];
    mocks.results.crm_email_suppressions = [{ data: [{ id: 'new' }], error: null }];
    await linkUnmatchedToCoach(MAIL, COACH);
    expect(args('crm_email_suppressions', 'upsert')[0]![0]).toMatchObject({ email: 'pat@example.edu', reason: 'unsubscribed' });

    // If that can't be saved, the message stays, so somebody sees it.
    mocks.calls = [];
    mocks.results.crm_unmatched_inbound = [mail];
    mocks.results.crm_replies = [{ error: null }];
    mocks.results.crm_coaches = [{ data: { email: 'Pat@example.edu' }, error: null }];
    mocks.results.crm_email_suppressions = [{ data: null, error: { message: 'timeout' } }];
    await expect(linkUnmatchedToCoach(MAIL, COACH)).rejects.toThrow('ask you to stop');
    expect(args('crm_unmatched_inbound', 'update')).toEqual([]);
  });

  it('refuses ids that are not uuids', async () => {
    await expect(markUnmatchedReviewed(['1); drop'])).rejects.toThrow('Invalid message selection');
    await expect(linkUnmatchedToCoach('x', COACH)).rejects.toThrow('Invalid message or coach');
  });
});
