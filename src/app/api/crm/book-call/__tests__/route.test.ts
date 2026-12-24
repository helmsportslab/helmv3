import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  shouldPersist: true,
  rateAllowed: true,
  visitorHint: null as null | {
    id: string;
    name: string;
    email: string;
    school: string | null;
    entered_at: string;
  },
  lastEvent: null as unknown,
  settings: null as null | { booking_url: string },
  settingsError: null as null | { message: string },
  coach: null as null | { id: string },
  emailedAt: null as null | string,
  askedFor: null as unknown,
  afterwards: [] as Array<() => Promise<void>>,
  opened: vi.fn(async (..._args: unknown[]) => ({ error: null })),
  classify: vi.fn((..._args: unknown[]) => 'unknown'),
  checkRateLimit: vi.fn(),
  eventInsert: vi.fn(),
  logServerError: vi.fn(async (..._args: unknown[]) => undefined),
  logServerException: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), after: (work: () => Promise<void>) => { mocks.afterwards.push(work); } }));
vi.mock('@/lib/auth/rate-limit', () => ({
  checkRateLimit: (...args: unknown[]) => mocks.checkRateLimit(...args),
}));

vi.mock('@/lib/telemetry-gate', () => ({
  getRuntimeEnv: () => 'test',
  shouldPersistAdminTables: () => mocks.shouldPersist,
}));

