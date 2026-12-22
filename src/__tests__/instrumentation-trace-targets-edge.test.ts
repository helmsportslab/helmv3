/**
 * The edge half of instrumentation-trace-targets-node.test.ts: the SDK's real edge build, which patches `fetch` itself.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/nextjs';
import { ALL_TRACE_HEADERS, startTraceHeaderSites } from '@/test/observability/trace-header-servers';

// Next picks this file through the package's `edge-light` export condition; vitest resolves the Node one.
vi.mock('@sentry/nextjs', () => vi.importActual('../../node_modules/@sentry/nextjs/build/esm/edge/index.js'));

let sites: Awaited<ReturnType<typeof startTraceHeaderSites>>;

const send = (url: string) =>
  Sentry.startSpan({ name: 'middleware GET', op: 'http.server', forceTransaction: true }, async () => {
    await (await fetch(url)).text();
  });

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  sites = await startTraceHeaderSites('edge');
  const { register } = await import('@/instrumentation');
  await register();
});

afterAll(async () => {
  await Sentry.close(100);
  await sites.stop();
  vi.restoreAllMocks();
});

describe('edge trace headers', () => {
  it('go to this app and its Supabase project', async () => {
    await send(`${sites.app.origin}/warm`);
    await send(`${sites.supabase.origin}/anything?x=1`);
    expect(sites.app.received).toEqual([ALL_TRACE_HEADERS]);
    expect(sites.supabase.received).toEqual([ALL_TRACE_HEADERS]);
  });

  it('never go to an outside site, even one whose URL contains our address', async () => {
    await send(`${sites.outside.origin}/staff-directory`);
    await send(`${sites.outside.origin}/?next=${sites.app.origin}/&db=${sites.supabase.origin}/`);
    expect(sites.outside.received).toEqual([[], []]);
  });
});
