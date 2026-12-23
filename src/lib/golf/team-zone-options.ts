import { DEFAULT_TIMEZONE, getValidTimezone } from '@/lib/calendar/timezone';

/** The zones a team can pick from: at sign-up, in Settings and for a class term. */
export const TIMEZONE_OPTIONS = [
  { value: 'America/New_York', label: 'Eastern (ET)' },
  { value: 'America/Chicago', label: 'Central (CT)' },
  { value: 'America/Denver', label: 'Mountain (MT)' },
  // Arizona keeps one clock all year: an hour behind Denver from March to November (settings-40).
  { value: 'America/Phoenix', label: 'Arizona' },
  { value: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { value: 'America/Anchorage', label: 'Alaska (AKT)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii (HT)' },
] as const;

const clockAt = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Whether two zones read the same clock all year (New York and Detroit do; Denver and Phoenix only in winter). */
export function sameClock(a: string, b: string, year = new Date().getUTCFullYear()): boolean {
  return a === b || [`${year}-01-15T12:00:00Z`, `${year}-07-15T12:00:00Z`].every((at) => clockAt(at, a) === clockAt(at, b));
}

/**
 * The team zone a device's own zone stands for: one on the list when it keeps the same clock (Detroit is Eastern), otherwise the
 * device's zone as it is (Puerto Rico). Eastern when the device gives none, or gives plain UTC, which is a setting and not a place.
 */
export function zoneForTeam(deviceZone: string | null | undefined): string {
  const zone = getValidTimezone(deviceZone);
  if (zone === 'UTC' || zone === 'GMT' || zone.startsWith('Etc/')) return DEFAULT_TIMEZONE;
  return TIMEZONE_OPTIONS.find((o) => sameClock(o.value, zone))?.value ?? zone;
}

/** "Puerto Rico" for America/Puerto_Rico, "Mountain (MT)" for one on the list. */
export const zoneLabel = (zone: string): string => TIMEZONE_OPTIONS.find((o) => o.value === zone)?.label ?? (zone.split('/').pop() ?? zone).replace(/_/g, ' ');

/** The list, and the zone in use when it is another one, so a picker always shows what is saved. */
export function zoneOptions(current: string): ReadonlyArray<{ value: string; label: string }> {
  return !current || TIMEZONE_OPTIONS.some((o) => o.value === current) ? TIMEZONE_OPTIONS : [...TIMEZONE_OPTIONS, { value: current, label: zoneLabel(current) }];
}
