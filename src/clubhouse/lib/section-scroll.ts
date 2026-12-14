'use client';

import { CH_PHONE_QUERY } from './phone-query';
import { CH_SECTION_LINK } from './section-links';

/**
 * NA-3 (owner pick, 3 Dec 2026; it reverses CH-1904 for a section switch): on the phone each section keeps its place,
 * as an iOS tab does. A tap on another section in the section menu (a tile or row, `CH_SECTION_LINK`) is noted here, as
 * the tap happens, and the
 * RouteFrame of the section it opens puts that section back where it was left (shell/RouteFrame.tsx), in its first
 * frame, with no scroll animation. Everything else is as it was: a drill-in opens at the top (CH-1904), Back and Forward
 * restore (chReturning), choosing the open section again scrolls it to the top (CH-1907, shell/SectionMenu.tsx), and the
 * desk is unchanged (its sidebar is not the menu, and this listens on a phone layout only).
 *
 * A kept place goes stale when something changes the sections under it: a write that adds or removes a row
 * (invalidatePrefetchTabs, a round posted or discarded) or a team switch. Then the section opens at the top, so a new row
 * is never hidden above the fold. Places live for the tab's session only (RouteFrame's `scrolled` map).
 */

/** How long a section tap waits for its page to commit before it no longer counts (a stalled load is a fresh arrival). */
export const CH_SECTION_SWITCH_WINDOW_MS = 10_000;

let pending: { to: string; at: number } | null = null;
let changedAt = 0;

const bare = (path: string) => path.replace(/\/$/, '') || '/';

/** Notes a section-menu tap to another section (a phone only). Exported for tests; the document listener below calls it. */
export function noteSectionTap(a: HTMLAnchorElement, now: number = Date.now()): void {
  if (!a.closest(CH_SECTION_LINK)) return;
  if (!window.matchMedia?.(CH_PHONE_QUERY).matches) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  // Retapping the open section is CH-1907's scroll to the top, not a switch.
  if (bare(url.pathname) === bare(location.pathname)) return;
  pending = { to: bare(url.pathname), at: now };
}

/**
 * Whether the page now arriving at `path` came by a section-menu tap: true once, for the frame that takes it, within the
 * window. Any other arrival (a drill-in, a link, a Back) is false and drops a stale tap.
 */
export function takeSectionSwitch(path: string, now: number = Date.now()): boolean {
  const p = pending;
  pending = null;
  return !!p && p.to === bare(path) && now - p.at <= CH_SECTION_SWITCH_WINDOW_MS;
}

/** Every kept place from before now is stale (a write that changes a section, a team switch). */
export function noteSectionsChanged(now: number = Date.now()): void {
  changedAt = now;
}

/** When the sections last changed under their kept places (0: never this session). */
export function sectionsChangedAt(): number {
  return changedAt;
}

/** Test-only: forget the tap and the change. */
export function __resetSectionScrollForTests(): void {
  pending = null;
  changedAt = 0;
}

function onClick(e: MouseEvent) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (a) noteSectionTap(a);
}

// Capture, so the tap is known before the menu's own handler starts the navigation.
if (typeof window !== 'undefined') document.addEventListener('click', onClick, true);
