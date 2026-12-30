'use client';

import { CH_PHONE_QUERY } from '@/clubhouse/lib/phone-query';
import { CH_DUR, CH_EASE } from './motion';
import { CH_RAIL_COOKIE } from './rail-cookie';
import { chMotionModeNow } from './reduced-motion';

/**
 * The curtain between the welcome (or the last onboarding screen) and the
 * dashboard.
 *
 * The fold ends on a still frame: the green frame, the sidebar's green on the
 * left and an empty ivory canvas where the dashboard's canvas will be. The route
 * change after it cannot animate by itself (the welcome unmounts, the dashboard
 * renders on the server), so for the moment in between this draws that same
 * still frame outside React, on top of everything. When the dashboard's frame
 * has mounted and its fonts are in, it fades away over the reveal beat onto the
 * dashboard, which is already in place (there is no first-paint reveal). Nothing ever shows an
 * empty page, and nothing jumps: the frame is the same geometry on both sides.
 *
 * If the dashboard never says it is there (a different destination, an error
 * page), the curtain lifts on its own after a few seconds.
 */

const ID = 'ch-handoff-curtain';
/** On <html> while the curtain is up. */
const HOLD = 'data-ch-handoff';
const SAFETY_MS = 4000;
/** How long the curtain waits, once the dashboard's frame is up, for the page itself to replace its loading skeleton. */
const PAGE_WAIT_MS = 1500;
/** A route's loading skeleton, as each loading.tsx draws it (the same mark RouteFrame reads). */
const SKELETON = "main[aria-busy='true'][aria-label^='Loading']";
const PHONE = CH_PHONE_QUERY;

const ease = `cubic-bezier(${CH_EASE.join(',')})`;

/** The Clubhouse tokens as resolved on the screen handing over, so the curtain matches it exactly (light or dark). */
function token(from: Element | null, name: string, fallback: string): string {
  if (!from) return fallback;
  const v = getComputedStyle(from).getPropertyValue(name).trim();
  return v || fallback;
}

let safety: number | null = null;

export function dropHandoffCurtain(): void {
  if (typeof document === 'undefined' || document.getElementById(ID)) return;
  const from = document.querySelector('[data-ui="clubhouse"]');
  const frame = token(from, '--ch-frame', '#0a331f');
  // On the phone the curtain becomes the header, which is its own green (shell.css .ch-topbar), not the sidebar's.
  const bar = token(from, '--ch-green-800', '#0b3a25');
  // The dashboard's page paint (tokens.css --ch-page-paint: the ivory light over the paper and the linen), resolved on the
  // welcome, which paints its paper and its rising sheet with it: the curtain holds the frame the fold ended on, and lifts
  // onto the same page. The flat linen it was brightened under the lift.
  const page = token(from, '--ch-page-paint', token(from, '--ch-bg-page', '#fbf9f4'));
  // The dashboard draws its sidebar folded to the rail when this browser last folded it (RailToggle), so the curtain's
  // canvas starts where the dashboard's will.
  const folded = document.cookie.split('; ').includes(`${CH_RAIL_COOKIE}=1`);
  const sidebarW = folded ? token(from, '--ch-rail-w', '56px') : token(from, '--ch-sidebar-w', '232px');
  const phone = window.matchMedia(PHONE).matches;
  // At night the fold's strip is the flat frame (auth.css, onboard.css), so the curtain is too.
  const dark = document.documentElement.getAttribute('data-fw-theme') === 'dark';

  const curtain = document.createElement('div');
  curtain.id = ID;
  curtain.setAttribute('aria-hidden', 'true');
  Object.assign(curtain.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483000',
    pointerEvents: 'none',
    // The sidebar's own gradient, so the sidebar text simply appears on the green it will sit on.
    background: phone ? bar : dark ? frame : `linear-gradient(180deg, #0e4029, ${frame})`,
  });
  if (phone) {
    // The phone's frame: the green bar under the status bar, then the parchment sheet with the bar's lip for its top corners
    // (shell.css .ch-topbar::after, --ch-radius-xl). It was 16px, so the corners stepped to 20 as the curtain lifted.
    const sheet = document.createElement('div');
    const lip = token(from, '--ch-radius-xl', '20px');
    Object.assign(sheet.style, {
      position: 'absolute',
      top: `calc(env(safe-area-inset-top, 0px) + ${token(from, '--ch-phone-topbar-h', '50px')})`,
      right: '0',
      bottom: '0',
      left: '0',
      borderRadius: `${lip} ${lip} 0 0`,
      background: page,
    });
    curtain.appendChild(sheet);
  } else {
    const canvas = document.createElement('div');
    // The canvas's own box (shell.css .ch-app and .ch-canvas): the sidebar's width in from the left, 8px in elsewhere, both
    // clear of a sideways phone's or an iPad's safe areas as the shell is.
    Object.assign(canvas.style, {
      position: 'absolute',
      top: '8px',
      right: 'calc(env(safe-area-inset-right, 0px) + 8px)',
      bottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
      left: `calc(env(safe-area-inset-left, 0px) + ${sidebarW})`,
      borderRadius: '16px',
      background: page,
      boxShadow: '0 1px 3px rgb(0 0 0 / 0.25), 0 0 0 1px rgb(0 0 0 / 0.12)',
    });
    curtain.appendChild(canvas);
  }
  document.body.appendChild(curtain);
  // While the curtain is up, anything waiting to play on the dashboard's first sight holds (the sidebar brand's entrance,
  // shell.css): it starts once the dashboard can be seen, not under the curtain.
  document.documentElement.setAttribute(HOLD, '');
  safety = window.setTimeout(() => lift(false), SAFETY_MS);
}

