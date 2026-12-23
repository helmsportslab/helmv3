import { wallClockInZone } from '@/lib/golf/timezone';

/**
 * IANA zone the daily email limits (Gmail and Helm) start their day in.
 *
 * A single named constant, deliberately: the CRM is single-admin /
 * single-org (unlike the multi-team calendar in
 * src/lib/calendar/availability.ts), so there is no per-team timezone
 * lookup at this call site to fall back on — this stays a constant until
 * the CRM itself becomes team-scoped.
 *
 * `start.setHours(0, 0, 0, 0)` resolved in the RUNTIME's zone, which on
 * Vercel is UTC — so the daily-cap window effectively reset around 8pm
 * Eastern instead of midnight, on a reputation-sensitive cold-outreach
 * mailbox.
 */
const CRM_ORG_TIMEZONE = 'America/New_York';

/**
 * A Date carrying today's (y, m, d) AS SEEN in `timeZone`, encoded via the
 * LOCAL Date constructor. Self-consistent within this process regardless of
 * the process's own runtime zone: wallClockInZone reads the same fields
 * back with the same local getters this was built with.
 */
function orgDayAnchor(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number);
  const [year, month, day] = parts;
  return new Date(year ?? now.getFullYear(), (month ?? 1) - 1, day ?? 1);
}

/**
 * Start-of-day (00:00:00.000) for "today" where the CRM is, expressed as the
 * equivalent UTC instant. Delegates the wall-clock -> instant conversion to
 * wallClockInZone (shared with the calendar's availability engine,
 * src/lib/golf/timezone.ts) rather than reimplementing offset math here.
 */
export function startOfCrmDay(now = new Date()): Date {
  return wallClockInZone(orgDayAnchor(now, CRM_ORG_TIMEZONE), '00:00', CRM_ORG_TIMEZONE);
}
