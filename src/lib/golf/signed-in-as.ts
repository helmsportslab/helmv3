import { createClient } from '@/lib/supabase/client';

/** How long to wait for the browser to say who is signed in. Past it the server's own check decides. */
const WHO_WAIT_MS = 2000;

/**
 * True while `userId` is the person this browser is signed in as. Asked just before each waiting message or kept score
 * goes, because the page can outlive the session it was opened in: another tab signs a second person in, or the session
 * runs out. The session is read from the device, so this costs no request.
 *
 * True also when the browser can't tell (no signal to renew the session, no answer in time): the send then either fails on
 * the wire and waits, or reaches the server, which is told the writer and refuses anyone else (`writerId`).
 */
export async function isSignedInAs(userId: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const asked = createClient().auth.getSession();
    const answer = await Promise.race([asked, new Promise<null>((done) => (timer = setTimeout(() => done(null), WHO_WAIT_MS)))]);
    if (!answer || answer.error?.name === 'AuthRetryableFetchError') return true;
    return answer.data.session?.user.id === userId;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}
