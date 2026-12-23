'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useEffect, useRef } from 'react';
import { livePlanVersion } from '@/app/golf/actions/practice-plans';
import { isOffline } from '../../../../lib/use-action';
import { useToast } from '../../../../ui/Toast';
import type { PlayerStop } from './PlayerPractice';

/** How often a plan open during practice asks whether the coach has changed it. */
export const PLAN_CHECK_MS = 60_000;

/** Not under someone's hands: a refresh could cost a score they are typing. The next minute asks again. */
function busy(): boolean {
  if (document.querySelector('dialog[open], :is([role="dialog"], [role="alertdialog"]):not(dialog):not([aria-hidden="true"])')) return true;
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.matches('input, textarea, select') || el.isContentEditable);
}

/**
 * practice-56: a plan left open during practice kept the stations it opened with, so a player walked to the old one. While practice is on
 * (its first stop's start to its last stop's end) this asks once a minute which version players have, fetches the page again when it is
 * a new one, and says so once, when the new plan is on screen. Outside those hours, out of sight or offline it asks nothing.
 */
export function PlanChangeWatch({ planId, version, stops }: { planId: string; /** The version on screen. */ version: number; stops: PlayerStop[] }) {
  const router = useRouter();
  const toast = useToast();
  const live = useRef({ router, toast });
  live.current = { router, toast };
  const from = Math.min(...stops.flatMap((s) => (s.startsAt == null ? [] : [s.startsAt])));
  const to = Math.max(...stops.flatMap((s) => (s.endsAt == null ? [] : [s.endsAt])));

  const shown = useRef({ planId, version });
  useEffect(() => {
    const was = shown.current;
    shown.current = { planId, version };
    // A new version of the same plan came in under a page left open, by this check or by any other refresh.
    if (was.planId === planId && was.version !== version) live.current.toast({ title: 'Your coach changed the plan', code: 'CH-17123' });
  }, [planId, version]);

  useEffect(() => {
    let gone = false;
    const t = window.setInterval(() => {
      const now = Date.now();
      if (!(now >= from && now < to) || document.visibilityState !== 'visible' || isOffline() || busy()) return;
      void livePlanVersion({ planId })
        .then((r) => {
          if (gone || !r.ok || r.version === version || busy()) return;
          startTransition(() => live.current.router.refresh());
        })
        .catch(() => {
          // No answer this minute: the plan on screen stays, and the next minute asks again.
        });
    }, PLAN_CHECK_MS);
    return () => {
      gone = true;
      window.clearInterval(t);
    };
  }, [planId, version, from, to]);

  return null;
}
