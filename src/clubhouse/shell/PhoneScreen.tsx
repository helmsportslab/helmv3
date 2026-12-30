'use client';

import { m, usePresence } from 'motion/react';
import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CH_EASE_IOS_CSS, CH_PUSH_MS, chFade } from '../lib/motion';
import { endShare, flyShare, forgetShare, shareFlying } from '../lib/share-morph';
import { useChMotionMode, useChReducedMotion } from '../lib/reduced-motion';
import { usePaintedAfter } from '../lib/use-painted';
import { poppedByUA } from '../lib/ua-pop';
import { CH_POP_TWEEN, CH_PUSH_TWEEN, CH_UNDERLAY_SHIFT, usePhoneCover, usePhoneImmersive, usePhonePushed } from './phone-chrome';
import { useEdgeSwipeBack, type EdgeExitHold } from './use-edge-swipe';
import { useOverlayScrollLock } from '../lib/overlay-scroll';
import { isNativeApp } from '@/lib/utils/capacitor';

/**
 * A pushed phone screen (a thread, details, a new message): it slides in over the page over 520 ms on the iOS curve
 * (S4.1, the route push's own beat) and back out on pop on the same timing, so the page beneath is free again at once; it fades when
 * motion is reduced (CH-1610). The page it covers draws back 30% of the width and dims as it comes in, and
 * returns with it as it pops (PhoneUnderlay, CH-1618); a screen with another pushed over it (`covered`) does the same.
 * When iOS has already played the pop itself (the edge swipe), it leaves at once rather than slide out a second time
 * (CH-1908). While it is up, the shell's top bar is inert and hidden from assistive tech (CH-1809), and focus moves to
 * the screen's title so VoiceOver starts there. Whether the dock goes too is the screen's `immersive` choice: only one
 * with a composer or fields at its foot (and the round, which has no PhoneScreen) hides it; any other push keeps the
 * Resume round accessory up, as iOS keeps its tab bar for a push (NATIVE_FEEL P2-3). A finger that starts at the left
 * edge drags the screen back (use-edge-swipe.ts, shell-gestures.md), where the native gesture is not already doing it.
 * Render it inside `AnimatePresence` so the pop animates too. Its own top bar is a `PhoneBar`.
 */
