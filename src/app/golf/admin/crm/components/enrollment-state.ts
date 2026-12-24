/**
 * Sequences send only when a person runs them, so an enrollment can stay
 * `active` for months after its next send was due. Such an enrollment is not
 * working the coach: it must not hide the school from the manual worklist or
 * read as "Queued".
 */
export const STALLED_AFTER_DAYS = 14;

export interface EnrollmentState {
  status: string;
  next_send_at?: string | null;
}

export function isEnrollmentStalled(e: EnrollmentState | null | undefined, now: number = Date.now()): boolean {
  if (!e || e.status !== 'active' || !e.next_send_at) return false;
  const due = Date.parse(e.next_send_at);
  return !Number.isNaN(due) && due < now - STALLED_AFTER_DAYS * 24 * 60 * 60 * 1000;
}

/** The sequence is genuinely going to email this coach. */
export function isEnrollmentWorking(e: EnrollmentState | null | undefined, now: number = Date.now()): boolean {
  return e?.status === 'active' && !isEnrollmentStalled(e, now);
}
