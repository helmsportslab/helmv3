import { beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({ log: null as Row | null, template: null as Row | null, resend: vi.fn(), byId: vi.fn(), find: vi.fn(), admin: vi.fn(async () => ({ userId: 'admin-1' })) }));
vi.mock('resend', () => ({ Resend: class { emails = { get: mocks.resend }; } }));
vi.mock('@/lib/crm/require-crm-admin', () => ({ requireAdmin: mocks.admin }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/gmail-read', async (original) => ({ ...(await original<typeof import('@/lib/crm/gmail-read')>()), isGmailReadConfigured: () => true, readSentEmail: mocks.byId, findSentEmail: mocks.find }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: table === 'crm_contact_log' ? mocks.log : mocks.template, error: null }) };
      return query;
    },
  }),
}));

import { getSentEmail } from '../crm-sent-email';

const TEMPLATE = '11111111-1111-4111-8111-111111111111';
const log = (over: Row = {}): Row => ({ subject: 'Golf stats', notes: null, contact_date: '2026-04-02T15:00:00Z', resend_message_id: null, metadata: null, crm_coaches: { id: 'a', name: 'Pat Doe', email: 'pat@x.edu', school: 'Lakeside', title: null, conference: null, division: null, program: null }, ...over });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  mocks.log = log();
  mocks.template = { subject: 'S', body: 'Hi {first_name}', format: 'text' };
  mocks.resend.mockResolvedValue({ data: null, error: { message: 'not found' } });
  mocks.byId.mockResolvedValue(null);
  mocks.find.mockResolvedValue(null);
});

it('reads an email where it was sent from', async () => {
  mocks.log = log({ resend_message_id: 'r1' });
  mocks.resend.mockResolvedValue({ data: { text: null, html: '<p>Hello Pat</p>' } });
  expect(await getSentEmail('l1')).toEqual({ text: 'Hello Pat', from: 'resend' });
  mocks.log = log({ metadata: { gmail_message_id: 'g1' } });
  mocks.byId.mockResolvedValue({ text: 'From Gmail', html: null });
  expect(await getSentEmail('l1')).toEqual({ text: 'From Gmail', from: 'gmail' });
});

it('looks a mass email up by its subject and day, since the log has no id for it', async () => {
  mocks.find.mockResolvedValue({ text: 'To everyone', html: null });
  expect(await getSentEmail('l1')).toEqual({ text: 'To everyone', from: 'gmail' });
  expect(mocks.find).toHaveBeenCalledWith({ subject: 'Golf stats', at: '2026-04-02T15:00:00Z', to: 'pat@x.edu' });
});

it('falls back to its template, and says so', async () => {
  mocks.log = log({ resend_message_id: 'r1', metadata: { template_id: TEMPLATE } });
  expect(await getSentEmail('l1')).toEqual({ text: 'Hi Pat', from: 'template' });
});

it('says when the words aren’t kept, or the row is gone', async () => {
  expect(await getSentEmail('l1')).toEqual({ error: expect.stringContaining('aren’t kept') });
  mocks.log = null;
  expect(await getSentEmail('l1')).toEqual({ error: expect.stringContaining('isn’t on record') });
});

it('is for admins', async () => {
  mocks.admin.mockRejectedValueOnce(new Error('Not allowed'));
  await expect(getSentEmail('l1')).rejects.toThrow('Not allowed');
});
