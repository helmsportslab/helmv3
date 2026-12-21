import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  inbound: vi.fn(),
  sent: vi.fn(),
  coaches: [] as Row[],
  coachError: null as { message: string } | null,
  handLogged: [] as Row[],
  written: [] as Array<{ table: string; rows: Row[] }>,
}));

vi.mock('@/lib/cron/auth', () => ({ requireCronAuth: () => null }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (_type: string, run: () => Promise<Response>) => run() }));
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
      for (const m of ['in', 'eq', 'is', 'not', 'filter', 'limit', 'range']) chain[m] = () => chain;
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

const run = (query = '') => GET(new Request(`http://localhost/api/cron/ingest-gmail-replies${query}`));
const sentTo = (gmailId: string, subject: string) => ({ gmailId, toAddresses: ['pat@example.edu'], subject, sentAt: '2026-06-17T16:00:00Z' });
const writtenTo = (table: string) => mocks.written.filter((w) => w.table === table).flatMap((w) => w.rows);

beforeEach(() => {
  mocks.inbound.mockReset().mockResolvedValue([]);
  mocks.sent.mockReset().mockResolvedValue([]);
  mocks.coaches = [{ id: 'coach-1', email: 'pat@example.edu' }];
  mocks.coachError = null;
  mocks.handLogged = [];
  mocks.written = [];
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
    mocks.sent.mockResolvedValue(Array.from({ length: 500 }, (_, i) => ({ ...sentTo(`g${i}`, 'Hi'), toAddresses: [] })));
    expect(await (await run('?after=2026-03-01&before=2026-03-08')).json()).toMatchObject({ full: true });
  });

  it('does not log a sent email that was already logged by hand', async () => {
    mocks.handLogged = [{ coach_id: 'coach-1', subject: 'golf season planning ', contact_date: '2026-06-17T20:00:00Z' }];
    mocks.sent.mockResolvedValue([sentTo('g1', 'Golf season planning'), sentTo('g2', 'Your question about price')]);
    await run();
    expect(writtenTo('crm_contact_log').map((r) => r.subject)).toEqual(['Your question about price']);
  });

  it('writes nothing when coaches could not be looked up, instead of filing their replies as strangers', async () => {
    mocks.coachError = { message: 'down' };
    mocks.inbound.mockResolvedValue([{ gmailId: 'g', fromAddress: 'pat@example.edu', subject: 'Re: hi', toAddresses: [], bodyText: 'Yes', receivedAt: '2026-06-17T16:00:00Z' }]);
    expect((await run()).status).toBe(500);
    expect(mocks.written).toEqual([]);
  });

  it('reports that sent mail could not be read', async () => {
    mocks.sent.mockRejectedValue(new Error('gmail 500'));
    expect(await (await run()).json()).toMatchObject({ sentSync: { inserted: 0, failed: true } });
  });
});
