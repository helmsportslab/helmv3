'use client';

import { AnimatePresence, m, useIsPresent } from 'motion/react';
import { CircleAlert, CircleCheck, Clock, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { Tooltip } from './Tooltip';
import { CH_DUR, CH_MS, chSpringCurve, chTween } from '../lib/motion';
import { onShotEntryPage } from '../lib/shot-entry-page';
import { useChReducedMotion } from '../lib/reduced-motion';
import { chSupportsLinear, chThrownExit } from '../lib/sheet-drag';
import { chSignal } from '../lib/signal';
import { CH_TOAST_MIN_MS, toastSwipeDismisses } from '../lib/gesture-rules';

interface ToastItem {
  id: number;
  title: string;
  /** Error toasts say what failed and what to do next; they stay until closed (NP-06). */
  tone: 'done' | 'error';
  body?: string;
  action?: { label: string; run: () => void };
  /** Catalog number (docs/clubhouse/catalog), rendered as data-ch-code. */
  code?: string;
  /** What it tells of is still out: a clock, not the tick of something finished. */
  waiting?: boolean;
  /** CB-1: it holds a real Undo window (an action and a clock), so its key shows the time left (ToastRing). */
  ring?: boolean;
}

export interface ToastInput {
  /** How long it stays before it leaves, when an Undo window needs a set length (the 10 second publish hold). A toast with
   * an action never stays less than `CH_TOAST_ACTION_MS`. */
  holdMs?: number;
  title: string;
  tone?: ToastItem['tone'];
  /** The work it tells of hasn't answered yet, so it takes a clock, not the finished tick. */
  waiting?: boolean;
  body?: string;
  action?: ToastItem['action'];
  code?: string;
  /**
   * The failure this error toast tells of is already recorded (useAction's own signal, and chReport where it reports),
   * so the toast is counted but not written as a second incident. An error toast with a code and without this is the
   * incident's only record.
   */
  reported?: boolean;
  /** Ends only this notice's lifetime; aborting never cancels the work it describes. */
  signal?: AbortSignal;
  /** A live notice with the same key leaves as this one arrives, so "Muted" and "Notifications back on" never stack. */
  replace?: string;
  /**
   * Runs once when the notice leaves without its action taken: its clock ran out (it waits while held, hovered or
   * focused), or it was swiped, closed, replaced or pushed out of the stack. Not when its action runs, and not when a
   * team switch or unmount clears the stack (the caller's own cleanup owns that). An Undo's held work commits here.
   */
  onExpire?: () => void;
}

export type ShowToast = (toast: ToastInput) => void;

const ToastContext = createContext<ShowToast>(() => {});

export function useToast(): ShowToast {
  return useContext(ToastContext);
}

/** A request's delayed feedback ends on settlement, replacement or unmount, independently of its write. */
export function useDelayedToast() {
  const toast = useToast();
  const currentToast = useRef(toast);
  currentToast.current = toast;
  // Separate collections let new-scope layout effects schedule before the old passive cleanup runs.
  const lifetime = useMemo(() => ({ toast, live: true, cancellations: new Set<() => void>() }), [toast]);
  useEffect(() => {
    lifetime.live = true;
    return () => {
      lifetime.live = false;
      for (const cancel of lifetime.cancellations) cancel();
      lifetime.cancellations.clear();
    };
  }, [lifetime]);
  return useCallback((input: Omit<ToastInput, 'signal'>, delay: number): (() => void) => {
    // A queued save may still finish after its screen leaves; it must not raise old progress over the next screen.
    if (!lifetime.live || lifetime.toast !== currentToast.current) return () => {};
    const controller = new AbortController();
    const timer = window.setTimeout(() => lifetime.toast({ ...input, signal: controller.signal }), delay);
    const cancel = () => {
      window.clearTimeout(timer);
      lifetime.cancellations.delete(cancel);
      controller.abort();
    };
    lifetime.cancellations.add(cancel);
    return cancel;
  }, [lifetime]);
}

/**
 * How long a notice stays: a confirmation at least 5 seconds, `CH_TOAST_MIN_MS` (TEST-METHOD 2026-12-03, read-time floor,
 * after React Aria and Sonner; it replaces the 15 Nov motion spec's 2.4 s, the motion audit's 3.5 s of 3 Dec and the
 * Messages pill's 1.7 s and 3 s); an error until it is closed (its X, a swipe, Esc), since a phone has no hover or focus to
 * hold a Retry on screen and WCAG 2.2.1 asks for no time limit on what needs an answer (NP-06). Anything with an action
 * (Undo, Retry) stays at least `CH_TOAST_ACTION_MS`, so an Undo window is the same length on every screen (NP-06). A press,
 * a pointer resting on it, focus inside it or the page being hidden pauses the clock.
 */
const DISMISS_MS = { done: CH_TOAST_MIN_MS, error: null } as const;
/** A plain confirmation's time on screen, for tests and for callers that time a follow-up to it. */
export const CH_TOAST_DONE_MS = DISMISS_MS.done;
/** The shortest life of a toast with an action: Undo and Retry mean the same ten seconds everywhere (NP-06). */
export const CH_TOAST_ACTION_MS = 10_000;

/**
 * Messages redesign: the one toast, restyled as the page's glass pill at the top (MSG-TOAST-01, 02), while that page is up. It is the
 * same component and stack; the page says it is showing, and the flag decides whether the page does.
 */
let pillOn = false;
const pillSubs = new Set<() => void>();
function setToastPill(on: boolean) {
  pillOn = on;
  for (const f of pillSubs) f();
}
const subscribePill = (f: () => void) => {
  pillSubs.add(f);
  return () => pillSubs.delete(f);
};
export function useToastPill(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    setToastPill(true);
    return () => setToastPill(false);
  }, [on]);
}
/**
 * A done toast shown as the Messages pill: long enough to read the line and reach for it (motion audit 2026-12-03, lane 4:
 * 1.7 s was gone before the eye arrived). The read-time floor holds for the pill too (TEST-METHOD 2026-12-03: at least 5 s).
 */
