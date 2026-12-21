import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  token: null as Record<string, unknown> | null,
  event: null as Record<string, unknown> | null,
  updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
}));

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: (table: string) => {
      const row = () => (table === 'crm_events' ? mocks.event : mocks.token);
      const chain = {
        select: () => chain,
        eq: () => chain,
        single: async () => ({ data: row(), error: row() ? null : { message: 'none' } }),
        update: (values: Record<string, unknown>) => {
          mocks.updates.push({ table, values });
          return { eq: async () => ({ error: null }) };
        },
      };
      return chain;
    },
  }),
}));

import { POST } from '../route';

const google = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const call = (action: 'upsert' | 'delete') =>
  POST(new NextRequest('http://localhost/api/crm/google-calendar/sync', {
    method: 'POST',
    body: JSON.stringify({ eventId: 'event-1', action }),
  }));
const methods = () => google.mock.calls.map(([, init]) => init.method);

beforeEach(() => {
  google.mockReset();
  vi.stubGlobal('fetch', google);
  mocks.updates = [];
  mocks.token = { access_token: 'token', refresh_token: null, expires_at: new Date(Date.now() + 3_600_000).toISOString() };
  mocks.event = {
    id: 'event-1', title: 'Demo', description: null, location: null, all_day: false, google_event_id: null,
    start_time: '2027-01-05T15:00:00Z', end_time: '2027-01-05T15:30:00Z', meeting_url: 'https://meet.example.com/a',
    coach: { name: 'Pat', school: 'Example', email: null },
  };
});

describe('POST /api/crm/google-calendar/sync', () => {
  it('creates an event that is not on Google and stores its id', async () => {
    google.mockResolvedValueOnce(Response.json({ id: 'g-1' }));
    const res = await call('upsert');
    expect(await res.json()).toMatchObject({ action: 'created', googleEventId: 'g-1' });
    expect(methods()).toEqual(['POST']);
    expect(String(google.mock.calls[0]![1].body)).toContain('https://meet.example.com/a');
    expect(mocks.updates.at(-1)?.values).toMatchObject({ google_event_id: 'g-1', google_sync_status: 'synced' });
  });

  it('does not create an event when asked to delete one Google never had', async () => {
    const res = await call('delete');
    expect(res.status).toBe(200);
    expect(google).not.toHaveBeenCalled();
  });

  it('reports a delete that Google refused, and does not update the event instead', async () => {
    mocks.event!.google_event_id = 'g-1';
    google.mockResolvedValueOnce(new Response('no', { status: 403 }));
    const res = await call('delete');
    expect(res.status).toBe(502);
    expect(methods()).toEqual(['DELETE']);
    expect(mocks.updates).toEqual([]);
  });

  it('puts back an event that was deleted on Google', async () => {
    mocks.event!.google_event_id = 'g-old';
    google
      .mockResolvedValueOnce(new Response('gone', { status: 410 }))
      .mockResolvedValueOnce(Response.json({ id: 'g-new' }));
    const res = await call('upsert');
    expect(await res.json()).toMatchObject({ action: 'created', googleEventId: 'g-new' });
    expect(methods()).toEqual(['PUT', 'POST']);
  });

  it('marks the event when Google fails', async () => {
    google.mockResolvedValueOnce(new Response('down', { status: 500 }));
    expect((await call('upsert')).status).toBe(500);
    expect(mocks.updates).toEqual([{ table: 'crm_events', values: { google_sync_status: 'error' } }]);
  });

  it('answers 409 when this admin has no calendar connected', async () => {
    mocks.token = null;
    expect((await call('upsert')).status).toBe(409);
    expect(google).not.toHaveBeenCalled();
  });
});
