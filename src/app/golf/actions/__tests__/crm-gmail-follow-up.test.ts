// A follow-up goes into the conversation the last email started, and only to someone who had time to answer and didn't.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  send: vi.fn(async (_mail: Record<string, unknown>) => ({ id: 'm2', threadId: 't1' })),
  before: vi.fn(),
  logs: [] as Row[],
  answersError: null as { message: string } | null,
  enrolled: [] as Row[],
  answers: [] as Row[],
  written: [] as Row[],
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/gmail-send', () => ({ isGmailSendConfigured: () => true, sendGmailEmail: mocks.send }));
vi.mock('@/lib/crm/gmail-read', async (original) => ({ ...(await original<typeof import('@/lib/crm/gmail-read')>()), isGmailReadConfigured: () => true, readSentEmail: mocks.before }));
vi.mock('@/lib/crm/email-verify', () => ({ verifyEmailDeliverability: async () => ({ deliverable: true }) }));
vi.mock('@/lib/crm/unsubscribe-token', () => ({ buildUnsubUrl: (id: string) => `https://x.test/u/${id}`, canSignUnsubLinks: () => true, NO_UNSUB_KEY: 'no key' }));
vi.mock('@/lib/crm/outreach-headers', () => ({ buildListUnsubscribeHeaders: () => ({ 'List-Unsubscribe': '<https://x.test/u/a>' }) }));

// Honours its filters, so a query that asks for the wrong rows gets the wrong answer here too.
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows: Row[] = ({ crm_contact_log: mocks.logs, v_crm_answers: mocks.answers, crm_sequence_enrollments: mocks.enrolled } as Record<string, Row[]>)[table]!;
      const query = {
        select: () => query,
        order: () => query,
        in: (key: string, values: unknown[]) => { rows = rows.filter((r) => values.includes(r[key])); return query; },
        eq: (key: string, value: unknown) => { rows = rows.filter((r) => r[key] === value); return query; },
        neq: (key: string, value: unknown) => { rows = rows.filter((r) => r[key] !== value); return query; },
        range: async (from: number, to: number) => (table === 'v_crm_answers' && mocks.answersError ? { data: null, error: mocks.answersError } : { data: rows.slice(from, to + 1), error: null }),
      };
      return query;
    },
  }),
}));

const coach = { id: 'a', name: 'Pat Doe', email: 'a@x.edu', email_status: 'valid', status: 'contacted', school: 'Lakeside', role_level: 'head_coach', is_primary_contact: true, last_contacted_at: null as string | null, title: null, conference: null, division: null };
const down: Row[] = [];
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    rpc: async () => ({ data: null, error: null }),
    from: (table: string) => {
      let columns = '';
      const query: object = new Proxy({}, {
        get: (_target, step: string) => {
          if (step === 'then') {
            const data = table === 'users' ? { role: 'admin' } : table === 'crm_coaches' ? (columns === 'id, email, last_contacted_at' ? [coach, { ...coach, id: 'b', email: 'b@x.edu' }] : coach) : table === 'crm_settings' ? null
              : table === 'crm_email_suppressions' && columns === 'email' ? down : [];
            return (resolve: (r: unknown) => unknown) => Promise.resolve({ data, error: null, count: 0 }).then(resolve);
          }
          return (arg: unknown) => {
            if (step === 'select') columns = String(arg);
            if (step === 'insert' && table === 'crm_contact_log') mocks.written.push(arg as Row);
            return query;
          };
        },
      });
      return query;
    },
  }),
}));

import { sendCoachViaGmail, whoToFollowUp } from '../crm-gmail-send';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const email = (days: number, metadata: Row = { gmail_message_id: 'g1' }) => ({ coach_id: 'a', contact_type: 'email', contact_date: ago(days), subject: 'Golf stats at Lakeside', metadata });
const follow = (body = 'Hi\n1 Example Street, Springfield, NC 27000') => sendCoachViaGmail({ coachId: 'a', words: { subject: 'Following up', body, format: 'text' }, followUp: true });

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks, { logs: [email(10)], answers: [], answersError: null, enrolled: [], written: [] });
  coach.last_contacted_at = null;
  down.length = 0;
  mocks.before.mockResolvedValue({ threadId: 't1', messageIdHeader: '<one@x.test>', subject: 'Golf stats at Lakeside', text: 'Hi', html: null });
});

