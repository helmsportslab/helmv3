import { readRsvpLockCode } from '@/hooks/useRSVP';

/** Why the server refused an accept, from its lock codes (lib/calendar/rsvp.ts), said as an accept rather than an RSVP. */
const ACCEPT_LOCKED: Record<string, string> = {
  rsvp_deadline_passed: 'It can’t be accepted now. The deadline has passed.',
  event_started: 'It can’t be accepted now. It has already started.',
  event_cancelled: 'This event has been cancelled.',
  rsvp_locked: 'It can’t be accepted now.',
};

/** `respondToEvent`'s answer, with a locked event's reason in the accept's own words (CH-6010). */
export function acceptResult<R extends { success: boolean; error?: string }>(r: R): R | { success: false; error: string | undefined } {
  return r.success ? r : { success: false, error: ACCEPT_LOCKED[readRsvpLockCode(r) ?? ''] ?? r.error };
}