export function PhoneScreen({
  labelledBy,
  className,
  children,
  code,
  keyboardAware = false,
  immersive = keyboardAware,
  covered = false,
  share = false,
}: {
  /** The id of the screen's title in its `PhoneBar`. */
  labelledBy: string;
  className?: string;
  children: ReactNode;
  /** Catalog number (docs/clubhouse/catalog). */
  code?: string;
  /**
   * The screen has a composer or a field at its foot: it lifts by the iOS
   * keyboard's height (`--keyboard-height`) and tells the shell not to
   * scroll fields into view itself (`data-fw-keyboard-aware`).
   */
  keyboardAware?: boolean;
  /**
   * The screen takes the whole phone, dock included: a composer that sits on the keyboard, a full-page flow. Off by
   * default for every other push, which keeps the dock's Resume round accessory (and the screen stops above it). A
   * keyboard-aware screen is immersive unless it says otherwise.
   */
  immersive?: boolean;
  /** Another screen is pushed over this one: it is inert until that one pops. */
  covered?: boolean;
  /**
   * The row that opened it captured a figure (`captureShare`, lib/share-morph.ts): that figure rides the push into the
   * same figure on this screen (MO-11). Only for a tapped push with motion on; anything else lets the capture go.
   */
  share?: boolean;
}) {
  usePhoneImmersive(immersive);
  usePhoneCover(!immersive);
  // Leaving, it no longer holds the page back: the page returns as it slides out.
  const [present, safeToRemove] = usePresence();
  // The screen's first commit is its frame alone and its content follows in a deferred render (POP-02). The slide, and the
  // page beneath drawing back, wait for that content and one painted frame (`go`): the screen arrives drawn, so the list
  // never slides away from a blank strip with the messages popping in after. That wait ends at PUSH_WAIT_MS (STAT-C18):
  // a screen heavier than that sets off with its outline (PushOutline) and its content lands in it on the way.
  const ready = useDeferredValue(true, false);
  const painted = usePaintedAfter(ready);
  const late = usePushDue();
  const go = painted || late;
  usePhonePushed(present && go);
  useOverlayScrollLock();
  const reduced = useChReducedMotion();
  // Under Reduce Motion the screen fades in and out over the quick beat instead of sliding (owner decision 2, OQ-15);
  // Animations off swaps it at once.
  const mode = useChMotionMode();
  const ref = useRef<HTMLElement>(null);
  // Once covered, a return to the top comes back with the screen above's exit (the base ease-out), not on the spring
  // this screen arrived on.
  const [wasCovered, setWasCovered] = useState(false);
  if (covered && !wasCovered) setWasCovered(true);
  const drawnBack = covered && !reduced;
  useSafariKeyboardFit(ref, keyboardAware);
  // A swipe back that lets go past the mark leaves on its own spring from where the finger left it: the exit waits for
  // it (`holding`) instead of playing the pop again, and React is told when the screen has gone.
  const exit = useRef<EdgeExitHold>({ holding: false, done: () => {}, present: true });
  exit.current.present = present;
  exit.current.done = () => safeToRemove?.();
  useEffect(() => {
    if (!present && !exit.current.holding) safeToRemove?.();
  }, [present, safeToRemove]);
  // POP-02: the screen's first commit is its frame alone, so the push starts on the tap's next frames; the content renders
  // in a deferred render straight after that commit, while the slide runs on the compositor, and lands under it. What
  // is deferred is a constant (true), not the children: a parent render cannot restart it, so the content cannot be
  // starved by a busy parent, and once in, it renders with every update as usual.
  const body = ready ? children : late ? <PushOutline /> : null;
  useEdgeSwipeBack(ref, { enabled: !covered, reduced, exit, ready });
  useKeepDockClear(ref, !immersive);
  // Read while rendering: a field with autoFocus takes focus at commit, before any effect here runs.
  const openedFrom = useRef(typeof document === 'undefined' ? null : document.activeElement);
  useEffect(() => {
    // Focus waits for the content: the title it lands on is part of it.
    if (!ready) return;
    const opener = openedFrom.current;
    const title = document.getElementById(labelledBy);
    const inside = title && ref.current?.contains(title) ? title : null;
    const target = inside?.matches('h1, [tabindex]') ? inside : inside?.querySelector<HTMLElement>('[tabindex], h1, button');
    // A screen whose own field took focus keeps it (New message's To, MOB-MSG-17).
    if (!ref.current?.contains(document.activeElement)) (target ?? ref.current)?.focus({ preventScroll: true });
    return () => {
      if (!(opener instanceof HTMLElement) || !opener.isConnected) return;
      if (!opener.closest('[inert]')) {
        opener.focus({ preventScroll: true });
        return;
      }
      // An opener in the shell's top bar (Messages' New message) is still inert here: this screen's immersive hold is
      // released in the same commit, after this runs. Focus it a frame later if nothing else took focus (audit A-28).
      requestAnimationFrame(() => {
        const lost = !document.activeElement || document.activeElement === document.body;
        if (lost && opener.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true });
      });
    };
  }, [labelledBy, ready]);
  useShareFlight(ref, share, mode === 'full' && !reduced, ready && painted, present);
  return (
    <m.section
      ref={ref}
      // The iOS shell's keyboard contract attribute (not a class): see keyboardAware.
      data-fw-keyboard-aware={keyboardAware ? '' : undefined}
      // Dims it while another screen covers it (shell.css, CH-1618).
      data-ch-covered={drawnBack ? '' : undefined}
      // The dock's Resume round accessory stays over this screen, which stops above it (shell.css, L10 phone shell).
      data-ch-keeps-dock={immersive ? undefined : ''}
      className={'ch-pscreen' + (className ? ` ${className}` : '')}
      aria-labelledby={labelledBy}
      data-ch-code={code}
      inert={covered || undefined}
      tabIndex={-1}
      initial={reduced ? { opacity: 0 } : { transform: 'translateX(100%)' }}
      // Slides in once its first frame is on screen (lib/use-painted.ts): a heavy screen (a thread, a player) spent the
      // first half of the push on its own render, so it appeared halfway in (WebKit, 2026-10-15).
      animate={
        !go
          ? undefined
          : drawnBack
            ? { transform: `translateX(${-CH_UNDERLAY_SHIFT * 100}%)`, opacity: 1, transition: CH_PUSH_TWEEN }
            : { transform: 'translateX(0%)', opacity: 1, transition: wasCovered ? (reduced || poppedByUA() ? { duration: 0 } : CH_POP_TWEEN) : reduced ? chFade(mode) : CH_PUSH_TWEEN }
      }
      // Read as the pop begins, so a Back that iOS already animated doesn't play again.
      exit="pop"
      // The pop rides the push's curve over 0.6 of its length, 312 ms (S4.1; decision 7 of the motion audit 2026-12-03, an
      // exit shorter than its entrance; P1-2: the base ease-out at 183ms read as a jump).
      // A swipe back that is carrying the screen out itself (`holding`) leaves the exit to it: nothing here moves.
      variants={{
        pop: () =>
          exit.current.holding
            ? { transition: { duration: 0 } }
            : poppedByUA()
              ? { opacity: 0, transition: { duration: 0 } }
              : reduced
              ? { opacity: 0, transition: chFade(mode) }
              : { transform: 'translateX(100%)', transition: CH_POP_TWEEN },
      }}
    >
      {body}
    </m.section>
  );
}

