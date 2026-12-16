import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const ping = vi.fn();
vi.mock('@/lib/cron/auth', () => ({ requireCronAuth: () => null }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (_job: string, fn: () => Promise<unknown>) => fn() }));
vi.mock('@/lib/cron/warm-pages', async (orig) => ({ ...(await orig<typeof import('@/lib/cron/warm-pages')>()), pingWarmPage: (origin: string) => ping(origin) }));

const { GET } = await import('../route');
const call = () => GET(new NextRequest('https://helmv3-abc-nick-rinis-projects.vercel.app/api/cron/warm-pages'));

describe('GET /api/cron/warm-pages', () => {
  beforeEach(() => {
    ping.mockReset();
    vi.unstubAllEnvs();
    vi.stubEnv('VERCEL_ENV', 'preview');
  });

  it('on production pings the production domain', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    ping.mockResolvedValue({ ok: true, status: 200, ms: 20 });
    const res = await call();
    expect(ping).toHaveBeenCalledWith('https://helmsportslabs.com');
    expect(res.status).toBe(200);
  });

  it('a ping answered with a redirect is a failed run (502), not a quiet "completed"', async () => {
    ping.mockResolvedValue({ ok: false, status: 302, ms: 20 });
    const res = await call();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/answered 302/);
    expect(ping).toHaveBeenCalledWith('https://helmv3-abc-nick-rinis-projects.vercel.app');
  });

  it('a 4xx is a failed run too: /warm is missing or refused', async () => {
    ping.mockResolvedValue({ ok: false, status: 404, ms: 20 });
    expect((await call()).status).toBe(502);
  });

  it('a 5xx stays a 200: a page outage has its own alarms, not one every two minutes from here', async () => {
    ping.mockResolvedValue({ ok: false, status: 503, ms: 20 });
    expect((await call()).status).toBe(200);
  });

  it('a ping that got no answer (timeout, network) stays a 200 for the next tick to retry', async () => {
    ping.mockResolvedValue({ ok: false, status: 0, ms: 20000, error: 'timeout' });
    const res = await call();
    expect(res.status).toBe(200);
  });
});
