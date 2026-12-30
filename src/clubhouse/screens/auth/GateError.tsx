'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { PlainRouteError } from '../../ui/PlainRouteError';
import type { RouteErrorViewProps } from '../../lib/route-error';

/** The dashboard's own addresses: nobody is at the door there, so a crash of the shell itself is not the sign-in room's. */
const inDashboard = (route: string | undefined) => route === '/golf' || !!route?.startsWith('/golf/dashboard');

/** How long the room may take to arrive before the small screen stands in for it. */
const ROOM_WAIT_MS = 400;

/**
 * A GolfHelm page that crashed outside the Clubhouse shell. On the front door (the sign-in room's pages, onboarding, a
 * join link) it is the same room as the page that failed (GateErrorRoom); a crash of the shell itself is the one small
 * error screen. `RouteErrorBoundary` classifies, logs and recovers; this only draws. Every non-admin `error.tsx` under
 * `src/app/golf` hands it in as `outsideShell`, and every page carries its `error.tsx`, so this file stays small: the
 * room is fetched when a page has failed, and the small screen stands in when it can't be (ALL-C12).
 */
export function GateError(props: RouteErrorViewProps) {
  const plain = inDashboard(props.route);
  const [Room, setRoom] = useState<ComponentType<RouteErrorViewProps> | null>(null);
  const [late, setLate] = useState(false);

  useEffect(() => {
    if (plain) return undefined;
    let here = true;
    const timer = setTimeout(() => setLate(true), ROOM_WAIT_MS);
    import('./GateErrorRoom')
      .then(({ GateErrorRoom }) => {
        if (here) setRoom(() => GateErrorRoom);
      })
      .catch(() => {
        if (here) setLate(true);
      });
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [plain]);

  if (Room) return <Room {...props} />;
  return plain || late ? <PlainRouteError {...props} /> : null;
}
