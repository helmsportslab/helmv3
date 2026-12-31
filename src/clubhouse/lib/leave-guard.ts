/**
 * Unsaved work on the page, for every way off it. A form registers its question here (`chHoldLeaving`); the bar's Back key,
 * search, the bell, quick chat and any other push in code go through `chAskToLeave` (shell/offline-nav.tsx wraps the router),
 * so none of them drops what was typed. Links are heard by the form's own click listener.
 */
type Ask = (go: () => void) => void;

/** The forms with something unsaved, the newest last. */
const guards: Ask[] = [];
/** The person has answered (or the work is saved): what runs now opens without asking again. */
let passing = false;

/** Runs `go` (a way off the page) with no question. */
export function chLeaveNow(go: () => void): void {
  const was = passing;
  passing = true;
  try {
    go();
  } finally {
    passing = was;
  }
}

/** Runs `go`, or asks first while a form on the page has something unsaved. */
export function chAskToLeave(go: () => void): void {
  const ask = passing ? undefined : guards.at(-1);
  if (ask) ask(() => chLeaveNow(go));
  else go();
}

/** Whether `href` opens another page of this app than the one on screen. */
export function chLeavesPage(href: string): boolean {
  const url = new URL(href, location.href);
  return url.origin === location.origin && url.pathname !== location.pathname;
}

/** Holds the page: `ask` gets every way off it until the returned function is called. */
export function chHoldLeaving(ask: Ask): () => void {
  guards.push(ask);
  return () => {
    const at = guards.lastIndexOf(ask);
    if (at >= 0) guards.splice(at, 1);
  };
}
