/**
 * Did the auth server answer "no", or did it not answer? A missing connection, a server fault, too many tries and a
 * reply nobody could read are not answers, so nothing may be decided on them. Only a 4xx is a refusal, less the four that
 * mean "ask again": 408, 409 (a token refresh auth-js set aside, see isRefreshDiscardedError), 425 and 429. A 401 with no
 * reason code is the gateway refusing the app's own key, which says nothing about the person or their link. A session that
 * is not there (AuthSessionMissingError) is a 400.
 */
const ASK_AGAIN = new Set([408, 409, 425, 429]);

export function isAuthRefusal(error: { status?: number | null; code?: string | null } | null | undefined): boolean {
  const status = error?.status;
  if (typeof status !== 'number' || status < 400 || status >= 500 || ASK_AGAIN.has(status)) return false;
  return status !== 401 || !!error?.code;
}
