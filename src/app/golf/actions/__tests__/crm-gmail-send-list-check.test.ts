// Gmail sends one coach at a time and checks the do-not-email list before each. When that check fails, nobody is emailed
// on a guess: the coach comes back as failed, which is what stops a batch (GmailBatchDialog.test.tsx).
import { beforeEach, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: { message: string } | null; count?: number };
const mocks = vi.hoisted(() => ({ checks: [] as Array<'clear' | 'listed' | 'down'>, send: vi.fn(async () => ({ id: 'm1' })) }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/gmail-send', () => ({ isGmailSendConfigured: () => true, sendGmailEmail: mocks.send }));
vi.mock('@/lib/crm/email-verify', () => ({ verifyEmailDeliverability: async () => ({ deliverable: true }) }));
vi.mock('@/lib/crm/unsubscribe-token', () => ({ buildUnsubUrl: (id: string) => `https://x.test/u/${id}`, canSignUnsubLinks: () => true, NO_UNSUB_KEY: 'no key' }));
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

import { sendCoachViaGmail } from '../crm-gmail-send';

const send = (body = 'Hi\n1 Example Street, Springfield, NC 27000') => sendCoachViaGmail({ coachId: 'a', words: { subject: 'Hello', body, format: 'text' }, cold: true });

beforeEach(() => { mocks.checks = []; mocks.send.mockClear(); });

it('does not send when the do-not-email list cannot be read, and says so as a failure', async () => {
  mocks.checks = ['down'];
  expect(await send()).toMatchObject({ status: 'failed', reason: expect.stringContaining('do-not-email list couldn’t be checked') });
  expect(mocks.send).not.toHaveBeenCalled();
});

it('skips a coach on the list, which lets a batch carry on', async () => {
  mocks.checks = ['listed'];
  expect(await send()).toEqual({ status: 'skipped', reason: 'They’re on the do-not-email list' });
  expect(mocks.send).not.toHaveBeenCalled();
});

it('sends to a coach who is not on it', async () => {
  expect(await send()).toEqual({ status: 'sent' });
  expect(mocks.send).toHaveBeenCalledTimes(1);
});

it('does not send a first email without a postal address', async () => {
  expect(await send('Hi')).toMatchObject({ status: 'failed', reason: expect.stringContaining('postal address') });
  expect(mocks.send).not.toHaveBeenCalled();
});