/** The longest a push waits for its screen's content before it sets off without it. */
const PUSH_WAIT_MS = 80;

/** False until PUSH_WAIT_MS after the screen mounted, then true. */
function usePushDue(): boolean {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDue(true), PUSH_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return due;
}

/** The outline's gray lines, a title and three rows of text. The bare class, not ui/States' Skeleton: that brings the buttons' and spinner's code to every pushed screen. */
const OUTLINE_LINES = [
  ['56%', 20],
  ['100%', 16],
  ['100%', 16],
  ['72%', 16],
] as const;

/** What a pushed screen shows while its content is still being drawn: its bar, empty, and a few gray lines beneath. */
function PushOutline() {
  return (
    <div aria-hidden="true" data-ch-push-outline="">
      <div className="ch-pbar" />
      <div className="ch-boot-page">
        {OUTLINE_LINES.map(([width, height], i) => (
          <span key={i} className="ch-skel" style={{ width, height }} />
        ))}
      </div>
    </div>
  );
}

/**
 * MO-11 (owner pick, 2026-12-03): the shared figure of a pushed screen (E-6 on a PhoneScreen). Once the screen's content
 * is in and its slide starts (`go`), the figure the row captured flies from the row into the same figure here, over the
 * push's own 520 ms on the iOS curve (chTapTiming), transform and opacity only, standing over the screen. The page
 * beneath is the live page, so its row figure is the one hidden until the ghost lands. Measured where the screen stands
 * this frame (its slide may have started a frame before its content came in). With motion reduced or off there is no
 * push, so the capture goes; the screen leaving (Back, a swipe) ends its flight at once and shows the figure.
 */
