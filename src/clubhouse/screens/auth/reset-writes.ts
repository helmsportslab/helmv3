'use client';

import { requestPasswordResetAction } from '@/app/golf/actions/auth';
import { raceWithTimeout } from '@/lib/demo/gate-probe';
import { createClient, createDetachedClient } from '@/lib/supabase/client';
import { clearAllCachedResources } from '@/lib/golf/client-resource-cache';
import { clearPrivateServiceWorkerCaches } from '@/lib/offline/private-caches';
import { isAuthRefusal } from '../../lib/auth-refusal';
import { chReport } from '../../lib/track';
import { FAILURE_COPY } from '../../ui/Notices';
import { forgetRecovery, recoverySessionId, rememberRecovery, sessionIdOf } from './reset-recovery';
import { describeResetFailure, type ResetFailure } from './reset-state';

/**
 * Every call the new-password page makes. They are today's page's calls
 * (`src/app/golf/(auth)/reset-password/page.tsx`), in the same order, so the page changes presentation and nothing the
 * server decides:
 *
 *  - the LINK is the authorization, never an existing session: its `token_hash` is verified (`verifyOtp`, type
 *    recovery) even when someone is already signed in, which replaces that session with the account the link is for;
 *  - a reload after the link was accepted finds no link in the address: the form comes back only for the session that link
 *    made, while the auth server still says it is live (`reset-recovery.ts`), never for an ordinary sign-in;
 *  - the form saves only for the session it was opened for: once this device has signed in again, nothing is changed;
 *  - the password is changed with `updateUser` on a client that holds only that session, then every OTHER session is signed out (scope `others`, owner 2026-10-18),
 *    and this device stays signed in;
 *  - a spent or expired link asks for a new one through `requestPasswordResetAction`, which answers the same whether or
 *    not the address has an account.
 */
/** `unchecked`: nobody refused the link, it could not be checked (no connection, a server fault), so it may still be good. */
export type LinkCheck = { ok: true; email: string; previous: string | null } | { ok: false; unchecked?: true };

export interface ResetWrites {
  /** `previous` is who was signed in on this device before the link replaced that session, when it was someone else. */
  verifyLink: (tokenHash: string) => Promise<LinkCheck>;
  savePassword: (password: string) => Promise<{ ok: true } | { ok: false; failure: ResetFailure }>;
  /**
   * True only when the server signed the other devices out. The password is already changed, so a failure must not strand
   * the person on the form; the page says which it was.
   */
  revokeOthers: () => Promise<boolean>;
  requestReset: typeof requestPasswordResetAction;
}

type Browser = ReturnType<typeof createClient>;
let client: Browser | null = null;
// One browser client for the page, as today's page memoizes it, so the session the link made is the one that saves.
const supabase = (): Browser => (client ??= createClient());

/** The session the form on screen was opened for: the one its link made. A token refresh keeps the id; a new sign-in does not. */
let formSession: string | null = null;

/** The auth client gives up on a request after 10 seconds; this is for a wait that never became a request. */
const RESUME_MS = 12_000;

/** No link in the address: the form is only for the session an accepted link made in this tab, checked with the server. */
async function resumeRecovery(): Promise<LinkCheck> {
  const id = recoverySessionId();
  const none = (): LinkCheck => (forgetRecovery(), { ok: false });
  if (!id) return none();
  try {
    const sb = supabase();
    const { data, error } = await raceWithTimeout(sb.auth.getSession(), RESUME_MS);
    if (error && !isAuthRefusal(error)) return { ok: false, unchecked: true };
    const token = data.session?.access_token;
    if (!token || sessionIdOf(token) !== id) return none();
    // This token, not "whoever is signed in by now": the answer is about the session that was just compared.
    const answer = await raceWithTimeout(sb.auth.getUser(token), RESUME_MS);
    if (answer.error) return isAuthRefusal(answer.error) ? none() : { ok: false, unchecked: true };
    if (!answer.data.user) return none();
    formSession = id;
    return { ok: true, email: answer.data.user.email ?? '', previous: null };
  } catch {
    // A timeout or a dropped connection: nothing was refused.
    return { ok: false, unchecked: true };
  }
}