/** Takes the curtain away and lets what was held start. */
function removeCurtain(curtain: HTMLElement): void {
  curtain.remove();
  document.documentElement.removeAttribute(HOLD);
}

/** The dashboard page's own <main>, drawn and on screen: never a route's loading skeleton, never a hidden layout. */
function pageMain(): HTMLElement | null {
  for (const main of Array.from(document.querySelectorAll<HTMLElement>('[data-ui="clubhouse"] main'))) {
    if (main.matches(SKELETON) || !main.getClientRects().length) continue;
    return main;
  }
  return null;
}

/**
 * Resolves once the dashboard has drawn its page in place of its loading skeleton, or after `cap` ms, whichever is first.
 * The frame mounts as soon as the shell's layout has, and the page can still be streaming behind Home's skeleton: the
 * curtain lifted onto that skeleton, the content rise moved the skeleton's blocks, and the page then swapped in.
 */
function pageDrawn(cap: number): Promise<void> {
  const ready = () => !document.querySelector(`[data-ui="clubhouse"] ${SKELETON}`);
  if (cap <= 0 || ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      watch.disconnect();
      window.clearTimeout(timer);
      resolve();
    };
    const watch = new MutationObserver(() => {
      if (ready()) done();
    });
    const timer = window.setTimeout(done, cap);
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
  });
}

/**
 * The hand-off's content rise (design/handoff/auth/src/gh-core.js, GH.reveal): each block of the dashboard's page rises
 * 10px and fades in once, 55ms apart, at most ten per column. Only after the welcome's hand-off, never on an ordinary
 * load (routine first-paint staggers stay retired, D-64), and never under reduced motion (the caller returns first).
 * Only blocks on screen take a beat: the phone's and the desk's layouts are both in the page, one hidden, and a hidden
 * block spent its 55ms in silence.
 */
function riseIn(): void {
  const main = pageMain();
  if (!main) return;
  let i = 0;
  for (const top of Array.from(main.children)) {
    if (!top.getClientRects().length) continue;
    let blk: Element = top;
    while (blk.children.length === 1 && blk.firstElementChild && blk.firstElementChild.children.length) blk = blk.firstElementChild;
    const kids = blk.children.length ? Array.from(blk.children).filter((k) => k.getClientRects().length).slice(0, 10) : [blk];
    for (const k of kids) {
      if (typeof (k as HTMLElement).animate !== 'function') continue;
      (k as HTMLElement).animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], {
        duration: CH_DUR.reveal * 1000,
        delay: 40 + 55 * i++,
        easing: ease,
        fill: 'backwards',
      });
      if (i >= 14) return;
    }
  }
}

/** Called by the dashboard's frame when it has mounted. A no-op when there is no curtain (every ordinary page load). */
export function liftHandoffCurtain(): void {
  lift(true);
}

/** Lifts the curtain: onto the dashboard's page once it is drawn, or (the safety timer) at once onto whatever is there. */
function lift(waitForPage: boolean): void {
  if (typeof document === 'undefined') return;
  const curtain = document.getElementById(ID);
  if (!curtain || curtain.dataset.lifting) return;
  curtain.dataset.lifting = '1';
  if (safety !== null) {
    window.clearTimeout(safety);
    safety = null;
  }
  // Reduce Motion or Settings › Animations off: the curtain goes at once (MOTION-AND-VISUAL 3.11).
  const reduced = chMotionModeNow() !== 'full';
  const go = () => {
    // Two frames: the dashboard's first paint is on screen before the curtain starts to move.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (reduced || typeof curtain.animate !== 'function') {
          removeCurtain(curtain);
          return;
        }
        const phone = window.matchMedia(PHONE).matches;
        // The reference's beats (design/handoff/auth): the phone's dashboard fades in over 380ms, the desktop's over the
        // reveal beat; then, on this hand-off only, the dashboard's content rises into place (gh-core's GH.reveal).
        const a = curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: phone ? 380 : CH_DUR.reveal * 1000, easing: ease, fill: 'forwards' });
        a.onfinish = () => removeCurtain(curtain);
        a.oncancel = () => removeCurtain(curtain);
        riseIn();
      }),
    );
  };
  const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
  // Fonts first, so the text does not swap faces as the curtain lifts; never wait on them more than a moment. The page
  // too, so the curtain never lifts onto the route's skeleton; never more than PAGE_WAIT_MS.
  const fontsIn = fonts?.ready ? Promise.race([fonts.ready, new Promise((r) => setTimeout(r, 600))]) : Promise.resolve();
  Promise.all([fontsIn, pageDrawn(waitForPage ? PAGE_WAIT_MS : 0)]).then(go, go);
}
