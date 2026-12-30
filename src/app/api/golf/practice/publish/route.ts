import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { publishPracticePlan } from '@/app/golf/actions/practice-publish';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

/**
 * POST /api/golf/practice/publish: the publish a coach already tapped, sent as they close the page or the app (PRAC-C7).
 *
 * The builder holds a publish for five seconds so Undo can take it back. A server action's request is dropped when the page
 * closes, so a coach who tapped Publish and put the phone away published nothing. A `keepalive` fetch is delivered, and it needs an
 * address of its own to go to. This does the same publish: the action checks who is asking, the version and the plan as it always does.
 */
export const dynamic = 'force-dynamic';

const input = z.object({ planId: z.string().uuid(), expectedVersion: z.number().int().nonnegative(), notify: z.enum(['now', 'none']) });

/** Only this site's own pages send it. An older WebKit sends neither header, and the session cookie is still needed. */
function fromHere(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!fromHere(request)) return NextResponse.json({ success: false, error: 'Not allowed.' }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: 'Couldn’t publish the plan.' }, { status: 400 });
  try {
    return NextResponse.json(await publishPracticePlan(parsed.data));
  } catch (error) {
    await logServerError(`publish on leaving failed: ${describeError(error)}`, { action: 'practice.publishOnLeave', source: 'route_handler', featureArea: 'practice_plans', route: '/api/golf/practice/publish' }, 'error');
    return NextResponse.json({ success: false, error: 'Couldn’t publish the plan.' }, { status: 500 });
  }
}
