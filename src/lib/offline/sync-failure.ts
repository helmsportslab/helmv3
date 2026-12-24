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

/**
 * How long the timer leaves a round alone after a try that got no answer. Those tries aren't counted, so without a wait a
 * server that is down is sent the same round every 30 seconds and each one is reported. Only the timer waits: signal
 * coming back, the app coming into view and a tap all send at once.
 */
const FIRST_UNANSWERED_WAIT_MS = 30_000;
const LONGEST_UNANSWERED_WAIT_MS = 10 * 60_000;

export function unansweredWaitOver(tries: number, lastTry: number | undefined, now = Date.now()): boolean {
  if (tries <= 0 || lastTry == null) return true;
  return now >= lastTry + Math.min(FIRST_UNANSWERED_WAIT_MS * 2 ** (tries - 1), LONGEST_UNANSWERED_WAIT_MS);
}

export function isUnansweredSyncError(error: string | null | undefined): boolean {
  const text = (error ?? '').trim().toLowerCase();
  return UNANSWERED_KEYS.has(text) || UNANSWERED.some((part) => text.includes(part));
}
