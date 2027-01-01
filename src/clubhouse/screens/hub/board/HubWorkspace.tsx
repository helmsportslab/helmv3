'use client';

/**
 * The workspace frame (RD-003, docs/clubhouse/team-hub/MOTION.md): what a tile opens. On the phone it is a full screen with
 * a "‹ Team Hub" bar and a large title (a pushed screen: the edge swipe takes it back); on a desk it is a right-hand panel
 * 880px wide on a native <dialog> (focus trap and Esc come with it), over a scrim.
 *
 * Open: the workspace grows from the tile's rect to its full area over 520 ms on the iOS curve (clip-path with the tile's
 * radius, so only the reveal moves); the tile's face fades out over the first 180 ms; the title, the line under it and
 * the rows rise 10px from +120 ms, 40 ms apart (at most eight steps), 260 ms each. The scrim fades over 260 ms.
 * Back: it shrinks to the tile over 312 ms (CH_POP_BACK_MS), its face fading from 156 ms. An edge swipe on the phone slides
 * it off with no shrink. A tile that has moved or changed with the breakpoint (it is not where it was) means a 180 ms fade.
 * Interruptions: a scroll or a press while it opens jumps the rest of the rise to its last frame; Back while it opens
 * reverses over the share of 312 ms that is left; leaving the page cancels all of it.
 * Reduce Motion is one 180 ms crossfade throughout; Animations off is the last frame. A deep link has no tile to grow
 * from, so the workspace is there at once with the 180 ms fade.
 * Only transform, opacity and clip-path move.
 */
import { X } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import type { ChHubTab } from '../../../lib/hub-tabs';
import { CH_DUR_MS, CH_EASE_IOS_CSS, CH_EASE_OUT_CSS, CH_FADE_MS, CH_HUB_SLIPS, CH_POP_BACK_MS } from '../../../lib/motion';
import { useOverlayScrollLock } from '../../../lib/overlay-scroll';
import { useChMotionMode } from '../../../lib/reduced-motion';
import { useEdgeSwipeBack, type EdgeExitHold } from '../../../shell/use-edge-swipe';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { PhoneBar } from '../../../ui/PhoneBar';

export type WorkspaceTab = Exclude<ChHubTab, 'home'>;

/** The workspace's title: the tile's own word. */
export function workspaceTitle(tab: WorkspaceTab, coach: boolean): string {
  switch (tab) {
    case 'rounds':
      return 'Recent rounds';
    case 'travel':
      return 'Travel';
    case 'week':
      return 'This week';
    case 'tasks':
      return coach ? 'Tasks' : 'To do';
    case 'ann':
      return 'Announcements';
    case 'docs':
      return 'Documents';
  }
}

const DESK_QUERY = '(min-width: 1024px)';
const OPEN_MS = CH_DUR_MS.reveal;

type Where = { phone: boolean; desk: boolean };

/** A workspace's own address part (`?tab=`, `?compose=`) is not a different page: closing it must return the board to where it was scrolled. */
function workspaceRoute(loc: Location): string {
  const q = new URLSearchParams(loc.search);
  q.delete('tab');
  q.delete('compose');
  const rest = q.toString();
  return loc.pathname + (rest ? `?${rest}` : '');
}

/** The rect the tile now stands in, or null when it is gone, empty or off screen. */
function liveRect(tile: HTMLElement | null): DOMRect | null {
  if (!tile || !tile.isConnected) return null;
  const r = tile.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return null;
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
  return r;
}

