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
  });

  it('on production pings the production domain', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'helmsportslabs.com');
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
  });

  it('a ping that got no answer (timeout, network) stays a 200 for the next tick to retry', async () => {
    ping.mockResolvedValue({ ok: false, status: 0, ms: 20000, error: 'timeout' });
    const res = await call();
    expect(res.status).toBe(200);
  });
});
