/**
 * Account creation never happens in the iOS app (owner, 2026-12-14: "They do
 * not sign up on the app and never will"; App Review has refused it before).
 * Accounts are made on the web; the app only signs in.
 *
 * Universal links (public/.well-known/apple-app-site-association) send every
 * /golf/* address into the app (the app is GolfHelm only; /baseball/* left
 * the file on 2026-12-16), so an emailed invite or team-code link would
 * otherwise open sign-up inside it. The proxy and updateSession send the
 * app's requests for these paths to sign in instead. Covers sign-up,
 * team-code join and staff-invite join for every sport the web view can
 * still reach by navigating.
 */
export const NATIVE_ACCOUNT_CREATION_PREFIXES = [
  '/golf/signup',
  '/golf/join',
  '/golf/staff/join',
  '/baseball/signup',
  '/baseball/complete-signup',
  '/baseball/join',
  '/baseball/staff/join',
  '/lifting/signup',
  '/lifting/join',
] as const;

/** True for a sign-up or join page, or anything under one. */
export function isAccountCreationRoute(pathname: string): boolean {
  return NATIVE_ACCOUNT_CREATION_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
