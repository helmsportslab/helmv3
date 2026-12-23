'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { GolfUserData } from '@/contexts/golf-user-context';
import { isNativeApp } from '@/lib/utils/capacitor';
import { PUSH_NAVIGATE_EVENT } from '@/lib/utils/push-registration';
import type { ChShellData } from '../data/shell';
import { deepLinkPath } from '../lib/deep-link';
import { keepPlace, lastPlace } from '../lib/last-place';
import { chTrail } from '../lib/track';
import { rebuiltHref } from './nav';

const HOME = '/golf/dashboard';
/** Looked at once per launch: coming back to Home later in the same launch stays on Home. */
const LAUNCH_SEEN = 'ch-reopen-launch-seen';

/** True the first time in a launch. With storage off it is never the first time: better Home than a Home that can't be reached. */
function firstLookThisLaunch(): boolean {
  try {
    if (sessionStorage.getItem(LAUNCH_SEEN) === '1') return false;
    sessionStorage.setItem(LAUNCH_SEEN, '1');
    return true;
  } catch {
    return false;
  }
}

/**
 * Reopen the app where they left it (home-47, Nick's pick, Dec 2026). The iOS app always starts at Home. On a cold start with a
 * round in progress (the shell's own fresh round, saved in the last 12 hours) it goes on to that round, which opens on the hole
 * and shot it was left at; otherwise to the page they left, if that was under 30 minutes ago (last-place.ts).
 *
 * It steps aside for anything the person asked for: a link or a notification that opened the app, or a touch before it moved.
 * It pushes over Home, so Back leads to Home. Nothing on the web, and nothing offline (the page wouldn't load).
 */
export function ReopenWhereLeft({ userData, round }: { userData: GolfUserData; round: ChShellData['roundInProgress'] }) {
  const router = useRouter();
  const pathname = usePathname() ?? HOME;
  const search = useSearchParams()?.toString() ?? '';
  const { userId, role } = userData;
  const teamId = userData.teamId ?? null;
  // Until the launch has been answered, Home on screen is only where the app starts, not a place they went to.
  const settled = useRef(false);
  const start = useRef({ round, role, userId, teamId });

  useEffect(() => {
    if (!isNativeApp()) return;
    if (!firstLookThisLaunch() || window.location.pathname.replace(/\/$/, '') !== HOME || window.location.search || !navigator.onLine) {
      settled.current = true;
      return;
    }
    const { round: r, role: as, ...who } = start.current;
    const to = as === 'player' && r ? rebuiltHref(`${HOME}/rounds/continue/${r.id}`, 'player') : null;
    const href = to ?? rebuiltHref(lastPlace(who) ?? '', as);
    if (!href) {
      settled.current = true;
      return;
    }
    let theirs = false;
    const yieldTo = () => {
      theirs = true;
    };
    window.addEventListener(PUSH_NAVIGATE_EVENT, yieldTo);
    window.addEventListener('pointerdown', yieldTo, true);
    const stop = () => {
      window.removeEventListener(PUSH_NAVIGATE_EVENT, yieldTo);
      window.removeEventListener('pointerdown', yieldTo, true);
    };
    void import('@capacitor/app')
      .then(async ({ App }) => deepLinkPath((await App.getLaunchUrl())?.url, window.location.origin))
      // The App plugin isn't in this build: no link could have opened it.
      .catch(() => null)
      .then((link) => {
        stop();
        settled.current = true;
        if (theirs || link || window.location.pathname.replace(/\/$/, '') !== HOME) return;
        chTrail(to ? 'reopen round in progress' : 'reopen last page');
        router.push(href);
      });
    return () => {
      theirs = true;
      stop();
    };
  }, [router]);

  // Where they are, kept as they move and again as the app goes to the background, so the half hour runs from when they left.
  useEffect(() => {
    if (!isNativeApp()) return;
    const keep = () => {
      if (settled.current) keepPlace({ userId, teamId }, pathname, search);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    keep();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [userId, teamId, pathname, search]);

  return null;
}
