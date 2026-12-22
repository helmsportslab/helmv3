import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  role: 'admin',
  createAdminClient: vi.fn(),
  rows: {} as Record<string, Row[]>,
  failing: null as string | null,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role }, error: null }) }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { addLeadToCrm, getActivity, getWaiting, markHandled, restoreCoach, stopEmailingSender } from '../crm-activity';

const ID = '11111111-1111-4111-8111-111111111111';

function from(table: string) {
  let single = false;
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'neq', 'or', 'is', 'not', 'in', 'ilike', 'order', 'limit', 'range', 'insert', 'update', 'upsert']) {
    chain[method] = (...args: unknown[]) => { mocks.calls.push({ table, method, args }); return chain; };
  }
  chain.single = () => { single = true; return chain; };
  chain.then = (resolve: (r: unknown) => unknown) => {
    const rows = mocks.rows[table] ?? [];
    return Promise.resolve(
      mocks.failing === table ? { data: null, error: { message: 'down' } } : { data: single ? rows[0] : rows, error: null },
    ).then(resolve);
  };
  return chain;
}
const written = (table: string, method: string) => mocks.calls.filter((c) => c.table === table && c.method === method).map((c) => c.args[0]);

beforeEach(() => {
  mocks.role = 'admin';
  mocks.failing = null;
  mocks.calls = [];
  mocks.rows = {
    crm_coaches: [{ id: 'c1', name: 'Pat', email: 'pat@example.edu', status: 'contacted' }],
    crm_replies: [{ id: 'r1', coach_id: 'c1', from_address: 'pat@example.edu', subject: 'Re: Hi', body_text: 'Price?', received_at: '2026-04-17T00:00:00Z', message_id: '<m@x>', raw_payload: { gmail_id: 'g' } }],
  };
  mocks.createAdminClient.mockReset().mockReturnValue({ from });
});

describe('CRM activity actions', () => {
  it('never open the service-role client for someone who is not an admin', async () => {
    mocks.role = 'coach';
    await expect(getWaiting()).rejects.toThrow('Forbidden');
    await expect(getActivity()).rejects.toThrow('Forbidden');
    await expect(markHandled('reply', ID, 'answered')).rejects.toThrow('Forbidden');
    await expect(addLeadToCrm('request', ID)).rejects.toThrow('Forbidden');
    await expect(stopEmailingSender(ID)).rejects.toThrow('Forbidden');
    await expect(restoreCoach(ID)).rejects.toThrow('Forbidden');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('says when somebody who asked us to stop is not on the do-not-email list, and puts them there when told to', async () => {
    mocks.rows.crm_replies![0]!.body_text = 'STOP';
    expect(await getWaiting()).toMatchObject([{ stop: true, unlisted: true }]);
    mocks.rows.crm_email_suppressions = [{ email: 'pat@example.edu' }];
    expect((await getWaiting())[0]).not.toHaveProperty('unlisted');
    await stopEmailingSender(ID);
    expect(written('crm_email_suppressions', 'upsert')).toMatchObject([{ email: 'pat@example.edu', reason: 'unsubscribed' }]);
  });

  it('finds an unanswered reply, and drops it once it was marked answered', async () => {
    expect(await getWaiting()).toMatchObject([{ kind: 'reply', coachId: 'c1' }]);
    mocks.rows.crm_replies![0]!.raw_payload = { handled_at: '2026-04-18T00:00:00Z' };
    expect(await getWaiting()).toEqual([]);
  });

  it('fails rather than showing a list with a source missing', async () => {
    mocks.failing = 'demo_requests';
    await expect(getWaiting()).rejects.toThrow('Could not load demo requests');
    await expect(getActivity()).rejects.toThrow('Could not load demo requests');
  });

  it('keeps what a reply’s payload already held when marking it answered', async () => {
    mocks.rows.crm_replies![0]!.id = ID;
    await markHandled('reply', ID, 'answered');
    expect(written('crm_replies', 'update')).toMatchObject([{ raw_payload: { gmail_id: 'g', handled_as: 'answered' } }]);
  });

  it('clears an older request with the reply, so it does not take its place, and leaves its notes alone', async () => {
    mocks.rows.crm_replies![0]!.id = ID;
    mocks.rows.demo_requests = [{ id: 'q1', email: 'Pat@example.edu', status: 'pending', created_at: '2026-04-01T00:00:00Z', crm_coach_id: null }];
    await markHandled('reply', ID, 'not_a_lead');
    expect(written('crm_replies', 'update')).toHaveLength(1);
    expect(written('demo_requests', 'update')).toEqual([{ status: 'declined' }]);
  });

  it('says so when the entry is gone, and changes nothing', async () => {
    await expect(markHandled('request', ID, 'answered')).rejects.toThrow('no longer there');
    expect(mocks.calls.filter((c) => c.method === 'update')).toEqual([]);
  });

  it('shows a customer’s message only when it came in after they were won', async () => {
    mocks.rows.crm_coaches![0]!.status = 'won';
    mocks.rows.crm_stage_transitions = [{ id: 't1', coach_id: 'c1', changed_at: '2026-04-10T00:00:00Z' }];
    expect(await getWaiting()).toHaveLength(1);
    mocks.rows.crm_stage_transitions = [{ id: 't1', coach_id: 'c1', changed_at: '2026-04-20T00:00:00Z' }];
    expect(await getWaiting()).toEqual([]);
  });

  it('brings an archived coach back', async () => {
    await restoreCoach(ID);
    expect(written('crm_coaches', 'update')).toEqual([{ is_archived: false, archived_at: null, archived_by: null }]);
  });

  it('refuses a kind or an outcome it does not know', async () => {
    await expect(markHandled('coach' as never, ID, 'answered')).rejects.toThrow('Invalid entry');
    await expect(markHandled('request', ID, 'won' as never)).rejects.toThrow('Invalid entry');
    expect(mocks.calls).toEqual([]);
  });

  it('does not add an address that would add a hidden recipient to a mail link', async () => {
    mocks.rows.demo_requests = [{ email: 'pat@example.edu?bcc=x%40example.com', name: 'Pat', organization: null, phone: null, message: null }];
    await expect(addLeadToCrm('request', ID)).rejects.toThrow('not a usable email address');
    expect(written('crm_coaches', 'insert')).toEqual([]);
  });

  it('links a request to the coach who is already in the CRM instead of adding a second', async () => {
    mocks.rows.demo_requests = [{ email: 'Pat@Example.edu', name: 'Pat', organization: 'Example', phone: null, message: null }];
    expect(await addLeadToCrm('request', ID)).toBe('c1');
    expect(written('crm_coaches', 'insert')).toEqual([]);
    expect(written('demo_requests', 'update')).toEqual([{ crm_coach_id: 'c1' }]);
  });
});
