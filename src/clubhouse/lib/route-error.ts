import { createContext, useContext, type ComponentType } from 'react';

/**
 * A route error's kinds, words and numbers, and the hook a boundary uses to ask for the shell's view of one. This file is
 * in the first files of every page, because every page carries its `error.tsx`: it imports nothing but React (ALL-C12). The
 * views that draw these words (ui/Notices, screens/auth/GateErrorRoom) import from here, never the other way round.
 */

/** FAILURE_COPY.page: a whole page that couldn't be drawn. */
export const PAGE_FAILED_LINE = 'Nothing you saved is lost. Try again.';

export type RouteErrorKind = 'chunk' | 'stale-action' | 'offline' | 'transient' | 'load' | 'unknown';

export const ROUTE_ERROR_COPY: Record<RouteErrorKind, { title: string; body: string }> = {
  // The page's read failed while the browser says it has no network (GAP-S-05): the cause the browser names, and the
  // promise RouteErrorBoundary keeps by trying again on the `online` event, never by retrying into the same failure.
  offline: {
    title: 'You’re offline',
    body: 'This page needs a connection. It loads by itself when you’re back online.',
  },
  chunk: {
    title: 'A newer version of GolfHelm is ready',
    body: 'This page was built for an older version. Reloading picks up the new one; nothing you saved is lost.',
  },
  'stale-action': {
    title: 'This page is out of date',
    body: 'GolfHelm updated while it was open. Reload to continue where you were.',
  },
  transient: {
    title: 'GolfHelm is slow to respond',
    body: `GolfHelm didn’t answer in time. ${PAGE_FAILED_LINE}`,
  },
  load: {
    title: 'This page didn’t finish loading',
    body: PAGE_FAILED_LINE,
  },
  unknown: {
    title: 'This page didn’t load',
    body: PAGE_FAILED_LINE,
  },
};

/** Catalog numbers of the full-page error views (docs/clubhouse/catalog/shell.md). */
export const ROUTE_ERROR_CODE: Record<RouteErrorKind, string> = {
  chunk: 'CH-1202',
  'stale-action': 'CH-1203',
  offline: 'CH-1290',
  transient: 'CH-1204',
  load: 'CH-1205',
  unknown: 'CH-1206',
};

export interface RouteErrorViewProps {
  kind: RouteErrorKind;
  isRetrying: boolean;
  retryCount: number;
  onRetry: () => void;
  homePath?: string;
  /** The route that failed (the boundary's `route`), so a load or unknown failure can name the page. */
  route?: string;
  digest?: string;
  devDetail?: string;
}

const ShellErrorView = createContext<ComponentType<RouteErrorViewProps> | null>(null);

/** The Clubhouse shell hands its route error view down (ClubhouseFrame, ClubhouseRouteError), so a boundary inside it need not import it. */
export const ShellErrorViewProvider = ShellErrorView.Provider;

/** The shell's route error view, or null outside the Clubhouse shell. */
export function useShellErrorView(): ComponentType<RouteErrorViewProps> | null {
  return useContext(ShellErrorView);
}