describe('a follow-up', () => {
  it('goes under the last email, with a way out, and is marked as one', async () => {
    expect(await follow()).toEqual({ status: 'sent' });
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      subject: 'Re: Golf stats at Lakeside',
      threadId: 't1',
      extraHeaders: { 'List-Unsubscribe': '<https://x.test/u/a>', 'In-Reply-To': '<one@x.test>', References: '<one@x.test>' },
    }));
    expect(mocks.written).toEqual([expect.objectContaining({ metadata: expect.objectContaining({ follow_up: true, gmail_thread_id: 't1' }) })]);
  });

  it.each([
    ['the last one didn’t go from Gmail', [email(10, {})], undefined],
    ['the last one is months old', [email(90)], undefined],
    ['the last one can’t be read', [email(10)], new Error('Gmail is down')],
  ])('is an email of its own when %s', async (_why, logs, failure) => {
    mocks.logs = logs;
    if (failure) mocks.before.mockRejectedValue(failure);
    expect(await follow()).toEqual({ status: 'sent' });
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Following up', threadId: undefined }));
  });

  it.each([
    ['They wrote back, so answer them yourself', { answers: [{ coach_id: 'a', kind: 'reply' }] }],
    ['They asked for a demo, so answer them yourself', { answers: [{ coach_id: 'a', kind: 'request' }] }],
    ['They toured the demo, so write to them yourself', { answers: [{ coach_id: 'a', kind: 'visit' }] }],
    ['They looked at your times, so write to them yourself', { answers: [{ coach_id: 'a', kind: 'times' }] }],
    ['They have had a meeting or have one coming, so write to them yourself', { answers: [{ coach_id: 'a', kind: 'visit' }, { coach_id: 'a', kind: 'booked' }] }],
    ['A sequence is emailing them', { enrolled: [{ coach_id: 'a', status: 'active', next_send_at: new Date(Date.now() + 86_400_000).toISOString() }] }],
    ['They never had an email to follow up on', { logs: [] }],
    ['They never had an email to follow up on', { logs: [{ ...email(10), contact_type: 'call' }] }],
    ['Contacted in the last 4 days', { logs: [email(10), { ...email(1), contact_type: 'call' }] }],
    ['Contacted in the last 4 days', { logs: [email(2)] }],
    ['They’ve had two follow-ups', { logs: [email(10, { follow_up: true }), email(20, { follow_up: true }), email(30)] }],
  ])('is not sent when: %s', async (reason, state) => {
    Object.assign(mocks, state);
    expect(await follow()).toEqual({ status: 'skipped', reason });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('is not sent when what they did can’t be read', async () => {
    mocks.answersError = { message: 'timeout' };
    expect(await follow()).toMatchObject({ status: 'failed' });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('counts an email whose log entry failed to save', async () => {
    coach.last_contacted_at = ago(1);
    expect(await follow()).toEqual({ status: 'skipped', reason: 'Contacted in the last 4 days' });
  });

  it('takes no notice of what others did', async () => {
    mocks.answers = [{ coach_id: 'b', kind: 'reply' }];
    expect(await follow()).toEqual({ status: 'sent' });
  });

  it('is offered only to who can get one, with the subject it will have', async () => {
    mocks.logs = [email(10), { ...email(10, { gmail_message_id: 'g2', follow_up: true }), coach_id: 'b' }, { ...email(20, { follow_up: true }), coach_id: 'b' }];
    expect(await whoToFollowUp(['a', 'b'])).toEqual({ a: { gmailId: 'g1', subject: 'Golf stats at Lakeside' }, b: { skip: 'They’ve had two follow-ups' } });
    down.push({ email: 'a@x.edu' });
    expect(await whoToFollowUp(['a'])).toMatchObject({ a: { skip: 'They’re on the do-not-email list' } });
  });

  it('needs a postal address like any outreach', async () => {
    expect(await follow('Hi')).toMatchObject({ status: 'failed', reason: expect.stringContaining('postal address') });
  });
});