export const PILL_DONE_MS = CH_TOAST_MIN_MS;
/** Let go after holding one, a toast stays at least this long, so it never vanishes the moment the finger lifts. */
const HELD_RESUME_MS = 1500;

/** A toast's own clock: it runs out after its time on screen, and stops while a finger holds the toast. `left` is null for a
 * notice that stays until it is closed (an error). */
interface ToastClock {
  left: number | null;
  /** Its whole life, for the countdown's share of it (CB-1). */
  total: number | null;
  since: number;
  timer: number | undefined;
  /**
   * What is holding it: the card in use (a finger, a pointer, focus, or the page hidden, an app switch or a lock: ToastCard
   * keeps those reasons, and the Undo ring stops and starts with them).
   */
  holds: Set<'card'>;
  /** Told each time the clock stops or starts again, so the countdown drawn from it stops and starts with it (CB-1). */
  onChange?: () => void;
}

type HoldReason = 'press' | 'hover' | 'focus' | 'hidden';

/** How long a notice with this tone and action stays, null for until it is closed (NP-06). */
function lifeOf(tone: ToastItem['tone'], action: boolean, holdMs: number | undefined): number | null {
  if (tone === 'error') return null;
  const ms = Math.max(holdMs ?? (pillOn && !action ? PILL_DONE_MS : DISMISS_MS.done), CH_TOAST_MIN_MS);
  return action ? Math.max(ms, CH_TOAST_ACTION_MS) : ms;
}

/** The open dialog on top, if any (the last one opened is last in the top layer). Clubhouse opens every dialog with showModal (ui/Modal). */
function topModal(): HTMLDialogElement | null {
  const open = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  return open[open.length - 1] ?? null;
}

/**
 * CH-1812: a modal dialog makes everything outside it inert, and the top layer
 * paints over it, so a toast raised while one is open was unseen, unannounced
 * and its Retry unreachable (seen in Chromium and WebKit). While toasts are up,
 * this follows the open dialog; they render inside it.
 */
