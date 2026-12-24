/**
 * What the person sees when the word filter refuses a write. Plain, no "not allowed" (that reads as a permissions problem).
 * On its own, away from the filter (word-filter.ts, server only), because the browser shows this sentence too and must never
 * load the list.
 */
export const OBJECTIONABLE_LANGUAGE_MESSAGE = 'This has language GolfHelm doesn’t accept. Change it, then try again.';
