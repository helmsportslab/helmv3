'use client';

import { clearDraft, draftKey, readDraft, writeDraft } from './use-local-draft';

/**
 * Where a person was in the app when they left it (home-47, Nick's pick, Dec 2026), so a cold start within half an hour opens there.
 *
 * Kept on this device only, under the signed-in person's own key beside their typed drafts, so every sign-out sweeps it
 * (`clearAllLocalDrafts`). It holds a page's address and the team, nothing a page shows.
 */
export const REOPEN_WITHIN_MS = 30 * 60 * 1000;

const HOME = '/golf/dashboard';
/** The parts of an address that say which thing or section is open. Anything else (a form to open, a one-time key) is left out. */
const KEPT = ['conversation', 'player', 'tab', 'view', 'section'] as const;
/** Never reopened by address: a round being played or started (the round in progress decides that), and a form half filled in. */
const NEVER = [/^\/golf\/dashboard\/rounds\/(continue|new|recover)(\/|$)/, /\/(new|edit|create)$/];

type Place = { path: string; teamId: string | null };

const keyFor = (userId: string) => draftKey(userId, 'shell', 'last-place');

/** The address worth coming back to, or null: Home itself (the app opens there anyway) and the pages above. */
export function placeWorthKeeping(pathname: string, search: string): string | null {
  const path = pathname.replace(/\/+$/, '');
  if (!path.startsWith(`${HOME}/`) || NEVER.some((r) => r.test(path))) return null;
  const from = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const k of KEPT) {
    const v = from.get(k);
    if (v) kept.set(k, v);
  }
  const q = kept.toString();
  return q ? `${path}?${q}` : path;
}

/** Keeps where the person is now. A place not worth keeping clears the last one: they left it. */
export function keepPlace(who: { userId: string; teamId: string | null }, pathname: string, search: string, now: number = Date.now()): void {
  const path = placeWorthKeeping(pathname, search);
  if (path) writeDraft<Place>(keyFor(who.userId), { path, teamId: who.teamId }, now);
  else clearDraft(keyFor(who.userId));
}

/** The last place, if they left it under half an hour ago and are still on the same team. */
export function lastPlace(who: { userId: string; teamId: string | null }, now: number = Date.now()): string | null {
  const kept = readDraft<Place>(keyFor(who.userId), now);
  if (!kept || now - kept.savedAt > REOPEN_WITHIN_MS || kept.value?.teamId !== who.teamId || typeof kept.value.path !== 'string') return null;
  const [pathname = '', search = ''] = kept.value.path.split('?');
  // Read back through the same rule, so an address this device holds from an older build is never followed blindly.
  return placeWorthKeeping(pathname, search);
}