function useShareFlight(ref: RefObject<HTMLElement | null>, share: boolean, moving: boolean, go: boolean, present: boolean): void {
  const flown = useRef(false);
  // The screen the flight lands on, kept: by the time an unmount's cleanup runs, the ref is already empty.
  const onto = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!share || flown.current) return;
    if (!moving) {
      flown.current = true;
      forgetShare();
      return;
    }
    const el = ref.current;
    if (!go || !el) return;
    flown.current = true;
    onto.current = el;
    const z = parseInt(getComputedStyle(el).zIndex, 10);
    // The push's own timing, as the route push hands it to its flight (nav-motion chTapTiming).
    flyShare(el, document.getElementById('ch-content'), { duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS }, el.getBoundingClientRect().left, { z: Number.isFinite(z) ? z + 1 : undefined });
  }, [ref, share, moving, go]);
  // A finger on the screen (an edge swipe taking it) ends the flight where it is, as it does on a route push.
  useEffect(() => {
    if (!share) return;
    const end = () => {
      if (shareFlying(onto.current)) endShare();
    };
    document.addEventListener('pointerdown', end, true);
    return () => {
      document.removeEventListener('pointerdown', end, true);
      end();
    };
  }, [share]);
  useEffect(() => {
    if (!present && shareFlying(onto.current)) endShare();
  }, [present]);
}

/**
 * A screen that is not immersive leaves the dock's Resume round accessory up (shell.css, L10 phone shell). The accessory
 * floats over the page, so the screen stops short of it by however much of the screen's foot it covers
 * (`--ch-pscreen-dock`, which the screen pads its foot by); nothing when no round is in progress. It is read again when
 * the dock changes size (it appears as this screen's cover lands) and with the window.
 */
function useKeepDockClear(ref: RefObject<HTMLElement | null>, on: boolean): void {
  useEffect(() => {
    const el = ref.current;
    const root = el?.closest('.ch-root');
    if (!on || !el || !root) return;
    const measure = () => {
      const resume = root.querySelector<HTMLElement>('.ch-dock:not([hidden]) .ch-resume');
      const box = resume?.getBoundingClientRect();
      const room = box && box.height > 0 ? Math.max(0, Math.ceil(el.getBoundingClientRect().bottom - box.top + 8)) : 0;
      el.style.setProperty('--ch-pscreen-dock', `${room}px`);
    };
    measure();
    const dock = root.querySelector('.ch-dock');
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (dock) ro?.observe(dock);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      el.style.removeProperty('--ch-pscreen-dock');
    };
  }, [ref, on]);
}

/**
 * Mobile Safari (not the app): the keyboard neither resizes the page nor reports its height, and iOS scrolls the
 * visible area down to the focused composer, which took the screen's own bar off the top. While the keyboard is up,
 * the screen fits the visible area instead (`data-ch-vv`, shell.css), so its bar stays and the composer sits on the
 * keys. The app's WebView takes the other path: CapacitorProvider publishes `--keyboard-height` (body.capacitor).
 *
 * `scope: 'shell'` is for a page that sits in the canvas under the shell's own top bar (Ask): the attribute and the
 * two lengths go on `.ch-root`, so the bar and the page are pinned to the visible area together (ASK-P-01).
 */
export function useSafariKeyboardFit(ref: RefObject<HTMLElement | null>, on: boolean, scope: 'screen' | 'shell' = 'screen'): void {
  useEffect(() => {
    const own = ref.current;
    const vv = window.visualViewport;
    if (!on || !own || !vv || isNativeApp() || !window.matchMedia?.('(pointer: coarse)').matches) return;
    const el = scope === 'shell' ? (own.closest<HTMLElement>('.ch-root') ?? own) : own;
    const fit = () => {
      // The layout viewport's height (clientHeight) is what the keyboard covers: Safari 26 shrinks innerHeight with the
      // visible area, so innerHeight minus it reads 0 with the keyboard up. A pinch-zoom shrinks the visible area too;
      // it is not a keyboard.
      const up = vv.scale <= 1.01 && document.documentElement.clientHeight - vv.height > 120;
      if (!up) {
        delete el.dataset.chVv;
        return;
      }
      el.style.setProperty('--ch-vv-top', `${Math.round(vv.offsetTop)}px`);
      el.style.setProperty('--ch-vv-h', `${Math.round(vv.height)}px`);
      el.dataset.chVv = '';
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      delete el.dataset.chVv;
      el.style.removeProperty('--ch-vv-top');
      el.style.removeProperty('--ch-vv-h');
    };
  }, [ref, on, scope]);
}
