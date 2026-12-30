'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { isDemoMetadataUser } from '@/lib/demo/gate-probe';

/**
 * "Share how I use the app": one choice per person, off until they turn it on in Settings (settings-11, picked by the
 * owner: ask, off until yes). PostHog, Datadog and Vercel's page counts run only while it is on. Sentry's crash
 * reports always go; its page timings and recordings of ordinary visits wait for the yes too (sentry-usage-gate.ts).
 *
 * Kept like CoachHelm's permission (lib/coachhelm/ai-consent.ts), in the person's own auth metadata, so it follows them
 * to every device and needs no table. It is read from the session already in this browser, with no request. With nobody
 * signed in there is no yes to read, so nothing is shared.
 */

/** The `user_metadata` key the choice is kept under. */
export const USAGE_SHARE_METADATA_KEY = 'usage_share';
/** Raise this when a new tool or a new kind of data joins: an older yes then no longer counts. */
export const USAGE_SHARE_VERSION = 1;

/** `shared-login` is the demo coach's: many people use it, so nobody can answer for the rest, and it is never on. */
export type UsageShare = 'reading' | 'off' | 'on' | 'shared-login';

/** True only for a yes given to what is shared today. Anything else (never asked, no, an older yes) is no. */
export function hasSharedUsage(metadata: unknown): boolean {
  const raw = (metadata as Record<string, unknown> | null | undefined)?.[USAGE_SHARE_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return false;
  const { status, version } = raw as Record<string, unknown>;
  return status === 'yes' && typeof version === 'number' && version >= USAGE_SHARE_VERSION;
}

let current: UsageShare = 'reading';
/** The sign-in cookie the last read went by. The same cookie means the same answer. */
let readFrom: string | null = null;
/** Whose answer `current` is. */
let answerOf: string | null = null;
/** Counts reads and saves, so a slow read never undoes a choice made after it began. */
let turn = 0;
const listeners = new Set<() => void>();

function settle(next: UsageShare) {
  if (next === current) return;
  current = next;
  listeners.forEach((tell) => tell());
}

/** The sign-in cookie @supabase/ssr keeps (in parts when it is long), or an empty string with nobody signed in. */
const signInCookie = () =>
  document.cookie
    .split('; ')
    .filter((part) => /^sb-[^=]*-auth-token(\.\d+)?=/.test(part))
    .join('; ');

/** Who the cookie signs in, or null when it can't be read. Only compared with the last person, never trusted. */
function personIn(cookie: string): string | null {
  try {
    const raw = cookie
      .split('; ')
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((part) => decodeURIComponent(part.slice(part.indexOf('=') + 1)))
      .join('');
    const readable = (part: string) => atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const session = JSON.parse(raw.startsWith('base64-') ? readable(raw.slice('base64-'.length)) : raw) as { access_token: string };
    const { sub } = JSON.parse(readable(session.access_token.split('.')[1] ?? '')) as { sub?: unknown };
    return typeof sub === 'string' && sub ? sub : null;
  } catch {
    return null;
  }
}

/** Reads the signed-in person's choice. Cheap to call on every page: it only looks again when the sign-in changed. */
export async function readUsageShare(): Promise<void> {
  const cookie = signInCookie();
  if (cookie === readFrom) return;
  readFrom = cookie;
  const mine = ++turn;
  const person = personIn(cookie);
  const samePerson = person !== null && person === answerOf;
  answerOf = person;
  if (!cookie) return settle('off');
  // Somebody else signed in without a sign-out first: the last person's yes stops here, not once theirs is read.
  if (!samePerson) settle('reading');
  let next: UsageShare = 'off';
  try {
    const { createClient } = await import('@/lib/supabase/client');
    const { data } = await createClient().auth.getSession();
    const user = data.session?.user;
    next = isDemoMetadataUser(user) ? 'shared-login' : hasSharedUsage(user?.user_metadata) ? 'on' : 'off';
  } catch {
    // Not readable is not a yes. The next page looks again.
    if (mine === turn) readFrom = null;
  }
  if (mine === turn) settle(next);
}

/** Saves the choice. The tools start or stop only once it is saved. */
export async function saveUsageShare(share: boolean): Promise<{ success: boolean; error?: string }> {
  const { createClient } = await import('@/lib/supabase/client');
  const choice = { status: share ? 'yes' : 'no', at: new Date().toISOString(), version: USAGE_SHARE_VERSION };
  const { error } = await createClient().auth.updateUser({ data: { [USAGE_SHARE_METADATA_KEY]: choice } });
  if (error) return { success: false, error: error.message };
  turn++;
  settle(share ? 'on' : 'off');
  return { success: true };
}

export const isSharingUsage = () => current === 'on';
export const usageShareNow = (): UsageShare => current;

/** Tells `tell` each time the choice changes. Returns the way to stop. */
export function onUsageShare(tell: (choice: UsageShare) => void): () => void {
  return subscribe(() => tell(current));
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** The choice, for the switch in Settings. */
export function useUsageShare(): UsageShare {
  return useSyncExternalStore(subscribe, () => current, () => 'reading');
}

/** For the usage tools: true while the signed-in person shares, looked at again on every page. */
export function useSharingUsage(): boolean {
  const pathname = usePathname();
  useEffect(() => {
    void readUsageShare();
  }, [pathname]);
  return useUsageShare() === 'on';
}