/** `inset()` for a tile's rect, in the panel's own box (clamped into it: a tile left of the desk panel starts at its edge). */
function insetFor(r: DOMRect, box: DOMRect, radius: number, to: number): string {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  const top = clamp(r.top - box.top, box.height - 8);
  const left = clamp(r.left - box.left, box.width - 8);
  const bottom = clamp(box.bottom - r.bottom, box.height - top - 8);
  const right = clamp(box.right - r.right, box.width - left - 8);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${radius}px ${to}px ${to}px ${radius}px)`;
}
const FULL = (to: number) => `inset(0px 0px 0px 0px round ${to}px ${to}px ${to}px ${to}px)`;

export function HubWorkspace({
  tab,
  tileRef,
  phone,
  coach,
  onClose,
  action,
  children,
}: {
  /** The workspace open, or null when closed (or closing: it stays drawn until its exit has run). */
  tab: WorkspaceTab | null;
  /** The tile that opened it (set by the board); null for a deep link. */
  tileRef: MutableRefObject<HTMLElement | null>;
  phone: boolean;
  coach: boolean;
  onClose: () => void;
  /** The coach's create action for a workspace (Plan a trip in Travel, Assign a task in Tasks), drawn at its head; none when it has no such action. */
  action?: (tab: WorkspaceTab) => { label: string; run: () => void; busy?: boolean } | null | undefined;
  children: (tab: WorkspaceTab) => ReactNode;
}) {
  const [shown, setShown] = useState<WorkspaceTab | null>(tab);
  if (tab && tab !== shown) setShown(tab);
  const closing = !tab && shown != null;
  const mode = useChMotionMode();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const section = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleEl = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const openedAt = useRef<Where | null>(null);
  const grow = useRef<Animation | null>(null);
  const extras = useRef<Animation[]>([]);
  const gen = useRef(0);
  const exit = useRef<EdgeExitHold>({ holding: false, done: () => {}, present: true });
  exit.current.present = !closing;

  const settle = useCallback(() => {
    gen.current += 1;
    grow.current = null;
    extras.current = [];
    // The dialog's modal hold ends first, or the tile it returns focus to is still inert.
    if (dialog.current?.open) dialog.current.close();
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
    openedAt.current = null;
    setShown(null);
  }, []);
  exit.current.done = settle;

  useOverlayScrollLock(shown != null, workspaceRoute);
  useEdgeSwipeBack(section, { enabled: phone && shown != null && !closing, reduced: mode !== 'full', exit, ready: true });

  /** Everything still moving jumps to its last frame (a scroll, a press, new data). */
  const jump = useCallback(() => {
    for (const a of extras.current) a.finish();
    extras.current = [];
    if (grow.current && grow.current.playbackRate > 0) grow.current.finish();
  }, []);

  // The window crossed between the phone and desk layouts with a workspace open: React drew a new, closed <dialog> (or none), and
  // the open workspace must be modal again there, or the board stays inert behind a panel that is not shown.
  useLayoutEffect(() => {
    const d = dialog.current;
    if (shown && !phone && d && !d.open) d.showModal();
  }, [shown, phone]);

  // Open: once, when a workspace appears.
  const wasShown = useRef<WorkspaceTab | null>(null);
  useLayoutEffect(() => {
    if (!shown) {
      wasShown.current = null;
      return;
    }
    if (wasShown.current) {
      const switched = wasShown.current !== shown;
      wasShown.current = shown;
      // One workspace opened another (a name in Waiting on, a trip on a day): it starts at its own top, named, and fades in.
      if (switched) {
        jump();
        opener.current = tileRef.current?.querySelector<HTMLElement>('.ch-sl-open') ?? opener.current;
        const scroll = body.current?.closest('.ch-sl-ws__scroll');
        if (scroll) scroll.scrollTop = 0;
        titleEl.current?.focus({ preventScroll: true });
        if (mode !== 'off') body.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: 'linear' });
      }
      return;
    }
    wasShown.current = shown;
    const p = panel.current;
    if (!p) return;
    const tile = tileRef.current;
    opener.current = tile?.querySelector<HTMLElement>('.ch-sl-open') ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    openedAt.current = { phone, desk: window.matchMedia(DESK_QUERY).matches };
    if (!phone && dialog.current && !dialog.current.open) dialog.current.showModal();
    titleEl.current?.focus({ preventScroll: true });
    // No Web Animations (an old engine, a test DOM): the workspace simply stands there.
    if (mode === 'off' || typeof p.animate !== 'function') return;
    const myGen = ++gen.current;
    const rect = mode === 'full' ? liveRect(tile) : null;
    if (rect) {
      const radius = parseFloat(getComputedStyle(tile!).borderTopLeftRadius) || 20;
      const to = phone ? 0 : radius;
      const box = p.getBoundingClientRect();
      grow.current = p.animate(
        [
          { clipPath: insetFor(rect, box, radius, radius), opacity: 0, offset: 0 },
          { opacity: 1, offset: CH_FADE_MS / OPEN_MS },
          { clipPath: FULL(to), opacity: 1, offset: 1 },
        ],
        { duration: OPEN_MS, easing: CH_EASE_IOS_CSS },
      );
      const a = grow.current;
      a.onfinish = () => {
        if (gen.current === myGen && grow.current === a) grow.current = null;
      };
      scrim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.base, easing: CH_EASE_OUT_CSS });
      // The title, the line under it and the rows: at most eight steps of 40 ms from +120 ms.
      const parts = rowsOf(body.current, titleEl.current);
      parts.slice(0, CH_HUB_SLIPS.stepMaxSteps).forEach((el, i) => {
        extras.current.push(
          el.animate([{ opacity: 0, transform: `translateY(${CH_HUB_SLIPS.stepRisePx}px)` }, { opacity: 1, transform: 'none' }], {
            duration: CH_DUR_MS.base,
            delay: CH_HUB_SLIPS.stepStartMs + i * CH_HUB_SLIPS.stepGapMs,
            easing: CH_EASE_IOS_CSS,
            fill: 'backwards',
          }),
        );
      });
    } else {
      // Reduce Motion, or a deep link with no tile: one 180 ms crossfade.
      p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: 'linear' });
      scrim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: 'linear' });
    }
  }, [shown, phone, mode, tileRef, jump]);

  // A scroll or a press while it opens finishes the rest at once.
  useEffect(() => {
    const el = panel.current;
    if (!shown || !el) return;
    const on = () => jump();
    el.addEventListener('wheel', on, { passive: true });
    el.addEventListener('touchmove', on, { passive: true });
    el.addEventListener('pointerdown', on, { passive: true });
    return () => {
      el.removeEventListener('wheel', on);
      el.removeEventListener('touchmove', on);
      el.removeEventListener('pointerdown', on);
    };
  }, [shown, jump]);

  // Back: the exit runs once, when `tab` goes away.
  useLayoutEffect(() => {
    if (!closing) return;
    const p = panel.current;
    if (!p) {
      settle();
      return;
    }
    // The edge swipe is already carrying the screen out: it says when it is gone (exit.done).
    if (exit.current.holding) return;
    for (const a of extras.current) a.finish();
    extras.current = [];
    const myGen = ++gen.current;
    const done = () => {
      if (gen.current === myGen) settle();
    };
    if (mode === 'off' || typeof p.animate !== 'function') {
      done();
      return;
    }
    const tile = tileRef.current;
    const rect = mode === 'full' ? liveRect(tile) : null;
    const was = openedAt.current;
    const same = !!was && was.desk === window.matchMedia(DESK_QUERY).matches && was.phone === phone;
    const live = grow.current;
    const fade = (ms: number) => {
      const a = p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'linear', fill: 'forwards' });
      scrim.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'linear', fill: 'forwards' });
      a.onfinish = done;
    };
    if (!rect || !same) {
      live?.cancel();
      grow.current = null;
      fade(CH_FADE_MS);
      return;
    }
    if (live && live.playbackRate > 0 && live.playState === 'running') {
      // Back while it opens: reverse over the share of the way back that is left.
      live.playbackRate = -(OPEN_MS / CH_POP_BACK_MS);
      live.onfinish = null;
      live.oncancel = null;
      live.finished.then(done, () => {});
      scrim.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CH_POP_BACK_MS, easing: 'linear', fill: 'forwards' });
      return;
    }
    const radius = parseFloat(getComputedStyle(tile!).borderTopLeftRadius) || 20;
    const to = phone ? 0 : radius;
    const box = p.getBoundingClientRect();
    const a = p.animate(
      [
        { clipPath: FULL(to), opacity: 1, offset: 0 },
        { opacity: 1, offset: 0.5 },
        { clipPath: insetFor(rect, box, radius, radius), opacity: 0, offset: 1 },
      ],
      { duration: CH_POP_BACK_MS, easing: CH_EASE_IOS_CSS, fill: 'forwards' },
    );
    scrim.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CH_POP_BACK_MS, easing: 'linear', fill: 'forwards' });
    a.onfinish = done;
  }, [closing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Gone: the dialog closes with it, and leaving the page cancels what runs.
  useEffect(() => {
    if (shown == null && dialog.current?.open) dialog.current.close();
  }, [shown]);
  useEffect(
    () => () => {
      gen.current += 1;
      for (const a of extras.current) a.cancel();
      grow.current?.cancel();
    },
    [],
  );

  // The phone's workspace is a section, not a dialog: Esc (a hardware keyboard) closes it as the desk panel's dialog does.
  useEffect(() => {
    if (!phone || !shown || closing) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) onClose();
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [phone, shown, closing, onClose]);

  if (!shown) return null;
  const title = workspaceTitle(shown, coach);
  const requestClose = () => {
    if (!closing) onClose();
  };
  const content = children(shown);
  const act = action?.(shown) ?? null;
  const actButton = act ? (
    <Button data-ctl="CTL-P010-118" variant="primary" size="sm" disabled={act.busy} onClick={act.run}>
      {act.label}
    </Button>
  ) : null;

  if (phone) {
    return (
      <section ref={section} className="ch-sl-ws is-phone" aria-labelledby={titleId} data-ch-no-back="" data-slips-ws={shown}>
        <div ref={panel} className="ch-sl-ws__panel">
          <PhoneBar back={{ label: 'Team Hub', onBack: requestClose }} lead title={null} />
          <div className="ch-sl-ws__scroll">
            <h1 id={titleId} ref={titleEl as MutableRefObject<HTMLHeadingElement | null>} tabIndex={-1} className="ch-large-title ch-sl-ws__title" data-ch-large-title="">
              {title}
            </h1>
            {actButton ? <div className="ch-sl-ws__action">{actButton}</div> : null}
            <div ref={body} className="ch-sl-ws__body" id={`ch-hb-panel-${shown}`}>
              {content}
            </div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <dialog
      ref={dialog}
      className="ch-sl-ws is-desk"
      aria-labelledby={titleId}
      data-slips-ws={shown}
      onCancel={(e) => {
        // Escape in a pop-up opened from this one comes up React's tree and is not for this one (ui/Modal.tsx).
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        requestClose();
      }}
    >
      <div data-ctl="CTL-P010-104" ref={scrim} className="ch-sl-ws__scrim" onClick={requestClose} aria-hidden="true" />
      <div ref={panel} className="ch-sl-ws__panel">
        <header className="ch-sl-ws__head">
          <button data-ctl="CTL-P010-105" type="button" className="ch-sl-ws__close" onClick={requestClose}>
            <Icon icon={X} size={16} />
            <span>Close</span>
          </button>
          <div className="ch-sl-ws__titlebar">
            <h2 id={titleId} ref={titleEl as MutableRefObject<HTMLHeadingElement | null>} tabIndex={-1}>
              {title}
            </h2>
            {actButton}
          </div>
        </header>
        <div className="ch-sl-ws__scroll">
          <div ref={body} className="ch-sl-ws__body" id={`ch-hb-panel-${shown}`}>
            {content}
          </div>
        </div>
      </div>
    </dialog>
  );
}

/** What rises on open, top to bottom: the title, then the body's blocks (one level in when it is a single stack). */
function rowsOf(body: HTMLElement | null, title: HTMLElement | null): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (title) out.push(title);
  const root = body?.querySelector<HTMLElement>('.ch-hn');
  if (root) {
    let kids = Array.from(root.children) as HTMLElement[];
    if (kids.length === 1 && kids[0]) kids = Array.from(kids[0].children) as HTMLElement[];
    out.push(...kids);
  }
  return out;
}
