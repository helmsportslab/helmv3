'use client';

import { useEffect, useRef } from 'react';
import { chMoveOver, chMoveUnderWay, chNavHeld } from './nav-once';
import { chOwnStep } from './pop-mark';

/**
 * Back closes the pop up on top (calendar-21): each open Modal or sheet is one same-address step in the browser's
 * history, so Back and the iOS edge swipe take that step and the page under it stays. The pop up answers as its own
 * Close would: it closes, asks first when something typed isn't saved, or stays put while it saves; one that stays open
 * gets its step back.
 *
 * The open pop ups are counted together, not one by one, because they open over each other and close in one go (Discard
 * closes the question and the sheet): the step's state carries how many were open (`chSheet`), and `sync` moves the
 * history to match the count once a commit has settled. Two things keep a close from disturbing the page:
 * - the steps it takes off are kept from every later `popstate` listener. Next's router answers a popstate by dropping
 *   the refresh under way, which is the one a save asks for as its form closes.
 * - while a page is on its way (a button that closes the pop up and opens a page), nothing is taken off, or the Back
 *   could undo that page. The step left under the new page is stepped over when Back reaches it.
 */
type State = { chSheet?: number } | null;
/** How long a Back of our own may take to land before it is no longer waited for. */
const SETTLE_MS = 400;
/** How long to wait before looking again whether the page on its way has opened. */
const NAV_RETRY_MS = 100;

const live: Array<{ back: () => void }> = [];
/** The address the steps stand on: a Back that lands elsewhere left the page, and nothing here is asked. */
let base = '';
let ownPop: number | null = null;
let queued: number | null = null;


const level = () => (window.history.state as State)?.chSheet ?? 0;

function queue(ms = 0) {
  if (queued !== null) return;
  queued = window.setTimeout(() => {
    queued = null;
    // A timer still waiting when the page is torn down (a test ending) has no history left to keep.
    if (typeof window !== 'undefined') sync();
  }, ms);
}

/** What to do once the history stands on the page itself (`chStepOff`). */
let waited = false;
let onPage: (() => void) | null = null;
/** How many steps `sync` last left standing: a refresh rewrites the entry's state and takes `chSheet` with it. */
let standing = 0;
const held = () => level() || (live.length && window.location.pathname === base ? standing : 0);

function step(by: number) {
  chOwnStep(true);
  ownPop = window.setTimeout(() => landed(true), SETTLE_MS);
  window.history.go(by);
}

function landed(late = false) {
  if (typeof window === 'undefined') return;
  if (ownPop !== null) window.clearTimeout(ownPop);
  ownPop = null;
  chOwnStep(false);
  standing = level();
  if (onPage) {
    // Late: the page was busy and the step may still be on its way, so it is waited for once more before going anyway.
    if (late && !waited) {
      waited = true;
      ownPop = window.setTimeout(() => landed(true), SETTLE_MS);
      return;
    }
    if (!late && level() > 0) return step(-level());
    waited = false;
    const go = onPage;
    onPage = null;
    go();
  }
  queue();
}

/**
 * Runs `go` with the history on the page's own entry, not on a step a pop up or an unsaved form holds over it. For a move
 * that replaces the page: replacing the held step instead would leave the page one Back away (a form just saved, ready to be
 * sent again).
 */
export function chStepOff(go: () => void): void {
  const by = held();
  if (by === 0 && ownPop === null) return go();
  onPage = go;
  waited = false;
  if (ownPop === null) step(-by);
}

function sync() {
  if (ownPop !== null) return;
  const at = level();
  // A reload keeps the entry's `chSheet` and forgets `base`, so the first pop up after one says where it stands too.
  if (live.length && (at === 0 || !base)) base = window.location.pathname;
  if (at < live.length) {
    // A saved form still counts as open until its page goes. A step taken now would be what the new page replaces, and Back
    // would open the form again. (A pop up that opens over a page on its way ends that move first: `chMoveOver`.)
    if (chMoveUnderWay()) return queue(NAV_RETRY_MS);
    // The state under it goes along (Next's own, a pushed phone screen's, a deep link's), so each still reads its step.
    for (let n = at + 1; n <= live.length; n++) window.history.pushState({ ...(window.history.state as object | null), chSheet: n }, '');
    standing = live.length;
  } else if (at > live.length) {
    if (chNavHeld() || chMoveUnderWay()) queue(NAV_RETRY_MS);
    else step(live.length - at);
  }
}

function onPop(e: PopStateEvent) {
  if (!base && !live.length && ownPop === null) return;
  if (ownPop !== null) {
    e.stopImmediatePropagation();
    return landed();
  }
  const at = level();
  // A step left under a page that was opened from a pop up: the page is back, so on to where it stands.
  if (at > live.length) return step(live.length - at);
  if (at === live.length || window.location.pathname !== base) return;
  live.at(-1)!.back();
  // Still open (it asked, or it is saving): it takes its step again.
  queue();
}

// Register before the router mounts. Chromium can deliver a Window history
// event to earlier listeners first even with capture. Waiting for the first
// sheet lets a same-address cleanup trigger a full router traversal on Escape.
if (typeof window !== 'undefined') window.addEventListener('popstate', onPop, true);

/** While `open`, Back calls `onBack` (the pop up's own close request) instead of leaving the page. */
export function useSheetBack(open: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!open) return;
    const mine = { back: () => latest.current() };
    live.push(mine);
    chMoveOver();
    queue();
    return () => {
      live.splice(live.indexOf(mine), 1);
      queue();
    };
  }, [open]);
}