function useToastHost(active: boolean): HTMLDialogElement | null {
  const [host, setHost] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    if (!active) {
      setHost(null);
      return;
    }
    const sync = () => setHost(topModal());
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => watch.disconnect();
  }, [active]);
  return host;
}

/**
 * The bottom of the sheet's head where the stack, in its usual place, would lie over it; null when it is clear of it. Read
 * from layout, not from where a rising sheet is drawn at this moment.
 */
function headUnder(stack: HTMLElement, host: HTMLElement): number | null {
  const head = host.querySelector<HTMLElement>('.ch-modal__head, .ch-fsheet-bar, .ch-fsheet-lbar');
  if (!head) return null;
  let top = host.getBoundingClientRect().top;
  for (let n: HTMLElement | null = head; n && n !== host; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
  const bottom = top + head.offsetHeight;
  const at = stack.getBoundingClientRect();
  const across = head.getBoundingClientRect();
  const apart = at.right <= across.left || at.left >= across.right;
  return !apart && at.top < bottom && at.top + stack.offsetHeight > top ? bottom : null;
}

/**
 * Ink toasts bottom-right (above the tab bar on phones): confirmations at least 5 s, errors until they are closed.
 *
 * `scope` is whose work the toasts are about (the shell passes the team). When it changes, the stack clears: an old
 * team's confirmation, Undo or Retry never sits over, or acts from, the new team's page (PAGE_PERFORMANCE.md rule 8).
 */
export function ToastProvider({ children, scope = '' }: { children: ReactNode; scope?: string }) {
  const pill = useSyncExternalStore(subscribePill, () => pillOn, () => false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [shownScope, setShownScope] = useState(scope);
  if (scope !== shownScope) {
    // Cleared in the same render that draws the new scope, so not one frame shows the old stack.
    setShownScope(scope);
    setToasts([]);
  }
  const nextId = useRef(1);
  const scoped = useMemo(
    () => ({ scope, lifetimes: new Map<number, () => void>(), clocks: new Map<number, ToastClock>(), expiries: new Map<number, () => void>(), keys: new Map<string, number>() }),
    [scope],
  );
  const currentScope = useRef(scoped);
  currentScope.current = scoped;
  const { lifetimes, clocks, expiries, keys } = scoped;
  const reduced = useChReducedMotion();
  // Release timers and abort listeners on team changes as well as provider unmount.
  useEffect(() => {
    return () => {
      for (const release of lifetimes.values()) release();
      lifetimes.clear();
    };
  }, [lifetimes]);

  const release = useCallback((id: number) => {
    const cleanup = lifetimes.get(id);
    lifetimes.delete(id);
    clocks.delete(id);
    expiries.delete(id);
    for (const [key, owner] of keys) if (owner === id) keys.delete(key);
    cleanup?.();
  }, [lifetimes, clocks, expiries, keys]);
  /** The notice leaves without its action taken: its onExpire runs, once. */
  const expire = useCallback((id: number) => {
    const onExpire = expiries.get(id);
    release(id);
    onExpire?.();
  }, [expiries, release]);
  const dismiss = useCallback((id: number) => {
    expire(id);
    setToasts((t) => t.filter((x) => x.id !== id));
  }, [expire]);
  /** Its action ran: whatever onExpire would have committed is the action's to decide. */
  const acted = useCallback((id: number) => {
    expiries.delete(id);
    dismiss(id);
  }, [expiries, dismiss]);
  const show = useCallback<ShowToast>(
    ({ title, tone = 'done', body, action, code, reported, signal, replace, onExpire, holdMs, waiting }) => {
      // Async feedback from a prior team never repopulates the new team's stack.
      if (scoped !== currentScope.current || signal?.aborted) return;
      // E1 (Bridge plan §4.2): every numbered toast is counted where it showed.
      if (code) {
        const failure = tone === 'error' && !reported;
        // No toast text travels: titles and bodies can name players, teams and files (D7). The code says which toast.
        chSignal({ kind: 'toast', code, outcome: failure ? 'failure' : undefined });
      }
      const replaced = replace == null ? undefined : keys.get(replace);
      if (replaced != null) dismiss(replaced);
      // The stack holds at most three notices; an evicted notice owns no future timer/listener.
      // The pill is one notice at a time: the live ones leave the stack (dismiss), not only their clocks (expire), or they hang on.
      if (pillOn) for (const old of [...lifetimes.keys()]) dismiss(old);
      if (lifetimes.size >= 3) expire(lifetimes.keys().next().value!);
      const id = nextId.current++;
      if (onExpire) expiries.set(id, onExpire);
      if (replace != null) keys.set(replace, id);
      const abort = () => dismiss(id);
      const life = lifeOf(tone, !!action, holdMs);
      const clock: ToastClock = { left: life, total: life, since: Date.now(), timer: undefined, holds: new Set() };
      // Raised while the page is hidden (a save that lands as the app goes to the background), its card holds it as it
      // mounts, so it waits to be seen.
      if (life != null) clock.timer = window.setTimeout(() => dismiss(id), life);
      clocks.set(id, clock);
      signal?.addEventListener('abort', abort, { once: true });
      lifetimes.set(id, () => {
        window.clearTimeout(clock.timer);
        signal?.removeEventListener('abort', abort);
      });
      setToasts((t) => [...t.slice(-2), { id, title, tone, body, action, code, waiting, ring: !!action && life != null }]);
    },
    [dismiss, expire, scoped, lifetimes, clocks, expiries, keys],
  );
  const value = useMemo(() => show, [show]);
  // CH-1614: a finger on a toast stops its clock, as do a pointer over it, focus inside it and the page being hidden;
  // when the last of them lets go it starts again with what was left, and never less than HELD_RESUME_MS, so it can be
  // read to the end.
  const pause = useCallback((id: number, why: 'card') => {
    const clock = clocks.get(id);
    if (!clock || clock.left == null || clock.holds.has(why)) return;
    if (clock.holds.size === 0) {
      window.clearTimeout(clock.timer);
      clock.left = Math.max(0, clock.left - (Date.now() - clock.since));
    }
    clock.holds.add(why);
    clock.onChange?.();
  }, [clocks]);
  const resume = useCallback((id: number, why: 'card') => {
    const clock = clocks.get(id);
    if (!clock || clock.left == null || !clock.holds.delete(why) || clock.holds.size > 0) return;
    clock.left = Math.max(clock.left, HELD_RESUME_MS);
    clock.since = Date.now();
    clock.timer = window.setTimeout(() => dismiss(id), clock.left);
    clock.onChange?.();
  }, [clocks, dismiss]);
  const hold = useCallback((id: number) => pause(id, 'card'), [pause]);
  const letGo = useCallback((id: number) => resume(id, 'card'), [resume]);
  const clockOf = useCallback((id: number) => clocks.get(id), [clocks]);
  const host = useToastHost(toasts.length > 0);

  // React Aria Toast and Sonner: the stack is a landmark the keyboard can reach. Alt+T (Option+T on a Mac, read by its
  // physical key, as Sonner does) takes focus to the newest toast; Escape or its X hands it on (ToastCard).
  const stackRef = useRef<HTMLDivElement>(null);
  /** Where focus was before it came into the stack, for the last toast closed from the keyboard to hand it back to. */
  const returnTo = useRef<HTMLElement | null>(null);
  const live = toasts.length > 0;
  // Room to scroll the page's last buttons clear of the notice (31 Dec 2026): it stood over them at the end of a page, with
  // nothing left to scroll. Only a page that already scrolls gets it, and only while a notice is up over the page itself. A
  // real element, last in the page, so the smooth scroller (lib/smooth-scroll.ts) reads the new end.
  const room = useRef<HTMLElement | null>(null);
  const over = live && !host && !pill;
  useEffect(() => {
    const page = over ? stackRef.current?.closest('.ch-root')?.querySelector<HTMLElement>('.ch-canvas') : null;
    if (!page || onShotEntryPage()) return;
    const doc = document.documentElement;
    if (page.scrollHeight <= page.clientHeight + 1 && doc.scrollHeight <= doc.clientHeight + 1) return;
    const spacer = document.createElement('div');
    spacer.className = 'ch-toast-room';
    spacer.setAttribute('aria-hidden', 'true');
    page.append(spacer);
    room.current = spacer;
    return () => {
      room.current = null;
      spacer.remove();
    };
  }, [over]);
  useEffect(() => {
    // It only grows while notices are up, so a page scrolled into it doesn't move as one of them leaves.
    const spacer = room.current;
    const wants = (stackRef.current?.offsetHeight ?? 0) + 24;
    if (spacer && wants > (parseFloat(spacer.style.getPropertyValue('--ch-toast-room')) || 0)) spacer.style.setProperty('--ch-toast-room', `${wants}px`);
  }, [over, toasts]);
  // In a sheet whose head reaches the top of the screen, the notices stand under that head, never over its title and close
  // (31 Dec 2026). Shot entry's own sheets keep today's place.
  useLayoutEffect(() => {
    const el = stackRef.current;
    if (!el || !host) return;
    el.style.removeProperty('--ch-toast-top');
    const clear = onShotEntryPage() ? null : headUnder(el, host);
    if (clear != null) el.style.setProperty('--ch-toast-top', `${clear + 8}px`);
  }, [host, toasts]);
  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyT') return;
      const cards = stackRef.current?.querySelectorAll<HTMLElement>(':scope > .ch-toast:not([inert])');
      const newest = cards?.[cards.length - 1];
      if (!newest) return;
      e.preventDefault();
      (newest.querySelector<HTMLElement>('button') ?? newest).focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [live]);
  const handBack = useCallback(() => {
    const back = returnTo.current;
    returnTo.current = null;
    if (back?.isConnected) back.focus();
  }, []);

  const stack = (
    // CH-1804: each toast speaks for itself, a confirmation as a polite status and an error as an alert, so the stack is not
    // a live region as well: a region inside another was read twice (audit 2026-12-03, T5). It is a labelled region while it
    // holds anything, which VoiceOver's rotor and Alt+T reach. Its onFocus only notes where focus came from; nothing is pressed.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={stackRef}
      className={'ch-toasts' + (host ? ' ch-toasts--in-dialog' : '') + (pill ? ' is-pill' : '')}
      data-ui="clubhouse"
      role={live ? 'region' : undefined}
      aria-label={live ? 'Notifications' : undefined}
      aria-keyshortcuts={live ? 'Alt+T' : undefined}
      onFocus={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) returnTo.current = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null;
      }}
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} reduced={reduced} onHold={hold} onLetGo={letGo} onDismiss={dismiss} onAct={acted} onHandBack={handBack} clockOf={clockOf} />
        ))}
      </AnimatePresence>
    </div>
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {host ? createPortal(stack, host) : stack}
    </ToastContext.Provider>
  );
}

