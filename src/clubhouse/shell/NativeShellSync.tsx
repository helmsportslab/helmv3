'use client';

import { useEffect, useRef } from 'react';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { hasShellCapability, setAppBadge, setQuickActions } from '@/lib/native/helm-shell';
import { appBadgeCount, quickActionsFor } from '../lib/native-shell';

/**
 * Keeps the iPhone app's shell in step with the signed-in person (native premium pass, 2026-12-16): the Home Screen
 * quick actions for their role, and the app icon's badge for their unread messages. Renders nothing. On the web and on
 * a build without the shell bridge every call is a no-op (src/lib/native/helm-shell.ts).
 */
export function NativeShellSync({ personRole }: { personRole: string }) {
  const badges = useNotificationBadges();
  const count = appBadgeCount(badges);

  // Quick actions: once per role per page (iOS keeps them across launches; sign-out clears them).
  useEffect(() => {
    if (!hasShellCapability('quickActionsV1')) return;
    void setQuickActions(quickActionsFor(personRole));
  }, [personRole]);

  // The badge: on every change of the count, and not again for the same number.
  const sent = useRef<number | null>(null);
  useEffect(() => {
    if (sent.current === count || !hasShellCapability('badgeV1')) return;
    sent.current = count;
    void setAppBadge(count);
  }, [count]);

  return null;
}
