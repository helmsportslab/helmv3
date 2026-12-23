'use client';

import { chAfterArrival } from '../lib/nav-motion';
import { pageHeld } from '../lib/held-page';

/** Whether the device asked to save data or is offline: then nothing is fetched ahead of a tap. */
export function prefetchAllowed(nav: Navigator | undefined): boolean {
  if (!nav) return false;
  if (nav.onLine === false) return false;
  return (nav as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData !== true;
}

/** When the main thread is idle (iOS Safari has no requestIdleCallback, so a short timeout), cancellable. */
export function whenIdle(run: () => void, timeout = 2000): () => void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  // Idle and no page arriving (S2/B4): an idle moment inside a push's 520 ms still waits for it to land.
  let after = () => {};
  const go = () => {
    after = chAfterArrival(run);
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(go, { timeout });
    return () => {
      w.cancelIdleCallback?.(id);
      after();
    };
  }
  const id = window.setTimeout(go, 400);
  return () => {
    window.clearTimeout(id);
    after();
  };
}

/** What stands in line: the pages it still wants, read afresh each time its turn comes, and how it asks for one. */
interface InLine {
  /** 0 goes before 1: the main tabs and the rows on screen, then the rest. */
  rank: 0 | 1;
  /** Wait for an idle moment before each of its pages. */
  idle: boolean;
  wants: () => readonly string[];
  ask: (href: string) => void;
}

/** How often the line looks whether the page it asked for has come, or whether the open page has. */
export const CH_AHEAD_LOOK_MS = 200;
/** How long one page may hold the line: a fetch the signal cut off never comes, and the next one still has its turn. */
export const CH_AHEAD_WAIT_MS = 6_000;

const line: Array<{ who: InLine; asked: Set<string> }> = [];
let coming: { href: string; since: number } | null = null;
let stop: (() => void) | null = null;

/**
 * Whether the page on screen is still coming: the document is still streaming in, or a route's loading screen is up
 * (`ROUTE_SKELETON`, shell/StallLine.tsx, written out here so this file draws in no component).
 */
function opening(): boolean {
  return document.readyState === 'loading' || !!document.querySelector("main[aria-busy='true'][aria-label^='Loading']");
}

function next(): { who: InLine; asked: Set<string>; href: string } | null {
  for (const rank of [0, 1] as const)
    for (const at of line) {
      if (at.who.rank !== rank) continue;
      const href = at.who.wants().find((h) => !at.asked.has(h));
      if (href) return { ...at, href };
    }
  return null;
}

function look(): void {
  const id = window.setTimeout(step, CH_AHEAD_LOOK_MS);
  stop = () => window.clearTimeout(id);
}

function step(idle = false): void {
  stop = null;
  // No one left in line: no timer runs for nobody. `coming` stays, so whoever joins next still waits for that page.
  if (!line.length) return;
  if (coming) {
    if (!pageHeld(coming.href) && Date.now() - coming.since < CH_AHEAD_WAIT_MS) return look();
    coming = null;
  }
  for (;;) {
    const turn = next();
    if (!turn || !prefetchAllowed(typeof navigator === 'undefined' ? undefined : navigator)) return;
    // The page the reader opened comes first, and has the connection to itself.
    if (opening()) return look();
    if (turn.who.idle && !idle) {
      stop = whenIdle(() => step(true));
      return;
    }
    idle = false;
    turn.asked.add(turn.href);
    turn.who.ask(turn.href);
    // Held already: that cost nothing, and the next one goes at once.
    if (!pageHeld(turn.href)) {
      coming = { href: turn.href, since: Date.now() };
      return look();
    }
  }
}

/**
 * The one line every page fetched ahead of a tap stands in (ALL-C24): one page at a time, and none while the page on
 * screen is still coming. Asked for all together, as they were, eight pages rendered at once on the server and shared
 * the phone's connection with the page the reader was waiting for. A press is not in the line: it is the reader's own.
 * Data Saver or no signal stops the line until something next joins it. Returns what leaves it.
 */
export function joinAheadLine(who: InLine): () => void {
  const at = { who, asked: new Set<string>() };
  line.push(at);
  if (!stop) step();
  return () => {
    const i = line.indexOf(at);
    if (i >= 0) line.splice(i, 1);
    if (!line.length) {
      stop?.();
      stop = null;
    }
  };
}

/** Tests only: an empty line. */
export function resetAheadLineForTests(): void {
  stop?.();
  stop = null;
  coming = null;
  line.length = 0;
}
