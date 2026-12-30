import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getGolfDashboardRole } from '@/lib/auth/get-golf-dashboard-role';
import { isClubhouseFor } from '../gate';
import { isRebuilt } from '../shell/nav';

/**
 * The incoming request's query string, set by the proxy (updateSession in
 * src/lib/supabase/middleware.ts) because a layout is never handed
 * searchParams. Untrusted: a request the proxy let through without its
 * session work (its fail-open path) can carry a client-sent value, so
 * targets read only the keys they name and check each value (`aliasId`).
 */
export const HELM_SEARCH_HEADER = 'x-helm-search';

/** A target address, or one built from the old address's query (only from keys it reads through `aliasId`, `src/lib/golf/old-addresses.ts`). */
export type AliasTarget = string | ((params: URLSearchParams) => string);

async function incomingSearch(): Promise<URLSearchParams> {
  // Not wrapped in a catch: Next signals a dynamic render by throwing from headers(), and that must reach it.
  return new URLSearchParams((await headers()).get(HELM_SEARCH_HEADER) ?? '');
}

/**
 * An old address whose screen lives elsewhere in Clubhouse and goes somewhere different per role (a coach's Team page
 * is Settings' Team section, a player's its Golf section; a coach's link to a player is that player's Stats profile).
 * Addresses that go to the same place for both roles are `next.config.mjs` redirects instead (Fairway retirement,
 * 2026-11-14), and the proxy answers these ones first with a real redirect (`src/lib/golf/old-addresses.ts`, ALL-C34);
 * this is the backstop for a request it let through. Call it from the route's layout, before its loading skeleton. The role is the dashboard layout's
 * (getGolfDashboardRole); a role with no target stays on the address (its own page, or the frame's coach-only state). A
 * function target is given the old address's query, so `?player=` or `?c=` survives the move.
 */
export async function redirectToClubhouse(target: Partial<Record<'coach' | 'player', AliasTarget>>): Promise<void> {
  const role = await getGolfDashboardRole();
  if (!role || !(await isClubhouseFor(role))) return;
  const to = target[role];
  if (!to) return;
  const href = typeof to === 'function' ? to(await incomingSearch()) : to;
  const path = href ? (href.split('?')[0] ?? href) : '';
  if (href && isRebuilt(path, role)) redirect(href);
}
