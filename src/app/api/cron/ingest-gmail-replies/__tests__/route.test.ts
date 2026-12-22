import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  inbound: vi.fn(),
  sent: vi.fn(),
  coaches: [] as Row[],
  coachError: null as { message: string } | null,
  handLogged: [] as Row[],
  written: [] as Array<{ table: string; rows: Row[] }>,
  recorded: [] as string[],
}));

vi.mock('@/lib/cron/auth', () => ({ requireCronAuth: () => null }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (type: string, run: () => Promise<Response>) => { mocks.recorded.push(type); return run(); } }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/crm/gmail-read', async (original) => ({
  ...(await original<typeof import('@/lib/crm/gmail-read')>()),
  isGmailReadConfigured: () => true,
  listInboundMessages: mocks.inbound,
  listSentMessages: mocks.sent,
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let columns = '';
      const chain: Record<string, unknown> = {};
      for (const m of ['in', 'eq', 'is', 'not', 'filter', 'limit', 'range', 'gte', 'lte', 'update', 'ilike', 'maybeSingle', 'or']) chain[m] = () => chain;
      chain.select = (c: string) => { columns = c; return chain; };
      const write = (rows: Row | Row[]) => { mocks.written.push({ table, rows: [rows].flat() }); return chain; };
      chain.insert = write;
      chain.upsert = write;
      chain.then = (resolve: (r: unknown) => unknown) => {
        const result = table === 'crm_coaches'
          ? { data: mocks.coachError ? null : mocks.coaches, error: mocks.coachError }
          : { data: columns.includes('contact_date') ? mocks.handLogged : [], error: null };
        return Promise.resolve(result).then(resolve);
      };
      return chain;
    },
  }),
}));

import { GET } from '../route';

const page = (messages: Row[], over: Row = {}) => ({ messages, listed: messages.length, skipped: 0, ...over });

const run = (query = '') => GET(new Request(`http://localhost/api/cron/ingest-gmail-replies${query}`));
const sentTo = (gmailId: string, subject: string, sentAt = '2026-06-17T16:00:00Z') => ({ gmailId, toAddresses: ['pat@example.edu'], subject, sentAt });
const writtenTo = (table: string) => mocks.written.filter((w) => w.table === table).flatMap((w) => w.rows);

beforeEach(() => {
  mocks.inbound.mockReset().mockResolvedValue(page([]));
  mocks.sent.mockReset().mockResolvedValue(page([]));
  mocks.coaches = [{ id: 'coach-1', email: 'pat@example.edu' }];
  mocks.coachError = null;
  mocks.handLogged = [];
  mocks.written = [];
  mocks.recorded = [];
});

describe('ingest-gmail-replies', () => {
  it('reads the last seven days on schedule, and a range of dates when given one', async () => {
    await run();
    expect(mocks.inbound).toHaveBeenLastCalledWith(7, 350);
    const range = { after: Date.UTC(2026, 2, 1), before: Date.UTC(2026, 2, 8) };
    const res = await run('?after=2026-03-01&before=2026-03-08');
    expect(mocks.inbound).toHaveBeenLastCalledWith(range, 500);
    expect(mocks.sent).toHaveBeenLastCalledWith(range, 500);
    expect(await res.json()).toMatchObject({ ok: true, window: '2026-03-01 to 2026-03-08', full: false });
  });

  it('says when a range held more than one run can read', async () => {
    // 500 found, one of which could not be fetched: still full, and one missed.
    mocks.sent.mockResolvedValue(page([], { listed: 500, skipped: 1 }));
    expect(await (await run('?after=2026-03-01&before=2026-03-08')).json()).toMatchObject({ full: true, missed: 1 });
  });

  it('does not log a sent email that was already logged by hand', async () => {
    mocks.handLogged = [{ coach_id: 'coach-1', contact_type: 'email', notes: null, subject: 'golf season planning ', contact_date: '2026-06-17T20:00:00Z' }];
    mocks.sent.mockResolvedValue(page([sentTo('g1', 'Golf season planning'), sentTo('g2', 'Your question about price')]));
    await run();
    expect(writtenTo('crm_contact_log').map((r) => r.subject)).toEqual(['Your question about price']);
  });

  it('takes a hand-logged email without a subject as the same one, but not a mass email', async () => {
    const byHand = { coach_id: 'coach-1', contact_type: 'email', subject: null, contact_date: '2026-06-17T20:00:00Z' };
    mocks.sent.mockResolvedValue(page([sentTo('g1', 'Golf season planning')]));
    mocks.handLogged = [{ ...byHand, notes: 'Sent him the price list' }];
    await run();
    expect(writtenTo('crm_contact_log')).toEqual([]);
    mocks.handLogged = [{ ...byHand, notes: 'Sent via Gmail (BCC): "Introducing GolfHelm"' }];
    await run();
    expect(writtenTo('crm_contact_log')).toHaveLength(1);
  });

  it('lets one hand-logged email stand for one message, the closest in time', async () => {
    const byHand = { coach_id: 'coach-1', contact_type: 'email', subject: null, notes: null, contact_date: '2026-06-17T16:05:00Z' };
    const first = sentTo('g1', 'Demo times');
    const answer = sentTo('g2', 'Re: Demo times', '2026-06-17T21:00:00Z');
    mocks.handLogged = [byHand];
    mocks.sent.mockResolvedValue(page([answer, first]));
    await run();
    expect(writtenTo('crm_contact_log').map((r) => r.subject)).toEqual(['Re: Demo times']);

    // The first message has its own row already, so the hand-logged one is taken.
    mocks.written = [];
    mocks.handLogged = [byHand, { ...byHand, subject: 'Demo times', contact_date: '2026-06-17T16:00:00Z', metadata: { gmail_message_id: 'g1' } }];
    mocks.sent.mockResolvedValue(page([answer]));
    await run();
    expect(writtenTo('crm_contact_log').map((r) => r.subject)).toEqual(['Re: Demo times']);
  });

  it('acts on a bounce from this week, but not on one from an imported range', async () => {
    const bounce = {
      gmailId: 'b', fromAddress: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Failure)', toAddresses: [],
      bodyText: '', receivedAt: '2026-03-02T00:00:00Z', failedRecipients: 'pat@example.edu', deliveryStatusText: null,
    };
    mocks.inbound.mockResolvedValue(page([bounce]));
    expect(await (await run('?after=2026-03-01&before=2026-03-08')).json()).toMatchObject({ bounces: { detected: 0 } });
    expect(mocks.written).toEqual([]);
    expect(await (await run()).json()).toMatchObject({ bounces: { detected: 1 } });
  });

  it('keeps an import by hand off the cron board', async () => {
    await run('?after=2026-03-01&before=2026-03-08');
    expect(mocks.recorded).toEqual([]);
    await run();
    expect(mocks.recorded).toEqual(['ingest-gmail-replies']);
  });

  it('writes nothing when coaches could not be looked up, instead of filing their replies as strangers', async () => {
    mocks.coachError = { message: 'down' };
    mocks.inbound.mockResolvedValue(page([{ gmailId: 'g', fromAddress: 'pat@example.edu', subject: 'Re: hi', toAddresses: [], bodyText: 'Yes', receivedAt: '2026-06-17T16:00:00Z' }]));
    expect((await run()).status).toBe(500);
    expect(mocks.written).toEqual([]);
  });

  it('reports that sent mail could not be read', async () => {
    mocks.sent.mockRejectedValue(new Error('gmail 500'));
    expect(await (await run()).json()).toMatchObject({ sentSync: { inserted: 0, failed: true } });
  });
});
