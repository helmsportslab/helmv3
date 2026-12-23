/**
 * Whether a failed send says nothing about the round itself: no signal, signed out, or the server busy with another save.
 * Such a try never counts toward the limit after which the sender gives up on a round (rounds-06). A send that throws got
 * no answer at all, so callers treat it as unanswered without asking here; this reads an answered error, or the one a row
 * recorded. An empty error is not a reason to start over.
 */
const UNANSWERED = [
  'failed to fetch',
  'load failed',
  'network',
  'timed out',
  'timeout',
  'offline',
  'unexpected response',
  'server action',
  'must be signed in',
  'verify your session',
  'retry automatically',
  'just finishing',
];
const UNANSWERED_KEYS = new Set(['busy', 'retry']);

export function isUnansweredSyncError(error: string | null | undefined): boolean {
  const text = (error ?? '').trim().toLowerCase();
  return UNANSWERED_KEYS.has(text) || UNANSWERED.some((part) => text.includes(part));
}
