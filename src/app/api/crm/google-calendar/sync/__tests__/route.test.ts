import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  role: 'admin',
  /** Rows the last crm_events update matched; none when it was deleted meanwhile. */
  saved: [{ id: 'event-1' }] as Array<{ id: string }>,
  saveError: null as { message: string } | null,
  token: null as Record<string, unknown> | null,
  event: null as Record<string, unknown> | null,
  updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
}));

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: (table: string) => {
      const row = () => (table === 'users' ? { role: mocks.role } : table === 'crm_events' ? mocks.event : mocks.token);
      const chain = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        neq: () => chain,
        gte: () => chain,
        order: () => chain,
        limit: async () => ({ data: mocks.event ? [mocks.event] : [], error: null }),
        single: async () => ({ data: row(), error: row() ? null : { message: 'none' } }),
        maybeSingle: async () => ({ data: row(), error: null }),
        update: (values: Record<string, unknown>) => {
          mocks.updates.push({ table, values });
          const done = {
            eq: () => done,
            neq: () => done,
            select: () => done,
            then: (resolve: (r: unknown) => unknown) => Promise.resolve(mocks.saveError ? { data: null, error: mocks.saveError } : { data: mocks.saved, error: null }).then(resolve),
          };
          return done;
        },
      };
      return chain;
    },
  }),
}));

import { GET, POST } from '../route';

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
  mocks.role = 'admin';
  mocks.saved = [{ id: 'event-1' }];
  mocks.saveError = null;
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
    expect(methods()).toEqual(['PATCH', 'POST']);
  });

  it('marks the event when Google fails', async () => {
    google.mockResolvedValueOnce(new Response('down', { status: 500 }));
    expect((await call('upsert')).status).toBe(500);
    expect(mocks.updates).toEqual([{ table: 'crm_events', values: { google_sync_status: 'error' } }]);
  });

  it('takes the event back off Google when it was deleted while being created', async () => {
    mocks.saved = [];
    google.mockResolvedValueOnce(Response.json({ id: 'g-1' })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await (await call('upsert')).json()).toMatchObject({ action: 'deleted' });
    expect(methods()).toEqual(['POST', 'DELETE']);
    expect(google.mock.calls[1]![0]).toContain('/events/g-1');
  });

  describe('one a coach booked', () => {
    const onGoogle = (more = {}) => Response.json({ start: { dateTime: '2027-01-05T10:00:00-05:00' }, end: { dateTime: '2027-01-05T10:30:00-05:00' }, ...more });
    beforeEach(() => { Object.assign(mocks.event!, { google_event_id: 'g-1', source: 'google', description: 'Private note', title: 'Renamed' }); });

    // Google emails the coach about every change.
    it('is left alone when only our own words changed', async () => {
      google.mockResolvedValueOnce(onGoogle());
      expect((await call('upsert')).status).toBe(200);
      expect(methods()).toEqual(['GET']);
    });

    it('moves with only its time, and tells the coach', async () => {
      google.mockResolvedValueOnce(onGoogle({ start: { dateTime: '2027-01-04T15:00:00Z' } })).mockResolvedValueOnce(Response.json({ id: 'g-1' }));
      expect((await call('upsert')).status).toBe(200);
      const [url, init] = google.mock.calls[1]!;
      expect(url).toContain('/events/g-1?sendUpdates=all');
      expect(init.method).toBe('PATCH');
      expect(JSON.parse(String(init.body))).toEqual({ start: { dateTime: '2027-01-05T15:00:00Z' }, end: { dateTime: '2027-01-05T15:30:00Z' } });
    });

    it('is not made again when it is gone', async () => {
      google.mockResolvedValueOnce(new Response('gone', { status: 410 }));
      expect((await call('upsert')).status).toBe(500);
      expect(methods()).toEqual(['GET']);
    });

    it('tells the coach when it is called off', async () => {
      google.mockResolvedValueOnce(new Response(null, { status: 204 }));
      expect((await call('delete')).status).toBe(200);
      expect(google.mock.calls[0]![0]).toContain('sendUpdates=all');
    });
  });

  it('does not put a cancelled event back when it is edited', async () => {
    mocks.event!.status = 'cancelled';
    expect(await (await call('upsert')).json()).toMatchObject({ action: 'skipped' });
    expect(google).not.toHaveBeenCalled();
  });

  it('asks to reconnect, instead of saying "not connected", when Google revoked the access', async () => {
    Object.assign(mocks.token!, { refresh_token: 'r', expires_at: new Date(Date.now() - 1000).toISOString() });
    google.mockResolvedValueOnce(new Response('{"error":"invalid_grant"}', { status: 400 }));
    expect((await call('upsert')).status).toBe(502);
    expect(mocks.updates).toEqual([{ table: 'crm_google_calendar_tokens', values: expect.objectContaining({ is_active: false }) }]);
  });

  it('leaves an event on another admin’s calendar alone', async () => {
    Object.assign(mocks.event!, { google_event_id: 'g-1', google_calendar_id: 'primary:admin-2' });
    expect((await call('delete')).status).toBe(403);
    expect(google).not.toHaveBeenCalled();
  });

  it('refuses someone who is not an admin', async () => {
    mocks.role = 'coach';
    expect((await call('upsert')).status).toBe(401);
    expect(google).not.toHaveBeenCalled();
  });

  it('answers 409 when this admin has no calendar connected', async () => {
    mocks.token = null;
    expect((await call('upsert')).status).toBe(409);
    expect(google).not.toHaveBeenCalled();
  });
});

describe('GET /api/crm/google-calendar/sync', () => {
  const batch = async () => (await GET(new NextRequest('http://localhost/api/crm/google-calendar/sync'))).json();

  it('sends an event that is not on Google', async () => {
    google.mockResolvedValueOnce(Response.json({ id: 'g-1' }));
    expect(await batch()).toMatchObject({ synced: 1, failed: 0 });
    expect(methods()).toEqual(['POST']);
  });

  it('takes an event back off Google, and counts it as failed, when its id could not be saved', async () => {
    mocks.saveError = { message: 'down' };
    google.mockResolvedValueOnce(Response.json({ id: 'g-1' })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await batch()).toMatchObject({ synced: 0, failed: 1 });
    expect(methods()).toEqual(['POST', 'DELETE']);
    expect(google.mock.calls[1]![0]).toContain('/events/g-1');
  });
});
