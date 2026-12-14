/**
 * The iOS app's web view appends this to its user agent (capacitor.config.ts `appendUserAgent`). `src/proxy.ts` and the
 * session middleware key on the same marker; this copy is for the browser, where session replay is decided before any
 * Capacitor code has loaded.
 */
export const NATIVE_APP_UA_MARKER = 'HelmSportsLabsApp';

/** True for the iOS app's web view. Session replay is off there: the app's screens carry team messages and player data. */
export function isNativeAppUserAgent(userAgent: string | null | undefined): boolean {
  return typeof userAgent === 'string' && userAgent.includes(NATIVE_APP_UA_MARKER);
}

/** The same question for the page this runs in. False on the server. */
export function isNativeAppBrowser(): boolean {
  return typeof navigator !== 'undefined' && isNativeAppUserAgent(navigator.userAgent);
}
