/**
 * Warm the page function, every two minutes.
 *
 * Every page (Clubhouse Home, Calendar, Messages and the rest) is served by one server function on Vercel, and no
 * cron runs inside it, so with little traffic it went idle and the next player waited for it to boot: about 5 s on
 * the iPhone app's Home (4 Dec 2026), 7.5 s and 10 s earlier that week. This asks for `/warm` (src/app/warm/page.tsx),
 * a dynamic page that renders nothing, so that function keeps a booted instance. A route handler can't do it itself:
 * route handlers are bundled into other functions.
 *
 * A ping that could not get an answer (a timeout, a network error) is not an error anyone acts on: it returns 200 with
 * what happened, and the next tick tries again. A ping the server ANSWERED with anything but 200 (a redirect, a 4xx, a
 * 5xx) means the page function is not being reached at all, which is a setup fault that repeats every tick: it is a
 * failed run (502), so it shows in the job log and the cron monitor instead of hiding as "completed" (it did, as 302,
 * for at least a week before 2026-12-16).
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { requireCronAuth } from '@/lib/cron/auth';
import { recordJobRun } from '@/lib/admin/job-log';
import { pingWarmPage, warmOrigin } from '@/lib/cron/warm-pages';

export const runtime = 'nodejs';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const JOB = 'warm-pages';

export async function GET(req: NextRequest) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;
  return recordJobRun(JOB, async () => {
    const origin = warmOrigin(req.nextUrl.origin);
    const ping = await pingWarmPage(origin);
    if (!ping.ok && ping.status !== 0) {
      return NextResponse.json({ success: false, error: `/warm answered ${ping.status}: the page function is not being warmed`, origin, ...ping }, { status: 502 });
    }
    return NextResponse.json({ success: true, origin, ...ping });
  });
}
