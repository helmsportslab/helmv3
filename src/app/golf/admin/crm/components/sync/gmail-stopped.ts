import type { JobHealth } from '@/app/golf/actions/crm-sync-health';

const HOUR = 60 * 60 * 1000;

/** The Gmail job runs hourly, so three quiet hours or a refusal means new replies are not arriving. */
export function gmailStopped(gmail: JobHealth, now = Date.now()): boolean {
  return gmail.blockedReason !== null || !gmail.lastOkAt || now - Date.parse(gmail.lastOkAt) > 3 * HOUR;
}
