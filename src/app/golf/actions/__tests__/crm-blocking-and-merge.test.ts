// What decides whether a coach can be emailed, and what a merge moves. Each case here once failed without an error.
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Call { client: 'user' | 'admin'; table: string; steps: Array<[string, ...unknown[]]> }
type Result = { data: unknown; error: { message: string } | null };
const mocks = vi.hoisted(() => ({ calls: [] as Call[], answer: (_call: Call): Result => ({ data: [], error: null }), requireAdmin: vi.fn(async () => {}) }));

/** A query that remembers every step it was given, and answers when awaited. */
function client(kind: Call['client']) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: (table: string) => {
      const call: Call = { client: kind, table, steps: [] };
      mocks.calls.push(call);
      const query: object = new Proxy({}, {
        get: (_target, step: string) =>
          step === 'then'
            ? (resolve: (r: Result) => unknown) => Promise.resolve(mocks.answer(call)).then(resolve)
            : (...args: unknown[]) => { call.steps.push([step, ...args]); return query; },
      });
      return query;
    },
  };
}
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/require-crm-admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client('user') }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client('admin') }));

import { mergeCoaches } from '../crm-dedup';
import { getSuppressions, removeSuppression } from '../crm-foundations';

const step = (call: Call, name: string) => call.steps.find(([s]) => s === name)?.slice(1);
const writes = () => mocks.calls.filter((c) => step(c, 'update') || step(c, 'insert') || step(c, 'delete'));

beforeEach(() => {
  mocks.calls = [];
  mocks.requireAdmin.mockReset().mockResolvedValue(undefined);
  mocks.answer = () => ({ data: [], error: null });
});

describe('the do-not-email list', () => {
  it('looks a big selection up in parts, and gives back every match', async () => {
    const emails = Array.from({ length: 450 }, (_, i) => `c${i}@x.edu`);
    mocks.answer = (call) => ({ data: [{ email: (step(call, 'in')![1] as string[])[0] }], error: null });
    const rows = await getSuppressions(emails);
    const asked = mocks.calls.map((c) => step(c, 'in')![1] as string[]);
    expect(asked.flat()).toEqual(emails);
    expect(Math.max(...asked.map((part) => part.length))).toBeLessThanOrEqual(200);
    expect(rows.map((r) => r.email)).toEqual(['c0@x.edu', 'c200@x.edu', 'c400@x.edu']);
  });

  it('fails when any part fails, instead of holding nobody back', async () => {
    mocks.answer = (call) => ((step(call, 'in')![1] as string[]).includes('c300@x.edu') ? { data: null, error: { message: 'URI too long' } } : { data: [], error: null });
    await expect(getSuppressions(Array.from({ length: 450 }, (_, i) => `c${i}@x.edu`))).rejects.toThrow('URI too long');
  });

  /** Allows one entry again. `coaches` are the blocked records the address finds. */
  const allow = async (entry: { email: string; reason: string }, { others = [], coaches = [], fails }: { others?: Array<{ reason: string }>; coaches?: Array<{ id: string; email: string; email_status: string }>; fails?: string } = {}) => {
    mocks.answer = (call) => {
      const change = step(call, 'update') ? 'update' : step(call, 'delete') ? 'delete' : 'select';
      if (fails === `${call.table} ${change}`) return { data: null, error: { message: 'down' } };
      if (change !== 'select') return { data: null, error: null };
      return { data: call.table === 'crm_coaches' ? coaches : step(call, 'maybeSingle') ? entry : others, error: null };
    };
    return removeSuppression('s1');
  };
  const changed = () => writes().map((c) => [c.table, step(c, 'update') ? step(c, 'in') : step(c, 'eq')]);

  it('lets a coach whose address bounced be emailed again, and nobody with a similar address', async () => {
    const coaches = [{ id: 'pat', email: 'Pat_Lee@x.edu', email_status: 'bounced' }, { id: 'other', email: 'patXlee@x.edu', email_status: 'bounced' }];
    expect(await allow({ email: 'pat_lee@x.edu', reason: 'hard_bounce' }, { coaches })).toEqual({ still: null });
    expect(changed()).toEqual([['crm_coaches', ['id', ['pat']]], ['crm_email_suppressions', ['id', 's1']]]);
    expect(step(writes()[0]!, 'update')![0]).toMatchObject({ email_status: 'valid' });
  });

  it.each([['manual'], ['hard_bounce']])('never undoes an unsubscribe by allowing a %s entry', async (reason) => {
    const coaches = [{ id: 'pat', email: 'pat@x.edu', email_status: 'unsubscribed' }];
    expect(await allow({ email: 'pat@x.edu', reason }, { coaches })).toEqual({ still: 'unsubscribed' });
    expect(changed()).toEqual([['crm_email_suppressions', ['id', 's1']]]);
  });

  it('says what else blocks an address that is on the list twice', async () => {
    const coaches = [{ id: 'pat', email: 'pat@x.edu', email_status: 'bounced' }];
    expect(await allow({ email: 'pat@x.edu', reason: 'hard_bounce' }, { coaches, others: [{ reason: 'invalid' }] })).toEqual({ still: 'invalid' });
    expect(changed()).toEqual([['crm_email_suppressions', ['id', 's1']]]);
  });

  it('keeps the entry when the coach record could not be cleared, so it can be tried again', async () => {
    const coaches = [{ id: 'pat', email: 'pat@x.edu', email_status: 'bounced' }];
    await expect(allow({ email: 'pat@x.edu', reason: 'hard_bounce' }, { coaches, fails: 'crm_coaches update' })).rejects.toThrow('clear their coach record');
    expect(writes().some((c) => step(c, 'delete'))).toBe(false);
  });

  it.each(['crm_email_suppressions select', 'crm_coaches select'])('changes nothing when it cannot read first (%s)', async (fails) => {
    await expect(allow({ email: 'pat@x.edu', reason: 'hard_bounce' }, { fails })).rejects.toThrow('down');
    expect(writes()).toEqual([]);
  });
});