vi.mock('@/lib/crm/engagement-quality', () => ({
  classifyEngagement: (signal: unknown) => ({
    verdict: mocks.classify(signal),
    reason: 'missing_reference_timestamp',
    confidence: 0,
    latencyMs: null,
  }),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: (...args: unknown[]) => mocks.logServerError(...args),
  logServerException: (...args: unknown[]) => mocks.logServerException(...args),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'golf_demo_sessions') {
        const chain = {
          select: vi.fn(),
          eq: vi.fn(),
          gte: vi.fn(),
          lte: vi.fn(),
          order: vi.fn(),
          limit: vi.fn(),
          maybeSingle: vi.fn(async () => ({ data: mocks.visitorHint, error: null })),
        };
        for (const method of ['select', 'eq', 'gte', 'lte', 'order', 'limit'] as const) {
          chain[method].mockReturnValue(chain);
        }
        return chain;
      }
      if (table === 'crm_settings') {
        return { select: () => ({ maybeSingle: async () => ({ data: mocks.settings && { sign_off: '', postal_address: '', ...mocks.settings }, error: mocks.settingsError }) }) };
      }
      if (table === 'crm_coaches') {
        return { select: () => ({ eq: (_column: string, id: unknown) => { mocks.askedFor = id; return { maybeSingle: async () => ({ data: mocks.coach, error: null }) }; } }) };
      }
      if (table === 'crm_contact_log') {
        const chain = { eq: () => chain, order: () => chain, limit: () => chain, maybeSingle: async () => ({ data: mocks.emailedAt && { contact_date: mocks.emailedAt }, error: null }) };
        return { select: () => chain };
      }
      if (table === 'crm_booking_opens') return { insert: mocks.opened };
      if (table === 'admin_events') {
        return { insert: mocks.eventInsert };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { BOOKING_LINK } from '@/lib/crm/booking-link';
import { GET as answer } from '../route';

/** The answer, once everything that follows it is done. */
async function GET(asked: Request) {
  const response = await answer(asked);
  await Promise.all(mocks.afterwards.splice(0).map((work) => work()));
  return response;
}

function request(
  url = 'https://helmsportslabs.com/api/crm/book-call?src=demo-pricing-nudge',
  method = 'GET',
) {
  return new Request(url, {
    method,
    headers: {
      'x-forwarded-for': '203.0.113.9, 70.41.3.18',
      'user-agent': 'TestBrowser/1.0',
      referer: 'https://helmsportslabs.com/golf/dashboard',
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.shouldPersist = true;
  mocks.rateAllowed = true;
  mocks.visitorHint = null;
  mocks.afterwards = [];
  mocks.lastEvent = null;
  Object.assign(mocks, { settings: null, settingsError: null, coach: null, emailedAt: null, askedFor: null });
  mocks.classify.mockReturnValue('unknown');
  mocks.checkRateLimit.mockResolvedValue({
    allowed: true,
    remaining: 29,
    resetAt: Date.now() + 300_000,
  });
  mocks.eventInsert.mockImplementation(async (row: unknown) => {
    mocks.lastEvent = row;
    return { error: null };
  });
});

describe('GET /api/crm/book-call', () => {
  it('records a classified booking click and redirects to the fixed calendar URL', async () => {
    const response = await GET(request());

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(
      'https://calendar.app.google/s9DBb3bKD2teLLBT7',
    );
    expect(response.headers.get('cache-control')).toBe('no-store, max-age=0');
    expect(mocks.lastEvent).toEqual(
      expect.objectContaining({
        event_type: 'feature_use',
        title: 'Booking link opened',
        source: 'route_handler',
        metadata: expect.objectContaining({
          srcToken: 'demo-pricing-nudge',
          ip: '203.0.113.9',
          trafficQuality: 'unknown',
        }),
      }),
    );
  });

  // The database refused every press for five months, because it didn't know the name we gave.
  it('uses a source name the database takes', async () => {
    await GET(request());
    const rule = readFileSync('supabase/schemas/shared/20_constraints.sql', 'utf8').split('\n').find((line) => line.includes('"admin_events_source_check"'));
    expect(rule).toContain(`'${(mocks.lastEvent as { source: string }).source}'::"text"`);
  });

  it('drops a malformed source token but records that it was rejected', async () => {
    await GET(request('https://helmsportslabs.com/api/crm/book-call?src=BAD%20TOKEN'));

    expect(mocks.lastEvent).toEqual(
      expect.objectContaining({
        metadata: expect.objectContaining({ srcToken: null, srcRejected: true }),
      }),
    );
  });

  it('never lets logging failure block the redirect', async () => {
    mocks.eventInsert.mockRejectedValue(new Error('database unavailable'));

    const response = await GET(request());

    expect(response.status).toBe(302);
    expect(mocks.logServerException).toHaveBeenCalledTimes(1);
  });

  it('does not persist probes, disabled environments, or rate-limited clicks', async () => {
    await GET(request(undefined, 'HEAD'));
    expect(mocks.eventInsert).not.toHaveBeenCalled();

    mocks.shouldPersist = false;
    await GET(request());
    expect(mocks.eventInsert).not.toHaveBeenCalled();

    mocks.shouldPersist = true;
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 300_000,
    });
    await GET(request());
    expect(mocks.eventInsert).not.toHaveBeenCalled();
  });
});

describe('the link in an email', () => {
  const PAT = '3f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f';
  const link = (coach = PAT, more = '') => request(`https://helmsportslabs.com/book?c=${coach}${more}`);

  it('goes to the page saved in Settings, and only when that is a booking page', async () => {
    mocks.settings = { booking_url: 'https://calendar.app.google/another' };
    expect((await GET(link())).headers.get('location')).toBe('https://calendar.app.google/another');
    mocks.settings = { booking_url: 'https://calendar.app.google.evil.example/x' };
    expect((await GET(link())).headers.get('location')).toBe(BOOKING_LINK);
    mocks.settingsError = { message: 'down' };
    expect((await GET(link())).headers.get('location')).toBe(BOOKING_LINK);
  });

  it('never goes where the link asks', async () => {
    for (const more of ['&url=https://evil.example', '&to=//evil.example', '&next=https://evil.example']) {
      expect((await GET(link(PAT, more))).headers.get('location')).toBe(BOOKING_LINK);
    }
  });

  it('notes the coach whose link it is, measured from the last email they got', async () => {
    Object.assign(mocks, { coach: { id: PAT }, emailedAt: '2026-12-22T10:00:00Z' });
    await GET(link());
    expect(mocks.askedFor).toBe(PAT);
    expect(mocks.classify).toHaveBeenCalledWith(expect.objectContaining({ referenceAt: '2026-12-22T10:00:00Z' }));
    expect(mocks.opened).toHaveBeenCalledWith(expect.objectContaining({ coach_id: PAT, source: 'email', traffic_quality: 'unknown' }));
  });

  it('says when it was a mail scanner', async () => {
    Object.assign(mocks, { coach: { id: PAT }, emailedAt: '2026-12-22T10:00:00Z' });
    mocks.classify.mockReturnValue('automated');
    await GET(link());
    expect(mocks.opened).toHaveBeenCalledWith(expect.objectContaining({ traffic_quality: 'automated' }));
  });

  it('sends them on before anybody is looked up, so the answer is the same and as quick for a stranger', async () => {
    mocks.coach = { id: PAT };
    const response = await answer(link());
    expect(response.headers.get('location')).toBe(BOOKING_LINK);
    expect(mocks.askedFor).toBeNull();
    expect(mocks.opened).not.toHaveBeenCalled();
    expect(mocks.afterwards).toHaveLength(1);
  });

  it('notes nobody for an id it does not know, and looks nothing up for what is no id', async () => {
    expect((await GET(link())).headers.get('location')).toBe(BOOKING_LINK);
    expect(mocks.opened).not.toHaveBeenCalled();
    for (const bad of ['', 'pat@x.edu', '%25', `${PAT}x`]) {
      mocks.askedFor = null;
      await GET(link(bad));
      expect(mocks.askedFor, bad).toBeNull();
    }
  });

  it('stops noting one coach who presses again and again', async () => {
    mocks.coach = { id: PAT };
    mocks.checkRateLimit.mockImplementation(async (key: string) => ({ allowed: !key.includes(PAT), remaining: 0, resetAt: 0 }));
    expect((await GET(link())).status).toBe(302);
    expect(mocks.opened).not.toHaveBeenCalled();
  });

  it('still opens the page, and still tells the feed, when the coach can’t be noted', async () => {
    mocks.coach = { id: PAT };
    mocks.opened.mockRejectedValueOnce(new Error('down'));
    expect((await GET(link())).status).toBe(302);
    expect(mocks.eventInsert).toHaveBeenCalledTimes(1);
  });
});
