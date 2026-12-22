/**
 * Runs the real Sentry server SDK with the options `register()` gives it, and reads what arrives at local servers.
 * The edge runtime has its own file because each SDK patches process-wide state.
 */
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/nextjs';
import { ALL_TRACE_HEADERS, startTraceHeaderSites } from '@/test/observability/trace-header-servers';

vi.mock('@/lib/admin/deploy-marker', () => ({ recordDeployMarker: vi.fn(async () => {}) }));
vi.mock('@/lib/observability/register-process-error-handlers', () => ({ registerProcessErrorHandlers: vi.fn() }));

let sites: Awaited<ReturnType<typeof startTraceHeaderSites>>;

const inRequest = <T>(run: () => Promise<T>) =>
  Sentry.startSpan({ name: 'GET /api/example', op: 'http.server', forceTransaction: true }, run);

const viaFetch = (url: string) => inRequest(async () => void (await (await fetch(url)).text()));

const viaHttp = (url: string) =>
  inRequest(
    () =>
      new Promise<void>((resolve, reject) => {
        http.get(url, (res) => res.resume().on('end', () => resolve())).on('error', reject);
      }),
  );

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  sites = await startTraceHeaderSites('nodejs');
  const { register } = await import('@/instrumentation');
  await register();
});

afterAll(async () => {
  await Sentry.close(100);
  await sites.stop();
  vi.restoreAllMocks();
});

describe.each([
  ['fetch', viaFetch],
  ['node:http', viaHttp],
])('server trace headers, sent with %s', (_name, send) => {
  it('go to this app and its Supabase project', async () => {
    await send(`${sites.app.origin}/warm`);
    await send(`${sites.supabase.origin}/anything?x=1`);
    expect(sites.app.received.pop()).toEqual(ALL_TRACE_HEADERS);
    expect(sites.supabase.received.pop()).toEqual(ALL_TRACE_HEADERS);
  });

  it('never go to an outside site, even one whose URL contains our address', async () => {
    sites.outside.received.length = 0;
    await send(`${sites.outside.origin}/staff-directory`);
    await send(`${sites.outside.origin}/?next=${sites.app.origin}/&db=${sites.supabase.origin}/`);
    await send(`${sites.outside.origin}/${sites.supabase.origin}/`);
    expect(sites.outside.received).toEqual([[], [], []]);
  });
});
