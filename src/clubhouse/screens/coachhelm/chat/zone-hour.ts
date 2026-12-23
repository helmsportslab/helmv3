import { formatWith } from '../../../lib/dates';

/** The hour in the team's zone, so the server's render and the browser's say the same words. */
export function zoneHour(iso: string, timezone: string): number {
  return Number(formatWith(new Date(iso), { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }));
}
