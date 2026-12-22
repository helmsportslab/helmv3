import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  steps: {} as Record<string, Array<[string, ...unknown[]]>>,
  sentTo: { data: [] as Array<{ resend_message_id: string }> | null, error: null as { message: string } | null },
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: (table: string) => {
      const query: object = new Proxy({}, {
        get: (_target, step: string) => {
          if (step === 'single') return async () => ({ data: { role: 'admin' } });
          if (step === 'then') return (resolve: (r: unknown) => unknown) => Promise.resolve(table === 'email_events' ? mocks.sentTo : { data: [], error: null, count: 0 }).then(resolve);
          return (...args: unknown[]) => { (mocks.steps[table] ??= []).push([step, ...args]); return query; };
        },
      });
      return query;
    },
  }),
}));

import { getEmailsList } from '../resend-activity';

const ors = () => (mocks.steps.emails ?? []).filter(([step]) => step === 'or').map(([, filter]) => filter);

beforeEach(() => { mocks.steps = {}; mocks.sentTo = { data: [], error: null }; });

describe('getEmailsList', () => {
  it('finds part of an address, which the address list itself can’t match', async () => {
    mocks.sentTo.data = [{ resend_message_id: 'm1' }, { resend_message_id: 'm2' }, { resend_message_id: 'm1' }];
    await getEmailsList({ search: 'lakeside' });
    expect(mocks.steps.email_events).toContainEqual(['ilike', 'recipient_email', '%lakeside%']);
    expect(ors()).toEqual(['subject.ilike.%lakeside%,from_address.ilike.%lakeside%,to_addresses.cs.{lakeside},resend_message_id.in.(m1,m2)']);
  });

  it('keeps what is typed out of the filter’s own syntax', async () => {
    await getEmailsList({ search: 'a),id.not.is.null,(b' });
    expect(ors()).toEqual(['subject.ilike.%aid.not.is.nullb%,from_address.ilike.%aid.not.is.nullb%,to_addresses.cs.{aid.not.is.nullb}']);
  });

  it('counts an email as recent the way the totals above the list do', async () => {
    await getEmailsList({ since: '2026-12-14T00:00:00Z' });
    expect(ors()).toEqual(['sent_at.gte.2026-12-14T00:00:00Z,first_seen_at.gte.2026-12-14T00:00:00Z']);
  });

  it('says when more addresses matched than it can look up', async () => {
    mocks.sentTo.data = Array.from({ length: 500 }, (_, i) => ({ resend_message_id: `m${i}` }));
    expect((await getEmailsList({ search: '.edu' })).cut).toBe(true);
    mocks.sentTo.data = [{ resend_message_id: 'm1' }];
    expect((await getEmailsList({ search: 'lakeside' })).cut).toBe(false);
  });

  it('says a search failed instead of showing no emails', async () => {
    mocks.sentTo = { data: null, error: { message: 'down' } };
    await expect(getEmailsList({ search: 'lakeside' })).rejects.toThrow('The search didn’t work.');
  });
});
