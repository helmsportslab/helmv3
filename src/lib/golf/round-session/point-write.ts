import type { ActionResult } from '@/app/golf/actions/golf-action-shared';
import { isSignedOutError } from './signed-out';

/** How long an undo, edit or delete waits for the server before it goes ahead on the phone. */
export const POINT_WRITE_WAIT_MS = 3000;

/**
 * Change one saved shot on the server, without making the player wait on signal (RND-C8).
 *
 * The point write only gets there sooner. The full save that follows every undo, edit and delete replaces the round's
 * shots with the phone's copy, so a write that never reached the server is not a reason to refuse the change. Returns the
 * server's reason when it answered and said no, and `null` when the change may go ahead: written, already gone by that id
 * (`shot_not_found`), signed out, offline, or no answer in time. A write that lands late is harmless: the full save gives
 * the shots new ids.
 */
export async function refusedPointWrite(write: () => Promise<ActionResult<void>>, waitMs = POINT_WRITE_WAIT_MS): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const noAnswer = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  try {
    const result = await Promise.race([write(), noAnswer]);
    if (!result || result.success || result.code === 'shot_not_found' || isSignedOutError(result.error)) return null;
    return result.error || 'The server did not accept the change';
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