/**
 * One toast. CH-1604: it slides up 10px and fades in; the stack reflows (layout). CH-1614: a finger holds it (its
 * clock stops) and can throw it toward the edge the stack sits on; past 40px or on a flick it goes on at the speed
 * it was thrown and fades, otherwise it springs back. The other way it barely gives. Its action stays a button. With
 * reduced motion it doesn't follow the finger, but holding still stops its clock. With a mouse it has a Dismiss X
 * (shown on hover-capable devices, ui.css), and Esc closes it while focus is inside; focus goes back where it came from.
 */
function ToastCard({
  toast: t,
  reduced,
  onHold,
  onLetGo,
  onDismiss,
  onAct,
  onHandBack,
  clockOf,
}: {
  toast: ToastItem;
  reduced: boolean;
  onHold: (id: number) => void;
  onLetGo: (id: number) => void;
  onDismiss: (id: number) => void;
  onAct: (id: number) => void;
  /** The last toast closed from inside: focus goes back to where it was before it came into the stack. */
  onHandBack: () => void;
  clockOf: (id: number) => ToastClock | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // On its way out it takes no input: an Undo or Retry pressed twice never acts on a notice that has already gone.
  const present = useIsPresent();
  /**
   * Closed with focus inside it (Escape, its X from the keyboard), focus moves on to the next toast, as React Aria's does,
   * and from the last one back to where it was before it came into the stack, never to the page's body.
   */
  const close = (leave: (id: number) => void = onDismiss) => {
    const el = ref.current;
    const inside = !!el?.contains(document.activeElement);
    const cards = el?.parentElement ? Array.from(el.parentElement.querySelectorAll<HTMLElement>(':scope > .ch-toast:not([inert])')) : [];
    const at = el ? cards.indexOf(el) : -1;
    const next = at >= 0 ? (cards[at + 1] ?? cards[at - 1]) : undefined;
    leave(t.id);
    if (!inside) return;
    if (next) (next.querySelector<HTMLElement>('button') ?? next).focus();
    else onHandBack();
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    // Inside an open dialog (CH-1812) Esc closes only the toast, not the dialog under it.
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  // A toast holds its clock while anything keeps it in use: a finger on it, a pointer over it, or keyboard focus inside
  // it (audit A-17: an error toast's Retry expired after 8 s for keyboard and VoiceOver users, WCAG 2.2.1).
  // A hidden tab holds it too (motion audit 2026-12-03): an Undo never runs out while nobody can see it.
  const holding = useRef(new Set<HoldReason>());
  const holdFor = (why: HoldReason) => {
    if (holding.current.size === 0) onHold(t.id);
    holding.current.add(why);
  };
  const releaseFor = (why: HoldReason) => {
    if (!holding.current.delete(why)) return;
    if (holding.current.size === 0) onLetGo(t.id);
  };
  useEffect(() => {
    const seen = () => (document.visibilityState === 'hidden' ? holdFor('hidden') : releaseFor('hidden'));
    if (document.visibilityState === 'hidden') holdFor('hidden');
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
    // The handlers read refs only; one listener for the card's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Set as a swipe dismisses it: which way it was thrown and how fast (px per ms), read once its exit begins. */
  const thrown = useRef<{ edge: 1 | -1; speed: number; at: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.button !== 0 || e.isPrimary === false) return;
    // Paused while pressed (motion spec 15 Nov 3.4), its keys too: a finger resting on Undo keeps the window open. A key
    // press doesn't start a swipe.
    if ((e.target as Element).closest('button')) {
      holdFor('press');
      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        releaseFor('press');
      };
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      return;
    }
    holdFor('press');
    const pointerId = e.pointerId;
    const start = e.clientY;
    const rect = el.getBoundingClientRect();
    // Toward the screen edge the stack sits on: down at the foot of the screen, up when it drops from the top (CH-1812).
    const edge: 1 | -1 = rect.top + rect.height / 2 < window.innerHeight / 2 ? -1 : 1;
    if (typeof pointerId === 'number') el.setPointerCapture?.(pointerId);
    el.style.transition = 'none';
    let d = 0;
    let last: [number, number] = [e.timeStamp, 0];
    let speed = 0;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || reduced) return;
      const raw = (ev.clientY - start) * edge;
      // Away from its edge it barely gives (a quarter of the finger, never past 12px).
      d = raw >= 0 ? raw : -Math.min(12, -raw / 4);
      const dt = ev.timeStamp - last[0];
      if (dt > 0) speed = (d - last[1]) / dt;
      last = [ev.timeStamp, d];
      el.style.translate = `0 ${d * edge}px`;
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
      // As for a sheet: the speed fades with the time since the finger last moved.
      const age = Math.max(0, ev.timeStamp - last[0]);
      const fresh = age < 80 ? speed * (1 - age / 80) : 0;
      if (ev.type === 'pointerup' && toastSwipeDismisses(d, fresh)) {
        thrown.current = { edge, speed: Math.max(0, fresh), at: d };
        onDismiss(t.id);
        return;
      }
      if (d !== 0) {
        const curve = chSupportsLinear() ? chSpringCurve('smooth', { velocity: (-fresh * 1000) / d, rest: 0.5 / Math.abs(d) }) : null;
        el.style.transition = curve ? `translate ${curve.ms}ms ${curve.linear}` : 'translate var(--ch-dur-release) var(--ch-ease-out)';
      }
      el.style.translate = '';
      releaseFor('press');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const leave = {
    gone: () => {
      const throw_ = thrown.current;
      // Reduce Motion: it fades where it stands over the quick beat, not gone in a frame (OVL-08); Animations off, at once.
      if (reduced) return { opacity: 0, transition: chTween('quick', true) };
      if (!throw_ && pillOn) return { opacity: 0, transition: { duration: CH_MS.arrow / 1000 } };
      // Out over the quick beat, ease-out, 8px toward its edge as it fades (3.4, S3.7).
      if (!throw_) return { opacity: 0, transform: 'translateY(8px)', transition: chTween('quick') };
      // On from where the finger let go, at the speed it was thrown, for another 48px as it fades. The travel is the
      // compositor's (Web Animations on `translate`, where the finger left it), not a per-frame `y` on the main thread
      // (OVL-08); Motion only fades it, and the layout reflow keeps the transform.
      const out = chThrownExit(throw_.speed, 48);
      const el = ref.current;
      if (el?.animate) {
        const from = (throw_.at + out.lead) * throw_.edge;
        const to = (throw_.at + 48) * throw_.edge;
        el.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], chSupportsLinear() ? { duration: out.ms, easing: out.linear, fill: 'forwards' } : { duration: CH_DUR.release * 1000, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
      }
      return { opacity: 0, transition: { opacity: { duration: CH_DUR.quick } } };
    },
  };
  return (
    <m.div data-ctl="CTL-P000-050"
      ref={ref}
      layout={!reduced}
      className={'ch-toast' + (t.tone === 'error' ? ' ch-toast--error' : '')}
      role={t.tone === 'error' ? 'alert' : 'status'}
      data-ch-code={t.code}
      inert={!present}
      // CH-1604: it fades in here and rises 8px by CSS (`ch-toast-in`, ui.css; 260ms on the sheet curve, 3.4), on the
      // compositor; Motion keeps the stack's reflow (layout), which owns this element's transform.
      // Reduce Motion: it fades in where it stands over the quick beat (180 ms), never a cut; Animations off, at once.
      initial={reduced ? { opacity: 0 } : pillOn ? { opacity: 0, y: -8, scale: 0.96 } : { opacity: 0 }}
      animate={pillOn ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1 }}
      variants={leave}
      exit="gone"
      // CH-1604: a toast rises 8px and fades in over the base beat; the stack reflows (layout).
      // The pill arrives over the quick beat, ease-out, from 0.96: not the overshooting pop spring (OVL-08).
      transition={pillOn && !reduced ? chTween('quick') : chTween('base', reduced)}
      onPointerDown={onPointerDown}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') holdFor('hover'); }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') releaseFor('hover'); }}
      onFocus={() => holdFor('focus')}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) releaseFor('focus'); }}
      onKeyDown={onKeyDown}
    >
      <Icon icon={t.tone === 'error' ? CircleAlert : t.waiting ? Clock : CircleCheck} size={16} className={'ch-toast__icon' + (t.waiting ? ' is-waiting' : '')} />
      <span className="ch-toast__txt">
        <span>{t.title}</span>
        {t.body && <span className="ch-toast__body">{t.body}</span>}
      </span>
      {t.action && (
        <button data-ctl="CTL-P000-051"
          type="button"
          className="ch-toast__action"
          onClick={() => {
            // E1: a Try again pressed on a numbered toast is a retry of what it reported.
            if (t.code && /try again/i.test(t.action?.label ?? '')) chSignal({ kind: 'toast', code: t.code, outcome: 'retry' });
            t.action?.run();
            // Its action (Undo) goes with it too, so focus is handed on the same way. Shot entry keeps today's behavior.
            if (onShotEntryPage()) onAct(t.id);
            else close(onAct);
          }}
        >
          {t.ring && <ToastRing id={t.id} clockOf={clockOf} reduced={reduced} />}
          {t.action.label}
        </button>
      )}
      <Tooltip label="Dismiss notification">
        <button data-ctl="CTL-P000-052" type="button" className="ch-toast__close" aria-label="Dismiss notification" onClick={() => close()}>
          <Icon icon={X} size={14} />
        </button>
      </Tooltip>
    </m.div>
  );
}

