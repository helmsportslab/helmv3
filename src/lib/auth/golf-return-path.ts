/**
 * Where sign in brings a GolfHelm visitor back to: the page they asked for, with the section, view or record it opens on.
 *
 * The path alone loses the view (`/golf/dashboard/settings?section=team` opened Settings on its first section). The whole
 * query can't travel: some pages put typed words, messages or addresses in it, and `returnTo` is written into the
 * sign-in address, this tab's storage and the welcome's address. So only the keys below go, each held to the kind of
 * value it takes. A key a page adds later stays behind until it is listed here.
 */
const WORD = /^[a-z0-9][a-z0-9-]{0,31}$/i;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const KEPT: ReadonlyMap<string, RegExp> = new Map([
  ...['section', 'tab', 'view', 'window', 'range', 'mode', 'area'].map((k) => [k, WORD] as const),
  ...['player', 'event', 'conversation', 'task', 'prospect', 'qualifier'].map((k) => [k, UUID] as const),
  ['date', DAY] as const,
]);

/** Whether a page's view may travel through sign in: GolfHelm's dashboard only. Other sports and admin keep the path. */
export function isGolfDashboardPath(pathname: string): boolean {
  return pathname === '/golf/dashboard' || pathname.startsWith('/golf/dashboard/');
}

/** `pathname` with the kept part of its query, in the order it was written; each key once. */
export function golfReturnPath(pathname: string, query: URLSearchParams): string {
  const kept = new URLSearchParams();
  // Messages starts a conversation for a person named in its link, and sign in should only ever open a page.
  const messages = pathname.startsWith('/golf/dashboard/messages');
  for (const [key, value] of query) {
    if (messages && key === 'player') continue;
    if (KEPT.get(key)?.test(value) && !kept.has(key)) kept.set(key, value);
  }
  const search = kept.toString();
  return search ? `${pathname}?${search}` : pathname;
}
