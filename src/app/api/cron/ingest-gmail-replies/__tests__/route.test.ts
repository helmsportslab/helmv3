import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  updated: [] as Array<{ table: string; row: Record<string, unknown> }>,
  otherMail: [] as Array<Record<string, unknown>>,
  olderTries: 0,
  inbound: vi.fn(),
  sent: vi.fn(),
  coaches: [] as Row[],
  coachError: null as { message: string } | null,
  handLogged: [] as Row[],
  saved: [] as Row[],
  listDown: false,
  emailedLately: true,
  written: [] as Array<{ table: string; rows: Row[] }>,
  recorded: [] as string[],
  /** How far old mail was read. Up to now, unless a test is about it. */
  olderReadTo: null as string | null,
  wroteTo: vi.fn(),
}));

vi.mock('@/lib/cron/auth', () => ({ requireCronAuth: () => null }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (type: string, run: () => Promise<Response>) => { mocks.recorded.push(type); return run(); } }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/crm/gmail-read', async (original) => ({
  ...(await original<typeof import('@/lib/crm/gmail-read')>()),
  isGmailReadConfigured: () => true,
  listInboundMessages: mocks.inbound,
  listSentMessages: mocks.sent,
  emailAnswered: mocks.wroteTo,
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let columns = '';
      const chain: Record<string, unknown> = {};
      for (const m of ['in', 'eq', 'is', 'not', 'filter', 'limit', 'range', 'gte', 'lte', 'update', 'ilike', 'maybeSingle', 'or']) chain[m] = () => chain;
      chain.select = (c: string) => { columns = c; return chain; };
      chain.update = (row: Row) => { mocks.updated.push({ table, row }); return chain; };
      const write = (rows: Row | Row[]) => { mocks.written.push({ table, rows: [rows].flat() }); return chain; };
      chain.insert = write;
      chain.upsert = write;
      chain.then = (resolve: (r: unknown) => unknown) => {
        const result = table === 'crm_settings' ? { data: { older_mail_read_to: mocks.olderReadTo, older_mail_tries: mocks.olderTries }, error: null }
          : columns === 'message_id, reviewed' ? { data: mocks.otherMail, error: null }
          : table === 'crm_email_suppressions'
          ? mocks.listDown ? { data: null, error: { message: 'timeout' } } : { data: [{ id: 'new' }], error: null }
          : columns === 'message_id' ? { data: mocks.saved, error: null }
          : table === 'crm_coaches'
          ? { data: mocks.coachError ? null : mocks.coaches, error: mocks.coachError }
          : columns === 'id' && table === 'crm_contact_log' ? { data: mocks.emailedLately ? [{ id: 'log' }] : [], error: null }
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
const answer = (bodyText: string) => ({
  gmailId: 's1', threadId: 't1', messageIdHeader: '<stop@example.edu>', inReplyTo: null, fromAddress: 'pat@example.edu', fromAddressRaw: 'pat@example.edu', toAddresses: [], subject: 'Re: Golf stats',
  bodyText, bodyHtml: null, receivedAt: '2026-12-20T00:00:00Z', autoSubmitted: null, precedence: null, returnPath: '<pat@example.edu>', hasAutoReplyHeader: false, failedRecipients: null, deliveryStatusText: null, rawPayload: {},
  authenticationResults: 'mx.google.com; dmarc=pass (p=REJECT) header.from=example.edu',
});
const writtenTo = (table: string) => mocks.written.filter((w) => w.table === table).flatMap((w) => w.rows);

beforeEach(() => {
  mocks.inbound.mockReset().mockResolvedValue(page([]));
  mocks.sent.mockReset().mockResolvedValue(page([]));
  mocks.coaches = [{ id: 'coach-1', email: 'pat@example.edu' }];
  mocks.coachError = null;
  mocks.handLogged = [];
  mocks.saved = [];
  mocks.listDown = false;
  mocks.emailedLately = true;
  mocks.written = [];
  mocks.recorded = [];
  mocks.updated = [];
  mocks.otherMail = [];
  mocks.olderTries = 0;
  mocks.olderReadTo = new Date().toISOString();
  mocks.wroteTo.mockReset().mockResolvedValue([]);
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
    expect(await (await run()).json()).toMatchObject({ bounces: { detected: 1, suppressed: 1, coachesMarked: 1 } });
    // Anybody can send something that looks like one.
    mocks.written = [];
    mocks.emailedLately = false;
    expect(await (await run()).json()).toMatchObject({ bounces: { detected: 1, suppressed: 0, coachesMarked: 0 } });
    expect(writtenTo('crm_email_suppressions')).toEqual([]);
  });

  it('puts someone who answers STOP on the do-not-email list, and keeps their message', async () => {
    mocks.inbound.mockResolvedValue(page([answer('STOP\n\nOn Mon, Jun 1 A <a@x.test> wrote:\n> Hello')]));
    await run();
    expect(writtenTo('crm_email_suppressions')).toMatchObject([{ email: 'pat@example.edu', reason: 'unsubscribed' }]);
    expect(writtenTo('crm_replies')).toHaveLength(1);
  });

  it('leaves a STOP to a person when Gmail could not confirm who sent it, and keeps the message', async () => {
    mocks.inbound.mockResolvedValue(page([{ ...answer('STOP'), authenticationResults: 'mx.google.com; spf=pass smtp.mailfrom=a@forger.example; dmarc=fail header.from=example.edu' }]));
    await run();
    expect(writtenTo('crm_email_suppressions')).toEqual([]);
    expect(writtenTo('crm_replies')).toHaveLength(1);
  });

  it('saves what a mail app’s unsubscribe button sent, so that it is acted on once', async () => {
    mocks.inbound.mockResolvedValue(page([{ ...answer(''), subject: 'unsubscribe', autoSubmitted: 'auto-generated' }]));
    await run();
    expect(writtenTo('crm_email_suppressions')).toHaveLength(1);
    expect(writtenTo('crm_replies')).toHaveLength(1);
  });

  it('does not take our own “reply STOP”, quoted in an answer, for a request', async () => {
    mocks.inbound.mockResolvedValue(page([answer('Sounds good.\n\nOn Mon, Jun 1 A <a@x.test> wrote:\n> If you’d rather not hear from me, reply STOP.')]));
    await run();
    expect(writtenTo('crm_email_suppressions')).toEqual([]);
    expect(writtenTo('crm_replies')).toHaveLength(1);
  });

  it('leaves the message for the next run when the list could not be written', async () => {
    mocks.listDown = true;
    mocks.inbound.mockResolvedValue(page([answer('STOP')]));
    await run();
    expect(writtenTo('crm_replies')).toEqual([]);
  });

  it('acts on a request once, so someone allowed again by hand stays allowed', async () => {
    mocks.saved = [{ message_id: '<stop@example.edu>' }];
    mocks.inbound.mockResolvedValue(page([answer('STOP')]));
    await run();
    expect(writtenTo('crm_email_suppressions')).toEqual([]);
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

  it('does not log a mass email twice when it was logged under the same subject', async () => {
    mocks.handLogged = [{ coach_id: 'coach-1', contact_type: 'email', subject: 'Golf season planning', notes: 'Cold outreach: Manual Gmail send', contact_date: '2026-06-17T20:00:00Z' }];
    mocks.sent.mockResolvedValue(page([sentTo('g1', 'Golf season planning')]));
    await run();
    expect(writtenTo('crm_contact_log')).toEqual([]);
  });

  it('files an answer from another address under the coach we wrote to in that conversation', async () => {
    const other = { ...answer('Yes, call me'), fromAddress: 'pat@home.example', inReplyTo: '<ours@x.test>', authenticationResults: 'mx.google.com; dmarc=pass header.from=home.example' };
    mocks.inbound.mockResolvedValue(page([other]));
    mocks.wroteTo.mockResolvedValue(['pat@example.edu']);
    await run();
    expect(writtenTo('crm_replies')).toMatchObject([{ coach_id: 'coach-1', from_address: 'pat@home.example' }]);

    // Written to two coaches at once, so whose answer it is isn't known.
    mocks.written = [];
    mocks.coaches = [{ id: 'coach-1', email: 'pat@example.edu' }, { id: 'coach-2', email: 'sam@example.edu' }];
    mocks.wroteTo.mockResolvedValue(['pat@example.edu', 'sam@example.edu']);
    await run();
    expect(writtenTo('crm_replies')).toEqual([]);
    expect(writtenTo('crm_unmatched_inbound')).toHaveLength(1);
  });

  it('files two answers from one assistant under each coach they answer for, and lets no unconfirmed one ride along', async () => {
    const from = (n: number, over: Row = {}) => ({ ...answer(n === 1 ? 'STOP' : 'Yes'), gmailId: `g${n}`, threadId: `t${n}`, messageIdHeader: `<${n}@home.example>`, fromAddress: 'office@home.example', inReplyTo: '<ours@x.test>', authenticationResults: 'mx.google.com; dmarc=pass header.from=home.example', ...over });
    mocks.coaches = [{ id: 'coach-1', email: 'pat@example.edu' }, { id: 'coach-2', email: 'sam@example.edu' }];
    mocks.inbound.mockResolvedValue(page([from(1), from(2), from(3, { authenticationResults: 'mx.google.com; dmarc=fail header.from=home.example' })]));
    mocks.wroteTo.mockImplementation(async (thread: string) => (thread === 't1' ? ['pat@example.edu'] : ['sam@example.edu']));
    await run();
    expect(writtenTo('crm_replies').map((r) => [r.message_id, r.coach_id])).toEqual([['<1@home.example>', 'coach-1'], ['<2@home.example>', 'coach-2']]);
    expect(writtenTo('crm_unmatched_inbound').map((r) => r.message_id)).toEqual(['<3@home.example>']);
  });

  it('moves such an answer out of the other mail, and leaves one that was dealt with there', async () => {
    const other = { ...answer('Yes, call me'), fromAddress: 'pat@home.example', inReplyTo: '<ours@x.test>', authenticationResults: 'mx.google.com; dmarc=pass header.from=home.example' };
    mocks.inbound.mockResolvedValue(page([other]));
    mocks.wroteTo.mockResolvedValue(['pat@example.edu']);
    mocks.otherMail = [{ message_id: '<stop@example.edu>', reviewed: false }];
    await run();
    expect(writtenTo('crm_replies')).toHaveLength(1);
    expect(mocks.updated).toContainEqual({ table: 'crm_unmatched_inbound', row: { reviewed: true, promoted_coach_id: 'coach-1' } });

    mocks.written = [];
    mocks.otherMail = [{ message_id: '<stop@example.edu>', reviewed: true }];
    await run();
    expect(writtenTo('crm_replies')).toEqual([]);
    expect(writtenTo('crm_unmatched_inbound')).toEqual([]);
  });

  it('logs an email from Gmail when Resend sent one with the same subject that day', async () => {
    mocks.handLogged = [{ coach_id: 'coach-1', contact_type: 'email', notes: null, subject: 'Golf season planning', contact_date: '2026-06-17T20:00:00Z', resend_message_id: 'r1' }];
    mocks.sent.mockResolvedValue(page([sentTo('g1', 'Golf season planning')]));
    await run();
    expect(writtenTo('crm_contact_log')).toHaveLength(1);
  });

  describe('older mail', () => {
    it('tries a week again when a message in it could not be read, and moves on after the last try', async () => {
      mocks.olderReadTo = '2026-03-08T00:00:00.000Z';
      mocks.sent.mockImplementation(async (range: unknown) => page([], { skipped: typeof range === 'number' ? 0 : 1 }));
      await run();
      expect(writtenTo('crm_settings')).toEqual([{ id: true, older_mail_tries: 1 }]);
      mocks.written = [];
      mocks.olderTries = 5;
      await run();
      expect(writtenTo('crm_settings')).toEqual([{ id: true, older_mail_read_to: '2026-03-15T00:00:00.000Z', older_mail_tries: 0 }]);
    });

    const readTo = () => writtenTo('crm_settings').at(-1)?.older_mail_read_to;

    it('reads the next week after each scheduled run, and keeps its place', async () => {
      mocks.olderReadTo = '2026-03-08T00:00:00.000Z';
      await run();
      expect(mocks.inbound.mock.calls).toEqual([[7, 350], [{ after: Date.UTC(2026, 2, 8), before: Date.UTC(2026, 2, 15) }, 500]]);
      expect(readTo()).toBe('2026-03-15T00:00:00.000Z');
    });

    it('starts with the first outreach, and leaves the last week to the schedule', async () => {
      mocks.olderReadTo = null;
      await run();
      expect(readTo()).toBe('2026-03-08T00:00:00.000Z');
      mocks.written = [];
      mocks.olderReadTo = new Date(Date.now() - 6.5 * 86_400_000).toISOString();
      await run();
      expect(writtenTo('crm_settings')).toEqual([]);
    });

    it('takes half of a week that held more than one read can take', async () => {
      mocks.olderReadTo = '2026-03-08T00:00:00.000Z';
      mocks.sent.mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([], { listed: 500 }));
      await run();
      expect(readTo()).toBe('2026-03-11T12:00:00.000Z');
    });

    it('stays where it is when the week could not be read, or when it was asked for a range', async () => {
      mocks.olderReadTo = '2026-03-08T00:00:00.000Z';
      mocks.inbound.mockResolvedValueOnce(page([])).mockRejectedValueOnce(new Error('Gmail is down'));
      await run();
      await run('?after=2026-04-01&before=2026-04-08');
      expect(writtenTo('crm_settings')).toEqual([]);
    });
  });
});