/** Where a countdown stands `now`: `from` of the ring, emptied toward nothing over `ms` since `at`. */
export function chCountdownAt(seg: { from: number; at: number; ms: number }, now: number): number {
  if (seg.ms <= 0) return 0;
  return Math.max(0, Math.min(seg.from, seg.from * (1 - (now - seg.at) / seg.ms)));
}

/** The ring's arc as a dash offset on a 100-long path: 0 is full, 100 is empty. */
function ringOffset(shown: number): string {
  return String(Math.round((1 - shown) * 1e4) / 100);
}

/**
 * CB-1 (owner pick B, 3 Dec 2026): an Undo toast's countdown, a ring before the key's word that empties over the time left,
 * so the time sits on the key that stops it. It is drawn from the toast's own clock (ToastClock), never a timer of its own:
 * it stops where it stands whenever the clock stops (a finger, a pointer or focus on the toast, the page hidden), says so
 * (`data-ch-paused`, drawn brighter), and from a stop empties what is left over the time the clock now has, which a let-go
 * can lengthen (HELD_RESUME_MS), so it reaches nothing as the toast goes. The arc travels by Web Animations on
 * `stroke-dashoffset`, linear; with Reduce Motion it steps once a second instead. The key's name stays its word ("Undo")
 * and the ring is hidden from assistive tech: nothing ticks aloud.
 */
