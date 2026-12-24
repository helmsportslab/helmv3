'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { chNavPath } from './nav-path';
import { chReturning } from './pop-mark';

/**
 * One Back for every page (practice-25, qualifiers-25). A Back button that opens its parent as a new page opens it at the
 * top and leaves one more page in the history; one that steps back whenever the browser has any history leaves the app
 * when the page before was somebody else's. This knows which page of ours came before the one showing:
 *
 * - Where the browser says so (the Navigation API: Chrome, Safari 26.2), it is asked. It lists only our own pages,
 *   the sign-in room and the public site among them: those are never one to go back to.
 * - Elsewhere (the app on an older iPhone) the pages are noted as they are shown (`chTrailShown`), and the history's length tells a
 *   page opened from one that took another's place. What it doesn't know, and a page it doesn't expect, sends Back to the parent.
 *
 * Several entries of the page showing (a tab in its address, an open pop up) count as the one page: Back leaves it.
 */
interface Before {
  path: string;
  /** How far back in the history it is. */
  steps: number;
}

/** Past this many entries a browser drops the oldest and the length stops growing (Chrome keeps 50), so it says nothing. */
const LENGTH_MAX = 50;
/** A second tap on Back inside this long, with the page still showing, is the first one's. */
const TWICE_MS = 1000;

/** The page an address opens, as RouteFrame tells pages apart: a player's stats is a page of its own on Stats' address. */
const pageOf = (href: string) => {
  const url = new URL(href, location.origin);
  return chNavPath(url.pathname, url.search);
};

/** A page of the app itself. The sign-in room and the public site are ours too, but nobody signed in means to go back to them. */
const inApp = (page: string) => /^\/golf\/dashboard(?=[/?#]|$)/.test(page);

let trail: string[] = [];
let at = -1;
let length = 0;
let search = '';
let steppedAt = -Infinity;

/** RouteFrame's page changed (`page` is its chNavPath). */
export function chTrailShown(page: string, returning: boolean = chReturning()): void {
  const now = window.history.length;
  if (at >= 0 && trail[at] === page) {
    // The same page again (a team switch, a second report): nothing moved.
  } else if (at >= 0 && returning) {
    if (trail[at - 1] === page) at -= 1;
    else if (trail[at + 1] === page) at += 1;
    else [trail, at] = [[page], 0];
  } else if (at >= 0 && (now !== length || at < trail.length - 1)) {
    // Opened: the length grew, or pages ahead of this one were dropped for it.
    trail = [...trail.slice(0, at + 1), page];
    at += 1;
  } else if (at >= 0) {
    // Same length with nothing ahead: it took the last page's place.
    trail[at] = page;
  } else {
    [trail, at] = [[page], 0];
  }
  length = now;
  search = window.location.search;
  steppedAt = -Infinity;
}

/** The page frame is gone (a live round, the sign-in room): what is opened from there on isn't noted, so nothing before it counts. */
export function chTrailLeft(): void {
  trail = [];
  at = -1;
  length = 0;
  search = '';
  steppedAt = -Infinity;
}

/** Our page before the one showing, or null: there is none, or it isn't known. */
export function chPageBefore(): Before | null {
  if (typeof window === 'undefined') return null;
  const nav = (window as { navigation?: { entries(): Array<{ url: string | null }>; currentEntry: { index: number } | null } }).navigation;
  if (nav?.currentEntry) {
    const entries = nav.entries();
    const now = nav.currentEntry.index;
    const here = pageOf(location.href);
    for (let i = now - 1; i >= 0; i--) {
      const url = entries[i]?.url;
      // An entry that won't give its address is not one to send anybody to.
      if (!url) return null;
      const path = pageOf(url);
      if (path !== here) return inApp(path) ? { path, steps: now - i } : null;
    }
    return null;
  }
  const before = trail[at - 1];
  if (!before || trail[at] !== pageOf(location.href) || window.history.length >= LENGTH_MAX) return null;
  // The page's own address moved on and it may hold several entries: how many isn't known.
  if (window.location.search !== search && window.history.length !== length) return null;
  return { path: before, steps: 1 };
}

/**
 * Steps back to `parent` when that is the page before this one. False when it isn't, and the caller goes to the address.
 * `any`: a Back that names no page (it says only "Back") steps to whichever page of ours came before.
 */
export function stepBackTo(parent: string, { any = false }: { any?: boolean } = {}): boolean {
  if (Date.now() - steppedAt < TWICE_MS) return true;
  const before = chPageBefore();
  if (!before || !(any || before.path === pageOf(parent))) return false;
  steppedAt = Date.now();
  window.history.go(-before.steps);
  return true;
}

/** A Back button's press: a step back to the page it names, with its place in the list, or that page's address in this one's place. */
export function useBackTo(parent: string, { any = false }: { any?: boolean } = {}): () => void {
  const router = useRouter();
  return useMemo(
    () => () => {
      if (!stepBackTo(parent, { any })) router.replace(parent);
    },
    [router, parent, any],
  );
}
