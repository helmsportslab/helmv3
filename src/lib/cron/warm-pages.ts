import { describeError } from '@/lib/utils/describe-error';

/**
 * Where the ping goes. On production, the project's production domain (`VERCEL_PROJECT_PRODUCTION_URL`, a Vercel
 * system variable, e.g. `helmsportslabs.com`), never the origin the cron was called on: Vercel Cron calls the
 * deployment's own `*.vercel.app` address, which Deployment Protection answers with a 302 to its SSO login. That is
 * what every ping got from at least 10 Dec 2026 (background_job_logs: 720 a day, all `status: 302`), so the page
 * function was never warmed and the iPhone app's Home paid a cold boot after any quiet spell (2026-12-16 Home speed
 * audit). Without the variable, `helmsportslabs.com`. Elsewhere (preview, local) the request's own origin.
 */
export function warmOrigin(requestOrigin: string, env: { VERCEL_ENV?: string; VERCEL_PROJECT_PRODUCTION_URL?: string } = process.env): string {
  if (env.VERCEL_ENV !== 'production') return requestOrigin;
  // The same production floor as src/lib/app-base-url.ts, should the system variable not be exposed.
  const domain = env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || 'helmsportslabs.com';
  return `https://${domain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
}

/** Longer than a cold boot (about 5–10 s seen), short of the function's limit. */
const PING_TIMEOUT_MS = 20_000;

/**
 * Ask for `/warm` (src/app/warm/page.tsx) so the page function keeps a booted instance
 * (src/app/api/cron/warm-pages/route.ts says why). Only a 200 from the page counts. Never throws: a failed or slow ping is
 * reported, not raised.
 */
export async function pingWarmPage(origin: string, fetchImpl: typeof fetch = fetch) {
  const started = Date.now();
  try {
    const res = await fetchImpl(new URL('/warm', origin), {
      cache: 'no-store',
      // A redirect means the ping reached something other than the page (a domain or protection hop): not warm.
      redirect: 'manual',
      headers: { 'user-agent': 'helm-warm-pages/1.0' },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    return { ok: res.status === 200, status: res.status, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, status: 0, ms: Date.now() - started, error: describeError(error) };
  }
}
