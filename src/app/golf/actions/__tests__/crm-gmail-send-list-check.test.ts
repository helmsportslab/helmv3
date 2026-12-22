// Gmail sends one coach at a time and checks the do-not-email list before each. When that check fails, nobody is emailed
// on a guess, and whoever was already sent to is still reported.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: { message: string } | null; count?: number };
const mocks = vi.hoisted(() => ({ checks: [] as Array<'clear' | 'listed' | 'down'>, send: vi.fn(async () => ({ id: 'm1' })) }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/gmail-send', () => ({ isGmailSendConfigured: () => true, sendGmailEmail: mocks.send }));
vi.mock('@/lib/crm/email-verify', () => ({ verifyEmailDeliverability: async () => ({ deliverable: true }) }));
vi.mock('@/lib/crm/unsubscribe-token', () => ({ applyUnsubTag: (body: string) => body }));
vi.mock('@/lib/crm/outreach-headers', () => ({ buildListUnsubscribeHeaders: () => ({}) }));

const coach = (id: string) => ({ id, name: `Coach ${id}`, email: `${id}@x.edu`, email_status: 'valid', status: 'new_lead', school: `School ${id}`, role_level: 'head_coach', is_primary_contact: true, last_contacted_at: null, title: null, conference: null, division: null });
const rows = [coach('a'), coach('b'), coach('c')];

function answer(table: string, single: boolean): Result {
  if (table === 'users') return { data: { role: 'admin' }, error: null };
  if (table === 'crm_email_templates') return { data: { subject: 'Hello', body: 'Hi', format: 'text', usage_count: 0 }, error: null };
  if (table === 'crm_coaches') return { data: single ? rows[0] : rows, error: null };
  if (table === 'crm_email_suppressions') {
    const check = mocks.checks.shift() ?? 'clear';
    return check === 'down' ? { data: null, error: { message: 'timeout' } } : { data: check === 'listed' ? [{ id: 's' }] : [], error: null };
  }
  return { data: [], error: null, count: 0 };
}
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    rpc: async () => ({ data: null, error: null }),
    from: (table: string) => {
      let single = false;
      const query: object = new Proxy({}, {
        get: (_target, step: string) =>
          step === 'then'
            ? (resolve: (r: Result) => unknown) => Promise.resolve(answer(table, single)).then(resolve)
            : () => { if (step === 'single' || step === 'maybeSingle') single = true; return query; },
      });
      return query;
    },
  }),
}));

import { sendCoachViaGmail, sendNextBatchViaGmail } from '../crm-gmail-send';

/** The batch waits between emails, as a person would. */
const finish = async <T,>(work: Promise<T>): Promise<T> => { await vi.runAllTimersAsync(); return work; };

beforeEach(() => { vi.useFakeTimers(); mocks.checks = []; mocks.send.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('when the do-not-email list cannot be read', () => {
  it('does not send to one coach', async () => {
    mocks.checks = ['down'];
    const result = await finish(sendCoachViaGmail({ coach_id: 'a', subject: 'Hello', body: 'Hi', format: 'text' } as Parameters<typeof sendCoachViaGmail>[0]));
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('do-not-email list couldn’t be checked') });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('stops a batch there, and still says who was sent to', async () => {
    mocks.checks = ['clear', 'down'];
    const result = await finish(sendNextBatchViaGmail({ limit: 3, templateId: 't' }));
    expect(result).toMatchObject({ ok: false, sent: 1, details: [{ status: 'sent' }], error: expect.stringContaining('The rest weren’t sent.') });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});

it('skips a coach on the list and carries on', async () => {
  mocks.checks = ['listed'];
  expect(await finish(sendNextBatchViaGmail({ limit: 3, templateId: 't' }))).toMatchObject({ ok: true, sent: 2, skipped: 1 });
});
