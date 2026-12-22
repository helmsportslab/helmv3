// Sending the email someone is due. It leaves from a real mailbox, so every way it must not go twice, or at all, is here.
import { beforeEach, expect, it, vi } from 'vitest';
import type { NextEmail } from '@/lib/crm/sequence-step';

const mocks = vi.hoisted(() => ({
  send: vi.fn(async (_mail: { text: string; html?: string; extraHeaders?: Record<string, string> }) => ({ id: 'm1' })),
  claim: vi.fn(async () => true),
  next: vi.fn(),
  stop: vi.fn(async () => {}),
  finish: vi.fn(async () => {}),
  moveOn: vi.fn(async () => {}),
  wait: vi.fn(async () => {}),
  release: vi.fn(async () => {}),
  active: true,
  thisWeek: 0,
  today: 0,
  logged: [] as Array<Record<string, unknown>>,
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/require-crm-admin', () => ({ requireAdmin: async () => ({ userId: 'admin-1' }) }));
vi.mock('@/lib/crm/gmail-send', () => ({ isGmailSendConfigured: () => true, sendGmailEmail: mocks.send }));
vi.mock('@/lib/crm/email-verify', () => ({ verifyEmailDeliverability: async () => ({ deliverable: true }) }));
vi.mock('@/lib/crm/unsubscribe-token', () => ({ buildUnsubUrl: (id: string) => `https://x.test/u/${id}`, applyUnsubTag: (text: string) => text, canSignUnsubLinks: () => true, NO_UNSUB_KEY: 'no key' }));
vi.mock('@/lib/crm/outreach-headers', () => ({ buildListUnsubscribeHeaders: () => ({ 'List-Unsubscribe': '<u>' }) }));
vi.mock('@/lib/crm/sequence-step', async (original) => ({
  ...(await original<object>()),
  claimEnrollment: mocks.claim, nextEmail: mocks.next, stopInSequence: mocks.stop, finishSequence: mocks.finish, moveOn: mocks.moveOn, waitDays: mocks.wait, releaseEnrollment: mocks.release,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      let gmailOnly = false;
      const answer = () => {
        if (table === 'crm_sequence_enrollments') return { data: { id: 'e1', sequence_id: 's1', coach_id: 'c1', status: 'active', current_step: 0, crm_sequences: { is_active: mocks.active } }, error: null };
        if (table === 'crm_contact_log') return { data: null, error: null, count: gmailOnly ? mocks.today : mocks.thisWeek };
        return { data: table === 'crm_email_suppressions' ? [] : null, error: null };
      };
      const query: object = new Proxy({}, {
        get: (_target, step: string) =>
          step === 'then' ? (resolve: (r: unknown) => unknown) => Promise.resolve(answer()).then(resolve)
          : (...args: unknown[]) => {
              if (args[0] === 'metadata->>channel') gmailOnly = true;
              if (step === 'insert') mocks.logged.push(args[0] as Record<string, unknown>);
              return query;
            },
      });
      return query;
    },
  }),
}));

import { sendSequenceEmail } from '../crm-gmail-send';

const due = (over: Partial<Extract<NextEmail, { kind: 'send' }>> = {}): NextEmail => ({
  kind: 'send', sent: false, waitHours: 72,
  coach: { id: 'c1', name: 'Pat Lee', email: 'pat@x.edu', email_status: 'valid', status: 'new_lead', is_archived: false, last_contacted_at: null },
  step: { id: 'st1', step_order: 1, template_id: null, subject_override: 'Hello', body_override: 'Hi Pat,' },
  words: { subject: 'Hello', body: 'Hi Pat,\n\nNick\n1 Example Street, Springfield, NC 27000', format: 'text' },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claim.mockResolvedValue(true);
  mocks.moveOn.mockResolvedValue(undefined);
  mocks.next.mockResolvedValue(due());
  Object.assign(mocks, { active: true, thisWeek: 0, today: 0, logged: [] });
});

it('sends the words as written, with a way out, writes it down and moves them on', async () => {
  expect(await sendSequenceEmail('e1')).toEqual({ status: 'sent' });
  const mail = mocks.send.mock.calls[0]![0];
  expect(mail).toMatchObject({ to: 'pat@x.edu', subject: 'Hello', extraHeaders: { 'List-Unsubscribe': '<u>' } });
  expect(mail.text.match(/Hi Pat/g)).toHaveLength(1);
  expect(mocks.logged[0]).toMatchObject({ coach_id: 'c1', metadata: { channel: 'gmail_api', sequence_enrollment_id: 'e1', sequence_step_order: 1 } });
  expect(mocks.moveOn).toHaveBeenCalled();
});

it('does not send when somebody else has the turn, or when it already went', async () => {
  mocks.claim.mockResolvedValueOnce(false);
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'skipped' });
  mocks.next.mockResolvedValue(due({ sent: true }));
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'skipped', reason: 'They already have email 1' });
  expect(mocks.moveOn).toHaveBeenCalledTimes(1);
  expect(mocks.send).not.toHaveBeenCalled();
});

it('takes out whoever shouldn’t get it, and says why', async () => {
  mocks.next.mockResolvedValue({ kind: 'stop', reason: 'unsubscribed', why: 'They unsubscribed' });
  expect(await sendSequenceEmail('e1')).toEqual({ status: 'skipped', reason: 'They unsubscribed, so they’re out of the sequence' });
  expect(mocks.stop).toHaveBeenCalledWith(expect.anything(), 'e1', 'unsubscribed');
  expect(mocks.send).not.toHaveBeenCalled();
});

it('makes a first email wait a week when they were contacted this week', async () => {
  mocks.thisWeek = 1;
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'skipped', reason: expect.stringContaining('waits a week') });
  expect(mocks.wait).toHaveBeenCalledWith(expect.anything(), 'e1', 7);
  expect(mocks.send).not.toHaveBeenCalled();
});

it('stops the batch when the sequence is off, the day is full, or something can’t be read', async () => {
  mocks.active = false;
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'failed' });
  mocks.active = true;
  mocks.today = 50;
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'failed', reason: expect.stringContaining('tomorrow') });
  mocks.today = 0;
  mocks.next.mockRejectedValue(new Error('timeout'));
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'failed' });
  expect(mocks.send).not.toHaveBeenCalled();
});

it('still counts as sent when only their place in the sequence didn’t save', async () => {
  mocks.moveOn.mockRejectedValue(new Error('timeout'));
  expect(await sendSequenceEmail('e1')).toEqual({ status: 'sent' });
});

it('puts them back in line when Gmail refuses, so trying again finds them', async () => {
  mocks.send.mockRejectedValueOnce(new Error('Gmail 429'));
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'failed' });
  expect(mocks.release).toHaveBeenCalledTimes(1);
  // Once it has gone, nothing puts them back, whatever fails after.
  mocks.release.mockClear();
  mocks.moveOn.mockRejectedValueOnce(new Error('down'));
  expect(await sendSequenceEmail('e1')).toEqual({ status: 'sent' });
  expect(mocks.release).not.toHaveBeenCalled();
});

it('does not send a sales email without a postal address', async () => {
  mocks.next.mockResolvedValue(due({ words: { subject: 'Hello', body: 'Hi Pat,\n\nNick', format: 'text' } }));
  expect(await sendSequenceEmail('e1')).toMatchObject({ status: 'failed', reason: expect.stringContaining('postal address') });
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.release).toHaveBeenCalledTimes(1);
});
