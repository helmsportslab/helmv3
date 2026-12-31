'use client';

/**
 * When the last Back or Forward happened (popstate), for the page it brings back: RouteFrame returns that page to where
 * it was scrolled, and useArrivalPainted renders all of it in its first frame, so the scroll has the height to land on.
 *
 * Capture, so the mark is set before the router's popstate listener: React commits a Back inside that listener, and a
 * bubbling listener (registered later, as this chunk loads after the router's) had not run yet when the page read it,
 * so every Back opened the page at its top (WebKit, Stats → player → Back, 6 of 6 runs, 2026-10-16).
 *
 * Chromium calls a window's popstate listeners in the order they were added, capture or not, so there the router still went
 * first and every Back opened at the top (Rounds, Stats and Tournaments, 2026-12-31). The Navigation API's `navigate` fires
 * before any popstate, so a traversal sets the mark there. A browser without it keeps the listener above.
 */
/** A page shown within this long of a Back or Forward is a return. */
export const CH_RETURN_WINDOW_MS = 1500;
let poppedAt = -Infinity;
/** While `sheet-back` takes a step of its own off the history: no Back of the person's, and no page is returned to. */
let own = false;
export const chOwnStep = (on: boolean) => {
  own = on;
};
const mark = () => {
  // The step a closing pop up or a saved form takes off the history: the page opened next is a new one, not a return.
  if (!own) poppedAt = Date.now();
};
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', mark, true);
  // Typed as always there; Safari before 26.2 has none.
  const navigation: Navigation | undefined = window.navigation;
  navigation?.addEventListener('navigate', (e) => {
    if (e.navigationType === 'traverse') mark();
  });
}

/** Whether the page shown now is a return by Back or Forward. */
export function chReturning(): boolean {
  const since = Date.now() - poppedAt;
  // A mark ahead of the clock (the clock was set back) is no return.
  return since >= 0 && since < CH_RETURN_WINDOW_MS;
}
