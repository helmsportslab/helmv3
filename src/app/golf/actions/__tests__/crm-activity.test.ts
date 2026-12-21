import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  role: 'admin',
  createAdminClient: vi.fn(),
  ingest: vi.fn(),
  rows: {} as Record<string, Row[]>,
  failing: null as string | null,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));
vi.mock('@/app/api/cron/ingest-gmail-replies/route', () => ({ GET: mocks.ingest }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role }, error: null }) }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { addLeadToCrm, getActivity, getWaiting, markHandled } from '../crm-activity';
import { importMail } from '../crm-mail-import';

const ID = '11111111-1111-4111-8111-111111111111';

function from(table: string) {
  let single = false;
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'neq', 'or', 'is', 'in', 'ilike', 'order', 'limit', 'range', 'insert', 'update']) {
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
  mocks.ingest.mockReset();
});

describe('CRM activity actions', () => {
  it('never open the service-role client, or the mailbox, for someone who is not an admin', async () => {
    mocks.role = 'coach';
    await expect(getWaiting()).rejects.toThrow('Forbidden');
    await expect(getActivity()).rejects.toThrow('Forbidden');
    await expect(markHandled('reply', ID, 'answered')).rejects.toThrow('Forbidden');
    await expect(addLeadToCrm('request', ID)).rejects.toThrow('Forbidden');
    await expect(importMail('2026-03-01', '2026-03-08')).rejects.toThrow('Forbidden');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.ingest).not.toHaveBeenCalled();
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
    await markHandled('reply', ID, 'answered');
    expect(written('crm_replies', 'update')[0]).toMatchObject({ raw_payload: { gmail_id: 'g', handled_as: 'answered' } });
  });

  it('links a request to the coach who is already in the CRM instead of adding a second', async () => {
    mocks.rows.demo_requests = [{ email: 'Pat@Example.edu', name: 'Pat', organization: 'Example', phone: null, message: null }];
    expect(await addLeadToCrm('request', ID)).toBe('c1');
    expect(written('crm_coaches', 'insert')).toEqual([]);
    expect(written('demo_requests', 'update')).toEqual([{ crm_coach_id: 'c1' }]);
  });
});

describe('importMail', () => {
  const answer = (body: Row, status = 200) => mocks.ingest.mockResolvedValue(Response.json(body, { status }));

  it('reports what one range added', async () => {
    answer({ ok: true, inserted: 2, count: 5, full: true, sentSync: { inserted: 3, failed: false } });
    expect(await importMail('2026-03-01', '2026-03-08')).toEqual({ sent: 3, replies: 2, other: 5, full: true });
  });

  it('fails when Google refused, or when only the sent mail could not be read', async () => {
    answer({ ok: true, degraded: true, skipped: 'not-armed' });
    await expect(importMail('2026-03-01', '2026-03-08')).rejects.toThrow('Google is not letting');
    answer({ ok: true, inserted: 0, count: 0, full: false, sentSync: { inserted: 0, failed: true } });
    await expect(importMail('2026-03-01', '2026-03-08')).rejects.toThrow('could not be read');
    await expect(importMail('2026-03-08', '2026-03-01')).rejects.toThrow('Invalid dates');
  });
});
