'use server';

import { headers } from 'next/headers';
import { after } from 'next/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { coachOfDemoLink, guestOf, isOneOfUs, recordDemoOpen, type DemoGuest } from '@/lib/crm/demo-guest';
import { resolveClientIp } from '@/lib/security/client-ip';

/** A whole athletics department can share one address. */
const DOORS = { maxAttempts: 30, windowMs: 5 * 60 * 1000 } as const;

const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 254) : null);

/**
 * Somebody is at the demo's door with a link from an email: `c`, the coach's own id, or `ref`, the address older invites
 * carry. It writes down that they looked, unless it is one of us trying the link, and says who the door should greet.
 *
 * INTENTIONALLY PUBLIC, as enterDemo is: a visitor has no account yet. An id can't be guessed, and what comes back is the
 * last name and school of whoever the link was sent to. An address gets no answer at all, or anybody could ask us who we know.
 */
async function openDemoDoorImpl(link: { c?: string | null; ref?: string | null }): Promise<DemoGuest | null> {
  const occurredAt = new Date();
  const asked = await headers();
  const ip = resolveClientIp(asked);
  if (!(await checkRateLimit(`demo:door:${ip}`, DOORS)).allowed) return null;
  const [coach, ours] = await Promise.all([coachOfDemoLink(text(link?.c)), isOneOfUs()]);
  const address = text(link?.ref);
  if ((coach || address) && !ours) {
    const visit = { userAgent: asked.get('user-agent'), ip: ip === 'unknown' ? null : ip, occurredAt };
    after(() => recordDemoOpen({ coachId: coach?.id, address }, visit));
  }
  return coach && guestOf(coach);
}

const observed = withAdminObserved('openDemoDoor', { sport: 'golf', feature: 'auth_onboarding' }, openDemoDoorImpl);

export async function openDemoDoor(link: { c?: string | null; ref?: string | null }): Promise<DemoGuest | null> {
  return observed(link);
}