describe('mergeCoaches', () => {
  const pair = (keep: string | null, merge: string | null) => (call: Call): Result =>
    call.table === 'crm_coaches' && step(call, 'select')
      ? { data: [{ id: 'keep', is_archived: false, last_contacted_at: keep }, { id: 'gone', is_archived: false, last_contacted_at: merge }], error: null }
      : { data: [], error: null };
  const ids = { keep_id: 'keep', merge_id: 'gone' };

  it('moves the demo requests, demo visits, email events and stage history too, past row security', async () => {
    mocks.answer = pair(null, null);
    await mergeCoaches(ids);
    const moved = writes().filter((c) => c.client === 'admin').map((c) => [c.table, step(c, 'update')![0], step(c, 'eq')]);
    expect(moved).toEqual([
      ['demo_requests', { crm_coach_id: 'keep' }, ['crm_coach_id', 'gone']],
      ['golf_demo_sessions', { crm_coach_id: 'keep' }, ['crm_coach_id', 'gone']],
      ['baseball_demo_sessions', { crm_coach_id: 'keep' }, ['crm_coach_id', 'gone']],
      ['crm_unmatched_inbound', { promoted_coach_id: 'keep' }, ['promoted_coach_id', 'gone']],
      ['email_events', { coach_id: 'keep' }, ['coach_id', 'gone']],
      ['crm_booking_opens', { coach_id: 'keep' }, ['coach_id', 'gone']],
      ['crm_demo_opens', { coach_id: 'keep' }, ['coach_id', 'gone']],
      ['crm_stage_transitions', { coach_id: 'keep' }, ['coach_id', 'gone']],
      ['crm_school_answers', { coach_id: 'keep' }, ['coach_id', 'gone']],
    ]);
    expect(writes().some((c) => c.table === 'crm_events' && c.client === 'user')).toBe(true);
  });

  it('keeps whichever contact date is later', async () => {
    const dates = () => writes().filter((c) => c.table === 'crm_coaches').map((c) => (step(c, 'update')![0] as { last_contacted_at?: string }).last_contacted_at).filter(Boolean);
    mocks.answer = pair('2026-01-01T00:00:00Z', '2026-06-01T00:00:00Z');
    await mergeCoaches(ids);
    expect(dates()).toEqual(['2026-06-01T00:00:00Z']);
    mocks.calls = [];
    mocks.answer = pair('2026-06-01T00:00:00Z', '2026-01-01T00:00:00Z');
    await mergeCoaches(ids);
    expect(dates()).toEqual([]);
  });

  it('does not archive the duplicate when something did not move', async () => {
    const both = pair(null, null);
    mocks.answer = (call) => (call.table === 'demo_requests' ? { data: null, error: { message: 'down' } } : both(call));
    await expect(mergeCoaches(ids)).rejects.toThrow(/partial merge.*demo_requests \(down\)/s);
    expect(writes().some((c) => (step(c, 'update')?.[0] as { is_archived?: boolean } | undefined)?.is_archived)).toBe(false);
  });

  it('writes nothing for someone who is not an admin', async () => {
    mocks.requireAdmin.mockRejectedValue(new Error('Forbidden'));
    await expect(mergeCoaches(ids)).rejects.toThrow('Forbidden');
    expect(mocks.calls).toEqual([]);
  });
});
