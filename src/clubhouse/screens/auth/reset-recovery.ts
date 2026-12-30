/**
 * Which session the accepted reset link made, kept for this tab so a reload can bring the form back. It holds the
 * session's id and the time, never who it is for or anything that signs in: on its own it opens nothing, because
 * `reset-writes.ts` still asks the auth server about the session this device really has and needs the ids to match. An
 * ordinary sign-in makes a session with another id.
 */
const KEY = 'ch-reset-recovery';
/** As long as the link itself lasts. */
const MAX_AGE_MS = 60 * 60 * 1000;

/** The `session_id` an access token carries, or null. Read only to compare; the server is what checks the token. */
export function sessionIdOf(accessToken: string | null | undefined): string | null {
  try {
    const part = (accessToken ?? '').split('.')[1] ?? '';
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { session_id?: unknown };
    return typeof claims.session_id === 'string' && claims.session_id ? claims.session_id : null;
  } catch {
    return null;
  }
}

export function rememberRecovery(accessToken: string | null | undefined): void {
  const id = sessionIdOf(accessToken);
  if (!id) return forgetRecovery();
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ id, at: Date.now() }));
  } catch {
    // No storage: a reload asks for a new link, as it did before.
  }
}

export function forgetRecovery(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

/** The session id kept within the last hour, or null. */
export function recoverySessionId(): string | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as { id?: unknown; at?: unknown } | null;
    if (!kept || typeof kept.id !== 'string' || !kept.id || typeof kept.at !== 'number') return null;
    const age = Date.now() - kept.at;
    return age >= 0 && age < MAX_AGE_MS ? kept.id : null;
  } catch {
    return null;
  }
}
