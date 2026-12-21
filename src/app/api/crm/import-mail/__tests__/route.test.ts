import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ admin: vi.fn(), ingest: vi.fn() }));
vi.mock('@/lib/crm/require-crm-admin', () => ({ requireCrmAdmin: mocks.admin }));
vi.mock('@/app/api/cron/ingest-gmail-replies/route', () => ({ GET: mocks.ingest }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));

import { POST } from '../route';

const post = async (after = '2026-03-01', before = '2026-03-08') => {
  const res = await POST(new Request('http://localhost/api/crm/import-mail', { method: 'POST', body: JSON.stringify({ after, before }) }));
  return { status: res.status, body: await res.json() };
};
const answer = (body: object) => mocks.ingest.mockResolvedValue(Response.json(body));

beforeEach(() => {
  mocks.admin.mockReset().mockResolvedValue({ userId: 'admin-1' });
  mocks.ingest.mockReset();
});

describe('POST /api/crm/import-mail', () => {
  it('never opens the mailbox for someone who is not an admin, or for dates that are no range', async () => {
    mocks.admin.mockRejectedValueOnce(new Error('Forbidden'));
    expect((await post()).status).toBe(401);
    expect((await post('2026-03-08', '2026-03-01')).status).toBe(400);
    expect(mocks.ingest).not.toHaveBeenCalled();
  });

  it('reports what one range added and what it missed', async () => {
    answer({ ok: true, inserted: 2, count: 5, missed: 1, full: true, sentSync: { inserted: 3, failed: false } });
    expect((await post()).body).toEqual({ sent: 3, replies: 2, other: 5, missed: 1, full: true });
  });

  it('says so when Google refused, or when only the sent mail could not be read', async () => {
    answer({ ok: true, degraded: true, skipped: 'not-armed' });
    expect(await post()).toEqual({ status: 502, body: { error: expect.stringContaining('Google is not letting') } });
    answer({ ok: true, inserted: 0, count: 0, full: false, sentSync: { inserted: 0, failed: true } });
    expect(await post()).toEqual({ status: 502, body: { error: expect.stringContaining('could not be read') } });
  });
});
