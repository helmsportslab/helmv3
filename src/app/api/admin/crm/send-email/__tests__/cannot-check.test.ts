// A list that can't be read is not an empty list. Each of these reads used to drop its error, and the email went out.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const COACH = '11111111-1111-4111-8111-111111111111';
const mocks = vi.hoisted(() => ({ down: '', sentToday: 0, fetch: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/require-super-admin', () => ({ checkSuperAdminAccess: async () => ({ allowed: true, context: { userId: 'admin-1', email: null } }) }));
vi.mock('@/lib/supabase/untyped', () => ({ fromUntyped: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const answer = mocks.down === table
        ? { data: null, count: null, error: { message: 'timeout' } }
        : { data: table === 'crm_coaches' ? [{ id: COACH, email_status: 'valid' }] : [], count: table === 'crm_contact_log' ? mocks.sentToday : 0, error: null };
      const query: object = new Proxy({}, {
        get: (_target, step: string) => (step === 'then' ? (resolve: (r: unknown) => unknown) => Promise.resolve(answer).then(resolve) : () => query),
      });
      return query;
    },
  }),
}));

import { POST } from '../route';

beforeEach(() => {
  mocks.down = '';
  mocks.sentToday = 0;
  mocks.fetch.mockReset();
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubEnv('RESEND_API_KEY', 'test');
  vi.stubEnv('CRM_UNSUB_SECRET', 'test');
  return () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); };
});

const send = (people = 1) => POST(new Request('http://localhost/api/admin/crm/send-email', {
  method: 'POST',
  body: JSON.stringify({ subject: 'Hello', body: 'Hi', recipients: Array.from({ length: people }, (_, i) => ({ id: COACH, email: `a${i}@x.edu`, name: 'A' })) }),
}));
const reason = async (response: Response) => ((await response.json()) as { error: string }).error;

describe('sending', () => {
  it('says what to fix when emails could not carry an unsubscribe link', async () => {
    vi.stubEnv('CRM_UNSUB_SECRET', '');
    const response = await send();
    expect(response.status).toBe(503);
    expect(await reason(response)).toContain('Add CRM_UNSUB_SECRET in Vercel');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('never goes past the day’s limit, not even by the end of a batch', async () => {
    mocks.sentToday = 499;
    const response = await send(2);
    expect(response.status).toBe(429);
    expect(await reason(response)).toContain('it has 1 left');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['crm_email_suppressions', 'do-not-email list'],
    ['crm_coaches', 'coaches'],
    ['crm_contact_log', 'day’s email count'],
  ])('sends to nobody when %s cannot be read', async (table, words) => {
    mocks.down = table;
    const response = await send();
    expect(response.status).toBe(503);
    expect(await reason(response)).toContain(`Nothing was sent, because the ${words}`);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
