/**
 * Messages the reader hid: from someone they blocked, or that they reported (App Store Guideline 1.2). The database
 * decides, in one place: `public.hidden_from_me(golf_messages)` (migration 20261223035000), which PostgREST reads as a
 * column of the message. Every read that counts, lists or quotes messages for a person asks it through here, so a new
 * read can't forget half the rule. The thread itself also covers (rather than hides) a blocked coach's Team Channel
 * post; that half is the screen's (`src/clubhouse/screens/messages/safety.ts`).
 *
 * Safe on client and server: no imports.
 */

/** The computed column. Filter `.eq(HIDDEN_FROM_ME as never, false)`; through an embedded message, `'message.hidden_from_me'`. */
export const HIDDEN_FROM_ME = 'hidden_from_me';

interface ReadResult {
  error: { code?: string | null; message?: string | null } | null;
  status?: number;
}

/**
 * Whether a read failed because this database has no such rule yet (the app can ship before its migration is applied).
 * A count read is a HEAD request: its error carries no body, so a bare 400 is all it says.
 */
export function isHiddenRuleMissing({ error, status }: ReadResult): boolean {
  if (!error) return false;
  if (error.message?.includes(HIDDEN_FROM_ME)) return true;
  return status === 400 && !error.message && !error.code;
}

const REMEMBER_MISSING_MS = 10 * 60_000;
let missingUntil = 0;

/**
 * Run a read with the rule, or without it on a database that doesn't have it. "Missing" is remembered for ten minutes, so
 * a database that is behind isn't asked everything twice.
 */
export async function leaveOutHidden<R extends ReadResult>(run: (hide: boolean) => PromiseLike<R>): Promise<R> {
  if (Date.now() < missingUntil) return run(false);
  const res = await run(true);
  if (!isHiddenRuleMissing(res)) return res;
  const plain = await run(false);
  // A HEAD's bare 400 could be another fault: only a read that works without the rule proves the rule was the trouble.
  if (!plain.error) missingUntil = Date.now() + REMEMBER_MISSING_MS;
  return plain;
}

export function __resetHiddenRuleForTests(): void {
  missingUntil = 0;
}