function ToastRing({ id, clockOf, reduced }: { id: number; clockOf: (id: number) => ToastClock | undefined; reduced: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const arc = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current;
    const el = arc.current;
    const clock = clockOf(id);
    if (!svg || !el || !clock || clock.left == null || !clock.total) return;
    const total = clock.total;
    let run: Animation | undefined;
    // The stretch being emptied now (null while held), and where the ring stood when it last stopped.
    let seg: { from: number; at: number; ms: number } | null = null;
    let shown = Math.min(1, clock.left / total);
    const draw = () => {
      const now = Date.now();
      // To a ten-thousandth: finer than a pixel on the ring, and a clean value to hand the animation.
      if (seg) shown = Math.round(chCountdownAt(seg, now) * 1e4) / 1e4;
      run?.cancel();
      run = undefined;
      const held = clock.holds.size > 0;
      svg.toggleAttribute('data-ch-paused', held);
      el.style.strokeDashoffset = ringOffset(shown);
      if (held || clock.left == null) {
        seg = null;
        return;
      }
      const ms = Math.max(0, clock.left - (now - clock.since));
      seg = { from: shown, at: now, ms };
      if (typeof el.animate !== 'function' || ms <= 0) return;
      run = el.animate([{ strokeDashoffset: ringOffset(shown) }, { strokeDashoffset: '100' }], {
        duration: ms,
        easing: reduced ? `steps(${Math.max(1, Math.ceil(ms / 1000))}, end)` : 'linear',
        fill: 'forwards',
      });
    };
    clock.onChange = draw;
    draw();
    return () => {
      if (clock.onChange === draw) clock.onChange = undefined;
      run?.cancel();
    };
  }, [id, clockOf, reduced]);
  return (
    <svg ref={ref} className="ch-toast__ring" viewBox="0 0 16 16" aria-hidden="true" focusable="false" data-ch-ring="">
      <circle className="ch-toast__ring-bg" cx="8" cy="8" r="6.5" />
      <circle ref={arc} className="ch-toast__ring-fg" cx="8" cy="8" r="6.5" pathLength={100} />
    </svg>
  );
}
