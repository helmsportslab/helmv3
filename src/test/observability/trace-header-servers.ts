import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { vi } from 'vitest';

const TRACE_HEADERS = ['sentry-trace', 'traceparent', 'baggage'] as const;

interface Site {
  origin: string;
  /** The trace headers each request arrived with, in order. */
  received: string[][];
  close: () => Promise<void>;
}

async function startSite(): Promise<Site> {
  const received: string[][] = [];
  const server = http.createServer((req, res) => {
    received.push(TRACE_HEADERS.filter((name) => req.headers[name] !== undefined));
    res.end('ok');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    received,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/**
 * Three local servers standing for this app, its Supabase project and an outside site, with the environment pointed at
 * the first two and at a DSN nothing listens on. Call it before `register()` starts the real Sentry SDK.
 */
export async function startTraceHeaderSites(runtime: 'nodejs' | 'edge') {
  const [app, supabase, outside] = await Promise.all([startSite(), startSite(), startSite()]);
  vi.stubEnv('NEXT_RUNTIME', runtime);
  vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'http://0123456789abcdef0123456789abcdef@127.0.0.1:9/123');
  vi.stubEnv('NEXT_PUBLIC_SENTRY_RELEASE', 'test-release');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', app.origin);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', supabase.origin);
  return {
    app,
    supabase,
    outside,
    stop: async () => {
      await Promise.all([app.close(), supabase.close(), outside.close()]);
      vi.unstubAllEnvs();
    },
  };
}

export const ALL_TRACE_HEADERS: string[] = [...TRACE_HEADERS];