export const resetWrites: ResetWrites = {
  async verifyLink(tokenHash) {
    formSession = null;
    if (!tokenHash) return resumeRecovery();
    try {
      const sb = supabase();
      // Who is here before the link replaces them. A shared laptop should say so rather than change accounts silently.
      // The stored session, read without a network call, so it can never hold the link's own check up.
      const before = await raceWithTimeout(sb.auth.getSession(), 1500)
        .then((r) => r.data.session?.user ?? null)
        // A slow or unreadable stored session only drops the "someone else was signed in" line; the link check goes on.
        .catch(() => null);
      // Someone already signed in on this device: their cached pages go before the link replaces the session, so the
      // next person here cannot see them offline. Nothing is revoked yet: a spent or crafted link must not sign anyone
      // out (the server session is only ended by Sign out, and a successful reset signs every other session out).
      if (before) {
        clearAllCachedResources();
        await clearPrivateServiceWorkerCaches();
      }
      // Every GolfHelm reset link carries a token_hash, minted on the server and sent through Resend; there is no PKCE
      // code to exchange. A tampered one is refused and lands on "expired"; one without it never gets here.
      const { data, error } = await sb.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash });
      // Not reported: a spent or expired link is the expected answer here, and the page says so.
      if (error) return isAuthRefusal(error) ? { ok: false } : { ok: false, unchecked: true };
      formSession = sessionIdOf(data?.session?.access_token);
      rememberRecovery(data?.session?.access_token);
      const email = data?.user?.email ?? data?.session?.user?.email ?? '';
      const was = before?.email ?? null;
      return { ok: true, email, previous: was && was.trim().toLowerCase() !== email.trim().toLowerCase() ? was : null };
    } catch (err) {
      chReport(err, { surface: 'auth.reset', action: 'verifyLink', severity: 'medium' });
      return { ok: false, unchecked: true };
    }
  },
  async savePassword(password) {
    const over = (kind: 'expired' | 'replaced') => {
      formSession = null;
      forgetRecovery();
      return { ok: false as const, failure: { kind } };
    };
    try {
      const { auth } = supabase();
      const { data, error: unread } = await auth.getSession();
      if (unread) {
        const failure = describeResetFailure(unread);
        return failure.kind === 'expired' ? over('expired') : { ok: false, failure };
      }
      const held = data.session;
      const now = sessionIdOf(held?.access_token);
      if (!formSession || !held || !now) return over('expired');
      if (now !== formSession) return over('replaced');
      // Saved through a client that holds only the session just compared. The shared one reads the browser's session
      // again, and writes it back when it is done, and another tab may have changed it in between.
      const own = createDetachedClient().auth;
      const ready = await own.setSession({ access_token: held.access_token, refresh_token: held.refresh_token });
      const error = ready.error ?? (await own.updateUser({ password })).error;
      if (error) {
        const failure = describeResetFailure(error);
        return failure.kind === 'expired' ? over('expired') : { ok: false, failure };
      }
      forgetRecovery();
      return { ok: true };
    } catch (err) {
      chReport(err, { surface: 'auth.reset', action: 'savePassword', severity: 'high' });
      return { ok: false, failure: { kind: 'banner', message: FAILURE_COPY.save } };
    }
  },
  async revokeOthers() {
    try {
      const { auth } = supabase();
      const { data, error: unread } = await auth.getSession();
      const held = data.session?.access_token;
      const token = formSession && sessionIdOf(held) === formSession ? held : undefined;
      // The same request `signOut({ scope: 'others' })` makes with this person's own token. That call answers "no error" when
      // the server refused (401, 403, 404) or there was no session to ask with, so it cannot say whether anyone was signed out.
      const error = token ? (await auth.admin.signOut(token, 'others')).error : (unread ?? new Error('no session to sign the others out with'));
      if (!error) return true;
      chReport(error, { surface: 'auth.reset', action: 'revokeOthers', severity: 'medium' });
    } catch (err) {
      chReport(err, { surface: 'auth.reset', action: 'revokeOthers', severity: 'medium' });
    }
    return false;
  },
  requestReset: requestPasswordResetAction,
};
