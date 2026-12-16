import { describeError } from '@/lib/utils/describe-error';

/** The production site's apex: it answers `/warm` with 200 (`www.` redirects to it, which a ping counts as not warm). */
export const PRODUCTION_WARM_ORIGIN = 'https://helmsportslabs.com';

/**
 * Where the ping goes. On production, the site's apex domain, never the origin the cron was called on: Vercel Cron
 * calls the deployment's own `*.vercel.app` address, which Deployment Protection answers with a 302 to its SSO login.
 * Every ping got that 302 from at least 10 Dec 2026 to 16 Dec (background_job_logs, 720 a day), so the page function
 * was never warmed and the iPhone app's Home paid a cold boot after any quiet spell. Not `VERCEL_PROJECT_PRODUCTION_URL`:
 * it names "the shortest" production domain, which can be one that redirects. Elsewhere (preview, local) the request's
 * own origin.
 */
export function warmOrigin(requestOrigin: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  return env.VERCEL_ENV === 'production' ? PRODUCTION_WARM_ORIGIN : requestOrigin;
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
