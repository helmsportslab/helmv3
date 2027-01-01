'use client';

import { usePushOnce } from '../../lib/nav-once';
import { deliverAfterLeaving } from '../../lib/leave-write';
import { CalendarCheck, Check, CopyPlus, Lock, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Ellipsis, Plus, Printer, CalendarSync, Timer, TriangleAlert, Users, X } from 'lucide-react';
import { AnimatePresence, m, useIsPresent } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useChSessionState } from '../../lib/session-state';
import { ChangeMarksProvider } from '../../lib/use-change-marks';
import type { ChCalendarData } from '../../data/calendar';
import { Avatar } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { DigitRoll } from '../../ui/DigitRoll';
import { EMPTY_COPY, InlineNotice, PageNotice } from '../../ui/Notices';
import { SearchField } from '../../ui/SearchField';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { Swap } from '../../ui/Swap';
import { useNow } from '../../lib/use-now';
import { haptic } from '../../lib/haptics';
import { chReport, chTrail } from '../../lib/track';
import { chReturning } from '../../lib/pop-mark';
import { addDays, addMonths, CAL_HH, daylightOn, zonedNow, dayNum, dowOf, fmtHour, type ChDaylight, findOverlaps, flaggedEvents, focusHour, monthCells, monthKey, monthName, overlapLines, viewTitle, weekDates, yearOf, zoneGapMin, zoneGapWords, homeView, type ChCalEvent, type ChCalPerson, type ChCalType, type ChCalView } from './model';
import { useDeviceZone } from './device-zone';
import { AgendaView } from './agenda';
import { eventTitle, MonthView, TimeGrid, type ChMoveTarget, type ChNow } from './views';
import { barPill, barSpan, daysBetween, respan, type ChBarTarget } from './drag-model';
import { updateGolfEvent } from '@/app/golf/actions/calendar-events';
import { clashesAt, clashSummary } from './drag-model';
import { writeMove, type ChMoveKind, type ChMoveScope } from './move-write';
import { whoHears, whoHearsLine } from './who-hears';
import { RoundMoveConfirm, SeriesScopeMenu } from './drag-popovers';
import { CH_TOAST_ACTION_MS, useToast } from '../../ui/Toast';
import { friendlyReason, isOffline, normalise, useAction } from '../../lib/use-action';
import { Attendance, EventDetail, Overlap, OverlapList, attentionLine, attentionOf, type ChInsp, type InspCtx } from './inspector';
import { PhoneSheets } from './phone-sheets';
import { Summary, type SummaryCtx } from './summary';
import { WeekBrief } from './week-widgets';
import { CancelEvent, DeleteEvent, EventEditor, SubscribeSheet, type ChTournamentSaved, type EditorSeed } from './editor';
import { setUpLanding } from './editor-tournament';
import { roundsOverlay } from './round-overlay';
import { RoundEditor } from './editor-round';
import { roundMoveQuestion, roundMoveRefusal } from './round-label';
import { CancelRoundDialog, useHeldCancel } from './cancel-round';
import { BusySheet } from './extras';
import { CopyWeekSheet } from './copy-week';
import { CalendarPhone } from './CalendarPhone';
import { EmptyGrid } from './empty-grid';
import { LEAVE, useFirstView, useViewFlight, type ViewFlight } from './flight';
import { CalendarLiveProvider } from './live-events';
import type { LiveSnapshot } from '../../live/model';
import { useChPhone } from '../../lib/use-phone';
import { useChInApp } from '../../lib/in-app-files';
import { useChClock } from '../../lib/use-clock';
import { useChMotionMode, useChReducedMotion } from '../../lib/reduced-motion';
import { CH_CURVE, CH_DUR_MS, chFade } from '../../lib/motion';
import { chMenuMotion } from '../../lib/menu-motion';
import { useLightPlace } from '../../shell/light';
import { canvasLenis, canvasScrollNow, usePanelSmoothScroll } from '../../lib/smooth-scroll';
import { usePopoverFit } from '../../lib/use-popover-fit';
import { CalendarFirstRun } from './CalendarFirstRun';
import { useCalendarLive } from './live';
import { chFocusQuietly } from '../../lib/focus-quietly';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { plural, pluralWord } from '../../lib/plural';
import { useChangedWash } from '../tournaments/use-changed-wash';

/**
 * P006-B1: T or Today puts now (or the next event) about 30% down the canvas, and always clear of what is pinned over the hours. The page opens there too, at once, when it
 * opens on a Day or Week that holds today, or at the event a link names (`lead`), unless it came back to a place it was
 * left at. A step to another week keeps the canvas where it is, so the same hours stay in view. Leaving Day and Week
 * forgets it, so coming back opens the view again. Instant with reduced motion; eased otherwise. `tick` asks again; the request waits until the grid for `first` (the
 * first day on show) is on the page, since Today may have to load another week first.
 */
function useOpenOnNow(tick: number, first: string, on: boolean, hour: number | null, reduced: boolean, lead: boolean) {
  const seen = useRef(0);
  const settle = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (!on) {
      seen.current = 0;
      return;
    }
    if (seen.current === tick) return;
    const canvas = document.getElementById('ch-canvas');
    const grid = document.querySelector<HTMLElement>(`.ch-wk__grid[data-first="${first}"]`);
    if (!canvas || !grid) return;
    const opening = seen.current === 0;
    seen.current = tick;
    if (hour == null || (opening && !lead)) return;
    // What stays over the hours: the top bar, the week's strip and its day row.
    const pinned = () => {
      const top = grid.closest('.ch-wk')?.querySelector<HTMLElement>('.ch-wk__top');
      // And the hour before, so what came just earlier is seen too.
      return top?.offsetHeight ? (Number.parseFloat(getComputedStyle(top).top) || 0) + top.offsetHeight + CAL_HH : 0;
    };
    const place = () =>
      Math.max(0, Math.round(grid.getBoundingClientRect().top - canvas.getBoundingClientRect().top + canvas.scrollTop + (hour - Number(grid.dataset.from ?? 0)) * CAL_HH - Math.max(canvas.clientHeight * 0.3, pinned())));
    if (opening) {
      // RouteFrame's own effect runs after this one: it puts a new page at its top, or a returning one where it was left.
      // The next frame has not been painted yet, so the page is never seen anywhere else first.
      requestAnimationFrame(() => {
        if (!grid.isConnected || canvas.scrollTop >= 2 || chReturning()) return;
        canvasScrollNow(place());
      });
      return;
    }
    settle.current?.();
    if (!reduced) {
      const lenis = canvasLenis();
      if (lenis) lenis.scrollTo(place());
      else canvas.scrollTo({ top: place(), behavior: 'smooth' });
      return;
    }
    // Held for a moment while a newly loaded week settles. A wheel, touch or key from the coach lets go at once, and so
    // does leaving the page.
    const until = Date.now() + 900;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.removeEventListener(t, stop, true);
      settle.current = null;
    };
    const hold = () => {
      if (!grid.isConnected) return stop();
      const to = place();
      if (Math.abs(canvas.scrollTop - to) > 2) canvasScrollNow(to);
      if (Date.now() < until) frame = requestAnimationFrame(hold);
      else stop();
    };
    for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(t, stop, { capture: true, passive: true });
    settle.current = stop;
    hold();
  }, [tick, first, on, hour, reduced, lead]);
}

/** What travels on the desktop when the view changes (flight.ts), by this page's own class names. */
const DESK_FLIGHT: ViewFlight = {
  head: '.ch-cal-head',
  foot: '.ch-wk__head',
  side: '.ch-cal-body > aside:not([data-under])',
  slabClass: 'ch-cal-slab',
  ghostClass: 'ch-cal-ghost',
  bandVar: '--ch-cal-band-h',
  footVar: '--ch-cal-foot-h',
};
const VIEW_ORDER: readonly ChCalView[] = ['day', 'week', 'month', 'agenda'];
/** The week's panel leaves over 180 ms (calendar.css, transitions on the way out); its content stays a little longer, so it never empties on the way. */
const PANE_KEPT_MS = 220;
/** What opens an event when pressed: from the keyboard, focus goes into its panel and comes back here. */
const OPENS = '.ch-ev, .ch-ev-bar, .ch-ag__row, .ch-mo__ev, .ch-mo__ribbon, .ch-cw-brief__c';
/** The desktop's --ch-dur-base, which its fade in runs on. */
const PANE_IN_MS = 240;

/** The masthead's changed words travel the way the page does; the year and the arrow beside them fade in at their new place. */
function Word({ k, dir, children }: { k: string; dir: 1 | -1; children: ReactNode }) {
  const at = useRef<HTMLHeadingElement | null>(null);
  const was = useRef<{ k: string; w: number } | null>(null);
  const full = useChMotionMode() === 'full';
  useLayoutEffect(() => {
    const el = at.current;
    if (!el) return;
    const w = el.getBoundingClientRect().width;
    const last = was.current;
    was.current = { k, w };
    if (!full || !last || last.k === k || Math.abs(last.w - w) < 1) return;
    for (let n = el.nextElementSibling; n; n = n.nextElementSibling) n.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.fade, delay: LEAVE, fill: 'backwards' });
  }, [k, full]);
  return (
    <h1 ref={at}>
      <Swap swapKey={k} kind="slide" dir={dir} inline className="ch-cal-word">
        {children}
      </Swap>
    </h1>
  );
}

/** Widgets whose arrow keys move their own selection or focus, and the page's popovers (A-09). */
/** B11: the calendar's own keys, as the shortcuts sheet lists them. */
const CAL_KEYS: readonly ChPageKey[] = [
  { label: 'Go to today', keys: ['T'] },
  { label: 'Previous or next', keys: ['Left', 'Right'] },
];
const CAL_COACH_KEYS: readonly ChPageKey[] = [{ label: 'New event', keys: ['N'] }, ...CAL_KEYS];

const COMPOSITE = '[role="radiogroup"], [role="tablist"], [role="menu"], [role="menubar"], [role="listbox"], [role="grid"], [role="tree"], [role="slider"], [role="dialog"]';

/**
 * P006-B3: optimistic moves held while their toast offers Undo, then written. The write is the toast's onExpire, so it
 * lands exactly when Undo stops being offered (the clock waits while the toast is held, hovered or focused), and
 * invitees hear of a move only once it stands. Leaving the page, or the next move, writes a waiting move at once; an
 * Undo pressed after that says the move already stands.
 */
/** `preview`: the dev preview keeps a move on screen and writes nothing. */
export type ChMoveOpts = { kind?: ChMoveKind; scope?: ChMoveScope };
/** A range no date falls in: nothing was read, so nothing can be called free. */
const NOTHING_LOADED = { from: '', to: '' };
/** P-5: a round's version is its tournament's, so a save of R1 is the version R2's next move must send. */
const tokenKey = (x: ChCalEvent) => (x.round ? `tour:${x.round.tournamentId}` : x.id);
function useHeldMoves(timezone: string, events: ChCalEvent[], today: string, onSaved: () => void, preview: boolean, people: Map<string, ChCalPerson>) {
  const toast = useToast();
  const clock = useChClock();
  const [moves, setMoves] = useState<Map<string, ChMoveTarget | ChBarTarget>>(() => new Map());
  /** CH-6805: one polite line per completed move, never during a drag. */
  const [said, setSaid] = useState('');
  /**
   * The move waiting on its Undo; each move is its own record, so a stale toast never acts on a newer move. A second
   * move of the same event inside the window replaces it (P-4 6.3): one write per burst, from the first "from".
   */
  const held = useRef<{ id: string; e: ChCalEvent; scope: ChMoveScope; write: () => void; undo: () => void; written: boolean } | null>(null);
  /** The newest version each event was written at, so a following move needn't wait for the page to re-read. */
  const tokens = useRef(new Map<string, string>());
  const live = useRef({ events, people });
  live.current = { events, people };
  const drop = useCallback((id: string) => setMoves((m) => (m.has(id) ? new Map([...m].filter(([k]) => k !== id)) : m)), []);
  // The server's copy has caught up: the moves already written stand on their own.
  useEffect(() => {
    setMoves((m) => (held.current && m.has(held.current.id) ? new Map([[held.current.id, m.get(held.current.id)!]]) : new Map()));
    tokens.current.clear();
  }, [events]);
  const flush = useCallback(() => {
    const h = held.current;
    if (!h) return;
    h.write();
  }, []);
  /** Moves written offline, each waiting on the window's `online` event; leaving the page removes them, so none writes later. */
  const waiting = useRef(new Set<() => void>());
  useEffect(() => {
    const queued = waiting.current;
    const leave = (closing?: Event) => {
      // Offline, a move can't be written as the page goes: it is dropped, and the event shows its server time on return.
      if (isOffline()) held.current = null;
      if (closing && held.current) deliverAfterLeaving();
      flush();
      // A move still waiting on the connection is dropped too, also on pagehide: a page the back-forward cache restores
      // must not write, on reconnecting, a move the toast said leaving dropped.
      for (const back of queued) window.removeEventListener('online', back);
      queued.clear();
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      // Leaving inside the app (no pagehide) drops an offline move the same way: the toast said leaving drops it.
      leave();
    };
  }, [flush]);

  const move = useCallback(
    (e: ChCalEvent, to: ChMoveTarget | ChBarTarget, opts: ChMoveOpts = {}) => {
      const kind = 'from' in to ? 'bar' : (opts.kind ?? 'move');
      const scope = opts.scope ?? (e.seriesId ? 'this' : 'single');
      const prior = held.current && held.current.id === e.id && !held.current.written ? held.current : null;
      if (!prior) flush();
      if (isOffline()) {
        haptic('warning');
        toast({ tone: 'error', title: `Couldn’t move ${e.title}: you’re offline`, body: 'Reconnect, then try again. Nothing was changed.', code: 'CH-1903' });
        return;
      }
      // The event as it stood before the burst: its "from", its version and its people.
      const base = prior ? prior.e : e;
      setMoves((m) => new Map(m).set(e.id, to));
      const fail = (title: string, body: string, code: string, err?: unknown) => {
        if (err) chReport(err, { surface: 'calendar.moveEvent', action: 'calendar.moveEvent' });
        drop(e.id);
        haptic('error');
        toast({ tone: 'error', title, body, code, replace: 'calendar-move' });
      };
      const send = (version: string | null, again: boolean) => {
        chTrail(again ? 'calendar move event again' : 'calendar move event');
        return writeMove({ e: base, to, kind, scope, expectedUpdatedAt: version }, timezone)
          .then((res) => {
            if (res.ok) {
              if (res.updatedAt) tokens.current.set(tokenKey(e), res.updatedAt);
              onSaved();
              return;
            }
            if (res.code === 'stale') {
              const now = res.current && res.current.start != null ? fmtHour(res.current.start, true, clock) : null;
              drop(e.id);
              haptic('error');
              toast({
                tone: 'error',
                title: `${base.title} changed while you were moving it`,
                body: now ? `It’s now at ${now}. Yours wasn’t saved.` : 'Yours wasn’t saved.',
                code: 'CH-6018',
                replace: 'calendar-move',
                // The coach has chosen twice: no new Undo window, the same target with the fresh version.
                action: res.current?.version ? { label: 'Move again', run: () => void send(res.current!.version, true) } : undefined,
              });
              onSaved();
              return;
            }
            // P-5 6.4: a round the tournament refused to move (under way, scored, out of order), in its own words.
            if (res.code === 'refused') return fail(`Couldn’t move ${base.title}`, res.notice.text, res.notice.code);
            if (res.code === 'gone') return fail(`${base.title} was cancelled or deleted`, 'It was changed by someone else while you were moving it.', 'CH-6022');
            if (res.code === 'forbidden') return fail('Only coaches can move team events', 'Nothing was changed.', 'CH-6021');
            const reason = (res.message && friendlyReason(res.message)) || null;
            if (scope === 'thisAndFuture') return fail('Couldn’t move the series', 'Nothing was changed. Try again.', 'CH-6019', new Error(res.message || 'Series move was not saved'));
            if (kind === 'resize') return fail(`Couldn’t change the length of ${base.title}`, reason || 'It’s back as it was. Try again.', 'CH-6020', new Error(res.message || 'Resize was not saved'));
            return fail(`Couldn’t move ${base.title}`, reason || 'It’s back where it was. Try again.', 'CH-6015', new Error(res.message || 'Move was not saved'));
          })
          .catch((err) => fail(`Couldn’t move ${base.title}`, 'It’s back where it was. Try again.', 'CH-6015', err));
      };
      const write = () => {
        if (held.current !== entry) return;
        held.current = null;
        entry.written = true;
        if (preview) return;
        // Offline when Undo runs out: the move waits on screen and writes on reconnect (leaving drops it).
        if (isOffline()) {
          toast({ title: 'Waiting for a connection to save', body: 'Leaving this page now drops the move.', replace: 'calendar-move' });
          const back = () => {
            window.removeEventListener('online', back);
            waiting.current.delete(back);
            void send(tokens.current.get(tokenKey(e)) ?? base.version ?? null, false);
          };
          waiting.current.add(back);
          window.addEventListener('online', back);
          return;
        }
        void send(tokens.current.get(tokenKey(e)) ?? base.version ?? null, false);
      };
      const undo = () => {
        if (held.current !== entry) {
          // Written already (a second press of an Undo that ran does nothing).
          if (entry.written) toast({ title: 'Already saved. Drag it back to undo.' });
          return;
        }
        held.current = null;
        drop(e.id);
        haptic('select');
        setSaid('Move undone.');
      };
      const entry = { id: e.id, e: base, scope, write, undo, written: false };
      // Before the replacing toast: the old toast's onExpire runs on replace and must see it is no longer current.
      held.current = entry;

      const { events: evs, people: ppl } = live.current;
      if ('from' in to) {
        // P-4 4.9: a bar moves by days with its times kept, or one end changes.
        const was = barSpan(base);
        const same = daysBetween(was.from, was.to) === daysBetween(to.from, to.to);
        const label = same ? `Moved to ${barPill(to)}` : to.from === was.from ? `Now ends ${barPill({ from: to.to, to: to.to })}` : `Now starts ${barPill({ from: to.from, to: to.from })}`;
        toast({
          title: label,
          body: whoHearsLine(whoHears(base, ppl)) ?? undefined,
          replace: 'calendar-move',
          // Ten seconds to undo before the players hear, as every Undo window (NP-06).
          holdMs: CH_TOAST_ACTION_MS,
          action: { label: 'Undo', run: undo },
          onExpire: () => {
            if (held.current === entry) flush();
          },
        });
        setSaid(`${base.title} ${same ? `moved to ${dowLong(to.from)}, ${monthName(to.from)} ${dayNum(to.from)}` : label.toLowerCase()}. ${undoHint()}`);
        return;
      }
      const day = to.date === base.date ? '' : ` ${to.date === today ? 'today' : `on ${dowOf(to.date)} ${dayNum(to.date)}`}`;
      const at = fmtHour(to.start, true, clock);
      const title =
        kind === 'resize'
          ? to.end !== base.end
            ? `Ends at ${fmtHour(to.end, true, clock)}`
            : `Starts at ${at}`
          : scope === 'this'
            ? `Moved this event to ${at}${day}`
            : scope === 'thisAndFuture'
              ? `Moved this and following to ${at}`
              : `Moved to ${at}${day}`;
      const clash = clashSummary(base, clashesAt(base, to, evs), evs, ppl);
      const body = [
        scope === 'thisAndFuture' ? `Every ${DOW_LONG[dowIndex(base.date)]} from ${monthName(base.date).slice(0, 3)} ${dayNum(base.date)}.` : null,
        clash.line && clash.players ? `${clash.line} for ${plural(clash.players, 'player')}.` : null,
        whoHearsLine(whoHears(base, ppl)),
      ]
        .filter(Boolean)
        .join(' ');
      toast({
        title,
        body: body || undefined,
        replace: 'calendar-move',
        action: { label: 'Undo', run: undo },
        onExpire: () => {
          if (held.current === entry) flush();
        },
      });
      const when = `${dowLong(to.date)}, ${monthName(to.date)} ${dayNum(to.date)}`;
      setSaid(
        `${base.title} ${kind === 'resize' ? `now ${to.end !== base.end ? `ends at ${fmtHour(to.end, true, clock)}` : `starts at ${at}`}` : `moved to ${at}, ${when}`}.${clash.line ? ` It overlaps ${clash.line.replace(/^Overlaps /, '')}.` : ''} ${undoHint()}`,
      );
    },
    [flush, drop, toast, timezone, today, onSaved, preview, clock],
  );
  /** Command or Control Z: the latest held move's Undo (P-4 6.3). */
  const undoLatest = useCallback(() => {
    const h = held.current;
    if (!h) return false;
    h.undo();
    return true;
  }, []);
  /** The scope of the move held for this event, when one is: a further move of it keeps that answer, unasked. */
  const heldScope = useCallback((id: string): ChMoveScope | null => (held.current && held.current.id === id && !held.current.written ? held.current.scope : null), []);
  return { moves, move, undoLatest, said, heldScope };
}

const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const dowIndex = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const dowLong = (date: string) => DOW_LONG[dowIndex(date)]!;
/** "Undo with Command Z." on a Mac, "Control Z" elsewhere, and on touch the notice holds Undo. */
function undoHint(): string {
  if (typeof navigator === 'undefined') return '';
  if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return 'Undo is in the notice.';
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? 'Undo with Command Z.' : 'Undo with Control Z.';
}

/**
 * A page popover's enter and exit (A-23, A-24): the Menu's pop (chMenuMotion: 180 in from .96, 110 out); reduced motion and Animations
 * off fade at once. The copy on its way out leaves the accessibility tree and takes no input.
 */
function Pop({ panel, className, label, style, children }: { panel: RefObject<HTMLDivElement | null>; className: string; label: string; style?: CSSProperties; children: ReactNode }) {
  const reduced = useChReducedMotion();
  const present = useIsPresent();
  return (
    <m.div
      ref={panel}
      className={className}
      role="dialog"
      aria-label={label}
      aria-hidden={!present || undefined}
      inert={!present}
      style={style}
      {...chMenuMotion(reduced)}
    >
      {children}
    </m.div>
  );
}

/** `onClose(true)`: Esc or Close, so focus goes back to the title; an outside click leaves focus where it went. */
function JumpPanel({ anchor, today, view, trigger, onPick, onClose }: { anchor: string; today: string; view: ChCalView; trigger: RefObject<HTMLElement | null>; onPick: (d: string) => void; onClose: (returnFocus: boolean) => void }) {
  const [month, setMonth] = useState(`${monthKey(anchor)}-01`);
  const ref = useRef<HTMLDivElement | null>(null);
  const placement = usePopoverFit(ref);
  const present = useIsPresent();
  const close = useRef(onClose);
  close.current = onClose;
  const range = view === 'week' ? new Set(weekDates(anchor)) : new Set([anchor]);
  const shownDay = useRef<HTMLButtonElement | null>(null);
  // Opening puts focus on the day on show: once, not again each time the page behind it renders.
  useEffect(() => {
    (shownDay.current ?? ref.current?.querySelector<HTMLElement>('.ch-cal-jump__d'))?.focus();
  }, []);
  useEffect(() => {
    if (!present) return;
    // The title toggles the panel itself: a press on it is not an outside click.
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node) && close.current(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close.current(true);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [present, trigger]);
  return (
    <Pop panel={ref} className="ch-cal-jump" label="Jump to a date" style={placement}>
      <div className="ch-cal-jump__head">
        <span>
          {monthName(month)} {yearOf(month)}
        </span>
        <span className="ch-cal-jump__nav">
          <IconButton data-ctl="CTL-P006-001" icon={ChevronLeft} label="Previous month" size="sm" onClick={() => setMonth(addMonths(month, -1))} />
          <IconButton data-ctl="CTL-P006-002" icon={ChevronRight} label="Next month" size="sm" onClick={() => setMonth(addMonths(month, 1))} />
          <IconButton data-ctl="CTL-P006-003" icon={X} label="Close" size="sm" onClick={() => onClose(true)} />
        </span>
      </div>
      <div className="ch-cal-jump__grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <span key={i} className="ch-cal-jump__dow" aria-hidden="true">
            {d}
          </span>
        ))}
        {monthCells(month).map(({ date, out }) => (
          <button data-ctl="CTL-P006-004"
            key={date}
            ref={date === anchor ? shownDay : undefined}
            type="button"
            className={'ch-cal-jump__d' + (out ? ' is-out' : '') + (date === today ? ' is-today' : '') + (range.has(date) ? ' is-range' : '')}
            aria-label={`${monthName(date)} ${dayNum(date)}${date === today ? ', today' : ''}`}
            onClick={() => {
              haptic('select');
              onPick(date);
            }}
          >
            {dayNum(date)}
          </button>
        ))}
      </div>
    </Pop>
  );
}

function PeoplePicker({ people, sel, setSel }: { people: ChCalendarData['people']; sel: string[]; setSel: (s: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const popover = useRef<HTMLDivElement | null>(null);
  const placement = usePopoverFit(popover, open);
  // Esc and Done hand focus back to the trigger (A-24); an outside click leaves it where it went.
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    // Focus goes into the picker as it opens, on its search: typing finds a player, Tab reaches the list.
    popover.current?.querySelector<HTMLElement>('input')?.focus();
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close(true);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  const chosen = people.filter((p) => sel.includes(p.id));
  const stack = (chosen.length ? chosen : people).slice(0, 4);
  const count = chosen.length || people.length;
  const label = !chosen.length ? 'Everyone' : chosen.length === 1 ? chosen[0]!.name : `${chosen.length} players`;
  const detail = !chosen.length ? `Team schedule · ${plural(people.length, 'player')}` : chosen.length === 1 ? 'Their events and classes' : chosen.map((p) => p.name.split(' ')[0]).join(', ');
  const list = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const tog = (id: string) => {
    haptic('select');
    setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  };
  return (
    <div className="ch-pp" ref={ref}>
      {/* SWP-03 (WCAG 2.5.3 Label in Name): named by its words, "Everyone Team schedule · 6 players", then what it does. An
          aria-label ("People: Everyone") named it in other words than its face (the faces' initials, the label and the
          line under it), which axe and Voice Control could not match. The faces are for the eye. */}
      <button data-ctl="CTL-P006-005" ref={trigger} type="button" className={'ch-pp__trigger' + (chosen.length ? ' is-on' : '')} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}>
        <span className="ch-pp__stack" aria-hidden="true">
          {stack.map((p) => (
            <Avatar key={p.id} name={p.name} id={p.id} size={26} />
          ))}
          {count > 4 && <span className="ch-pp__more">+{count - 4}</span>}
        </span>
        <span className="ch-pp__txt">
          <b>{label}</b>{' '}
          <span>{detail}</span>
          <span className="ch-sr-only">, choose people</span>
        </span>
        <Icon icon={ChevronsUpDown} size={14} />
      </button>
      {chosen.length > 0 && (
        <Button data-ctl="CTL-P006-006" size="sm" onClick={() => setSel([])}>
          Clear
        </Button>
      )}
      <AnimatePresence>
        {open && (
        <Pop panel={popover} className="ch-pp__pop" label="Choose people" style={placement}>
          <SearchField className="ch-pp__search" value={q} onChange={setQ} placeholder="Find a player" label="Find a player" />
          <button data-ctl="CTL-P006-007" type="button" className="ch-pp__row" aria-pressed={!chosen.length} onClick={() => (haptic('select'), setSel([]))}>
            <span className="ch-pp__all">
              <Icon icon={Users} size={14} />
            </span>
            <span className="ch-pp__name">
              <b>Everyone</b>
              <span>Whole team schedule</span>
            </span>
            {!chosen.length ? <Icon icon={Check} size={15} /> : <span />}
          </button>
          <div className="ch-pp__label">Players · {chosen.length ? `${chosen.length} selected` : 'choose one or more'}</div>
          <div className="ch-pp__list">
            {list.map((p) => {
              const on = sel.includes(p.id);
              return (
                <button data-ctl="CTL-P006-008" key={p.id} type="button" className="ch-pp__row" aria-pressed={on} onClick={() => tog(p.id)}>
                  <Avatar name={p.name} id={p.id} size="sm" />
                  <span className="ch-pp__name">
                    <b>{p.name}</b>
                    <span>{p.year ?? 'Player'}</span>
                  </span>
                  <span className={'ch-pp__box' + (on ? ' is-on' : '')}>{on && <Icon icon={Check} size={12} />}</span>
                </button>
              );
            })}
            {!list.length && <div className="ch-pp__empty">No one matches “{q.trim()}”.</div>}
          </div>
          <div className="ch-pp__foot">
            <span>{chosen.length > 1 ? 'Overlaps show where schedules collide' : 'Pick two or more to compare'}</span>
            <Button data-ctl="CTL-P006-009" size="sm" variant="primary" onClick={() => close(true)}>
              Done
            </Button>
          </div>
        </Pop>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * P-14: a change that arrives while the page is open (the realtime refresh) is said once, politely: "Practice moved to 4:00 PM.
 * It was 3:00 PM." Nothing is said for what was already there when the page opened, for a change the reader made themselves
 * (their toast covers it), or twice for the same change.
 */
function ChangeAnnouncer({ events }: { events: ChCalEvent[] }) {
  const known = useRef<Set<string> | null>(null);
  const [said, setSaid] = useState('');
  useEffect(() => {
    const ids = new Set<string>();
    let fresh = '';
    for (const e of events) {
      const c = e.change;
      if (!c || c.partial) continue;
      ids.add(c.id);
      if (known.current && !known.current.has(c.id) && !c.byMe && !fresh) fresh = c.liveText;
    }
    known.current = new Set([...(known.current ?? []), ...ids]);
    if (fresh) setSaid(fresh);
  }, [events]);
  return (
    <span className="ch-sr-only" role="status" aria-live="polite">
      {said}
    </span>
  );
}

const buildUrl = (view: ChCalView, date: string, today: string, event?: string, home: ChCalView = 'week') => {
  const q = new URLSearchParams();
  // CAL-2: the role's home view needs no `?view`; any other is written, so a player's Week survives a reload. A date or an
  // event with no view reads as Week (viewFromAddress), so a player's List is written beside one.
  if (view !== home || (view !== 'week' && (date !== today || event))) q.set('view', view);
  if (date !== today) q.set('date', date);
  if (event) q.set('event', event);
  const s = q.toString();
  return `/golf/dashboard/calendar${s ? `?${s}` : ''}`;
};

/** A key that comes and goes in the masthead (Today, what needs attention): it fades where it stands. */
const keyFade = (mode: ReturnType<typeof useChMotionMode>) => ({
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: chFade(mode) },
  exit: { opacity: 0, transition: { duration: mode === 'off' ? 0 : LEAVE / 1000 } },
});

/** Whether the address bar carries this link (`?event=`, `?new=1`) now, whatever the payload was asked with. */
const addressHas = (key: string, value?: string): boolean => {
  const at = new URL(window.location.href).searchParams.get(key);
  return value === undefined ? at !== null : at === value;
};
/** How many sheets' own steps the browser's history stands on (lib/sheet-back.ts). */
const sheetStep = (): number => (window.history.state as { chSheet?: number } | null)?.chSheet ?? 0;
/** An answered link leaves the address, so a reload doesn't answer it again. */
const dropFromAddress = (...keys: string[]) => {
  const url = new URL(window.location.href);
  if (!keys.some((k) => url.searchParams.has(k))) return;
  for (const k of keys) url.searchParams.delete(k);
  window.history.replaceState(null, '', url.pathname + url.search);
};

/** `frozen` pins the clock to the loaded "now" (the dev preview renders a fixed day). */
function CalendarBody({
  data,
  initialEvent,
  initialNew = false,
  initialWith,
  initialType,
  frozen = false,
  live = false,
  initialSetUp = false,
  address,
}: {
  data: ChCalendarData;
  initialEvent?: string;
  initialNew?: boolean;
  /** With `initialNew`: a 1:1 with this player (Roster's Plan 1:1, D-52). */
  initialWith?: string;
  /** With `initialNew`: the new event's type (the phone Home's quick chips). */
  initialType?: ChCalType;
  frozen?: boolean;
  /** Follow the team's events as they change (realtime, `useCalendarLive`). The route turns it on; tests and the preview leave it off. */
  live?: boolean;
  /** P-5 4.11.3: with `initialEvent`, open the editor on it with Track on (the season home's Set up from calendar). */
  initialSetUp?: boolean;
  /** The address's own query (CalendarAtAddress): a link followed twice changes it and brings no new payload. */
  address?: string;
}) {
  const preview = frozen;
  const router = useRouter();
  // A menu item's push starts the shared navigation hold, so a second tap in the menu's close never pushes twice.
  const pushOnce = usePushOnce(router);
  useCalendarLive(data.teamId, live && !frozen);
  const [pending, start] = useTransition();
  const coach = data.role === 'coach';
  const [view, setView] = useState<ChCalView>(data.view);
  const [anchor, setAnchor] = useState(data.anchor);
  // CAL-1: the phone's Needs attention sheet.
  const [needs, setNeeds] = useState(false);
  // CAL-11: the device's zone, read after mount; the masthead says how far the team's is from it, for the day on show.
  const deviceTz = useDeviceZone();
  const zoneGap = zoneGapWords(zoneGapMin(Date.parse(`${anchor}T17:00:00Z`), data.timezone, deviceTz));
  // The player filter comes back with the page; view and date already live in the URL (PAGE_PERFORMANCE.md rule 1).
  const [picked, setSel] = useChSessionState<string[]>('players', []);
  const [insp, setInsp] = useState<ChInsp>(() => {
    const e = initialEvent ? data.events.find((x) => x.id === initialEvent) : undefined;
    return e ? { kind: 'event', id: e.id, date: e.date } : null;
  });
  // `?new=1` (Home's New event) opens the editor once; `&with=<playerId>` (Roster's Plan 1:1) makes it a
  // meeting with only that player invited. The params are dropped so a reload doesn't reopen it.
  const newSeed = (): EditorSeed => {
    // `?new=1&date=…`: the editor opens on the day being viewed, as the desktop's New on a day does; on the phone it opened on
    // today (calendar audit F24). With no date the anchor is today.
    const date = data.anchor;
    return initialWith ? { event: null, type: 'meeting', invite: [initialWith], date } : { event: null, type: initialType, date };
  };
  const [editor, setEditor] = useState<EditorSeed | null>(() => {
    const setUpEvent = initialSetUp && coach && data.tournamentsEnabled && initialEvent ? data.events.find((x) => x.id === initialEvent && x.type === 'tournament' && !x.round) : undefined;
    if (setUpEvent) return { event: setUpEvent, track: true };
    return initialNew && coach ? newSeed() : null;
  });
  // Which hour the page opens at is asked for by a count: Today adds one, and so does a link followed with the page open
  // (`linkTick` says that one was the link's).
  const [focusTick, setFocusTick] = useState(1);
  const linkTick = useRef(1);
  // `?event=<id>` for an event this viewer can't open says so, once, on arrival (calendar audit F25).
  const notify = useToast();
  const unavailableSaid = useRef(false);
  useEffect(() => {
    if (!data.eventUnavailable || frozen || (unavailableSaid.current && !addressHas('event', initialEvent))) return;
    unavailableSaid.current = true;
    notify({ tone: 'error', reported: true, title: 'This event isn’t available', body: 'It may have been removed, or it may not include you.' });
    dropFromAddress('event');
  }, [data, address, initialEvent, frozen, notify]);
  // The page is already open when a link to it is followed (a notification, the search's New event, CoachHelm's answer): it
  // stays mounted, so the link is read again with each fresh payload and each new address. `linked` is the event link already answered.
  const linked = useRef(initialEvent);
  const arrived = useRef(false);
  useEffect(() => {
    if (frozen) return;
    const again = arrived.current;
    arrived.current = true;
    // Both must carry it: the bar alone still does for a moment as a closed sheet's history step comes off (iPhone).
    const asks = (key: string, value: string) => addressHas(key, value) && (address === undefined || new URLSearchParams(address).get(key) === value);
    if (initialNew && (!again || asks('new', '1'))) {
      // A form already open keeps what is typed in it.
      if (again && coach) setEditor((cur) => cur ?? newSeed());
      dropFromAddress('new', 'with', 'type');
    }
    // Set up from calendar has opened its form: a reload shows the event, not the form again.
    if (initialSetUp && !again) dropFromAddress('setup');
    if (!again || !initialEvent || !asks('event', initialEvent) || linked.current === initialEvent) return;
    const e = data.events.find((x) => x.id === initialEvent);
    if (!e) return;
    linked.current = initialEvent;
    // The page may have been stepped elsewhere since this payload; the link's own days come back with it.
    setView(data.view);
    setAnchor(data.anchor);
    setInsp({ kind: 'event', id: e.id, date: e.date });
    setLinkedHour(focusHour([e.date], [e], { date: '', hour: 0 }));
    setFocusTick((t) => {
      linkTick.current = t + 1;
      return t + 1;
    });
    // Each payload or address is one arrival; the rest is read from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, address]);
  // Closed, or another opened: the address lets the linked event go and names the days on show, so a reload or a re-read
  // keeps the reader there and doesn't bring the event back. On the phone the sheet's own history step comes off first
  // (lib/sheet-back.ts): the entry under it carries the link, and a step between two addresses would be a visit.
  const openId = insp && 'id' in insp ? insp.id : null;
  const wasOpen = useRef(openId);
  const shownAt = useRef('');
  shownAt.current = buildUrl(view, anchor, data.today, undefined, homeView(data.role));
  const letGo = useRef(0);
  useEffect(() => () => window.clearTimeout(letGo.current), []);
  useEffect(() => {
    const was = wasOpen.current;
    wasOpen.current = openId;
    if (frozen || !was || was === openId) return;
    const path = window.location.pathname;
    const drop = (tries: number) => {
      // Opened again, or left, while it waited.
      if (wasOpen.current === was || window.location.pathname !== path) return;
      if (sheetStep()) {
        if (tries) letGo.current = window.setTimeout(() => drop(tries - 1), 60);
        return;
      }
      if (addressHas('event', was)) window.history.replaceState(null, '', shownAt.current);
      if (linked.current === was) linked.current = undefined;
    };
    drop(20);
  }, [openId, frozen]);
  const [cancelling, setCancelling] = useState<ChCalEvent | null>(null);
  const [deleting, setDeleting] = useState<ChCalEvent | null>(null);
  const [subs, setSubs] = useState(false);
  // Each opening is its own object, so a slow save closes the sheet it was sent from and never one opened since.
  const [busyOpen, setBusyOpen] = useState<object | null>(null);
  // The block the sheet edits; kept while it closes, so its words don't turn to "Add" on the way out.
  const [busyBlock, setBusyBlock] = useState<ChCalEvent | null>(null);
  // CAL-3: More › Copy a week.
  const [copyOpen, setCopyOpen] = useState(false);
  const [jump, setJump] = useState(false);
  const jumpBtn = useRef<HTMLButtonElement | null>(null);
  const closeJump = useCallback((returnFocus: boolean) => {
    setJump(false);
    if (returnFocus) jumpBtn.current?.focus();
  }, []);
  const phone = useChPhone();
  const inApp = useChInApp();
  const clockPref = useChClock();
  const clock = useNow();
  const now = useMemo<ChNow>(() => (clock && !frozen ? zonedNow(data.timezone, clock) : { date: data.today, hour: data.nowHour, ...(data.nowMs != null && { ms: data.nowMs }) }), [clock, frozen, data.timezone, data.today, data.nowHour, data.nowMs]);

  // The server is the source of truth: when it re-renders (navigation or refresh), follow it.
  // Where a step outside the loaded window is headed while its payload is on the way. The page keeps showing (and
  // labelling) the week it has; a second quick tap steps on from the target instead of asking for the same week again.
  const target = useRef<string | null>(null);
  // Followed in the render that brings the new events, never after it: a paint between the two showed the old week emptied.
  const [followed, setFollowed] = useState({ view: data.view, anchor: data.anchor });
  if (followed.view !== data.view || followed.anchor !== data.anchor) {
    setFollowed({ view: data.view, anchor: data.anchor });
    setView(data.view);
    setAnchor(data.anchor);
  }
  useEffect(() => {
    target.current = null;
  }, [data.view, data.anchor]);

  const people = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);
  // A kept choice can outlive its player (off the team since): the picker can't show it or clear it, so it filters nothing.
  const sel = useMemo(() => picked.filter((id) => people.has(id)), [picked, people]);
  // P-5 4.2: a tournament just made shows its rounds at once, keyed by their real event ids, until the page's re-read
  // brings the same rows (with their refs) and the overlay steps aside: same ids, so nothing flickers.
  const [made, setMade] = useState<ChCalEvent[]>([]);
  useEffect(() => {
    setMade((m) => (m.length && m.every((o) => data.events.some((e) => e.id === o.id && e.round)) ? [] : m));
  }, [data.events]);
  // F-0029: a new event drawn the moment it is published, until the page's re-read brings the stored one.
  const [published, setPublished] = useState<ChCalEvent | null>(null);
  useEffect(() => setPublished(null), [data.events]);
  const provisional = useMemo(
    () => ({
      add: (e: ChCalEvent, from: EditorSeed | null) => {
        setPublished(e);
        // Only the form it came from closes: a Try again from the notice must not take away the next one.
        setEditor((cur) => (cur === from ? null : cur));
        return () => setPublished(null);
      },
      reopen: (e: ChCalEvent) => setEditor({ event: null, copyOf: e, resend: true }),
    }),
    [],
  );
  // Set up from calendar (the season home's, `initialSetUp`): once that event is saved as a tournament, go where the work is,
  // Link rounds for an event already played, its desk for one still to come (coach audit, 13 Nov 2026: it ended here).
  const fromSetUp = useRef(initialSetUp && initialEvent ? initialEvent : null);
  const leaving = useRef(false);
  const onTournamentSaved = useCallback(
    (t: ChTournamentSaved) => {
      setMade(roundsOverlay(t));
      if (fromSetUp.current && t.fromEventId === fromSetUp.current) {
        fromSetUp.current = null;
        leaving.current = true;
        router.push(setUpLanding({ tournamentId: t.tournamentId, firstDay: t.state.firstDay }, now.date));
      }
    },
    [router, now.date],
  );
  const refreshQuiet = useCallback(() => router.refresh(), [router]);
  // P-5 should 5: a round or tournament cancel strikes through at once and is written when its Undo runs out.
  const heldCancel = useHeldCancel(data.events, refreshQuiet, preview);
  const [cancellingRound, setCancellingRound] = useState<ChCalEvent | null>(null);
  const withMade = useMemo(() => {
    const base = heldCancel.struck.size ? data.events.map(heldCancel.overlay) : data.events;
    const shown = published ? [...base, published] : base;
    if (!made.length) return shown;
    const ids = new Set(made.map((e) => e.id));
    return [...shown.filter((e) => !ids.has(e.id)), ...made];
  }, [data.events, made, published, heldCancel.struck, heldCancel.overlay]);
  const { moves, move, undoLatest, said, heldScope } = useHeldMoves(data.timezone, data.events, data.today, refreshQuiet, preview, people);
  /** P-4 4.8: a series event dropped somewhere new, held there with its question open. */
  const [ask, setAsk] = useState<{ e: ChCalEvent; to: ChMoveTarget | ChBarTarget; kind: ChMoveKind; round?: boolean } | null>(null);
  /** CH-6843: a round dropped out of order, said once; it snaps back and nothing is asked or written. */
  const [orderSaid, setOrderSaid] = useState('');
  const placed = useMemo(() => {
    const over = ask ? new Map(moves).set(ask.e.id, ask.to) : moves;
    if (!over.size) return withMade;
    const out: ChCalEvent[] = [];
    const spanned = new Set<string>();
    for (const e of withMade) {
      const to = over.get(e.id);
      if (!to) out.push(e);
      else if (!('from' in to)) out.push({ ...e, ...to, noEnd: e.noEnd && to.end - to.start === e.end! - e.start! ? true : undefined });
      else if (!spanned.has(e.id)) {
        // A bar's day entries are laid out again for its new days, as the loader would.
        spanned.add(e.id);
        out.push(...respan(e, to));
      }
    }
    return out;
  }, [withMade, moves, ask]);
  const onGridMove = useCallback(
    (e: ChCalEvent, to: ChMoveTarget | ChBarTarget, kind: ChMoveKind) => {
      // P-5 6.4: a round keeps its order (the editor's and the RPC's rule), then asks before it moves.
      if (e.round) {
        const refused = roundMoveRefusal(e, to, data.events);
        if (refused) {
          haptic('error');
          // The phone has no pointer left on the card to read the refusal by, so it is shown there; the desk says it.
          if (phone) notify({ tone: 'error', title: refused, code: 'CH-6843', reported: true, replace: 'calendar-move' });
          else {
            setOrderSaid('');
            requestAnimationFrame(() => setOrderSaid(refused));
          }
          return;
        }
        setAsk({ e, to, kind, round: true });
        return;
      }
      const scope = e.seriesId ? heldScope(e.id) : null;
      if (e.seriesId && !scope) {
        setAsk({ e, to, kind });
        return;
      }
      move(e, to, { kind, scope: scope ?? undefined });
    },
    [move, heldScope, data.events, phone, notify],
  );
  const answered = useCallback((id: string) => {
    setAsk(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.ch-wk__grid [data-ev-id="${CSS.escape(id)}"], .ch-calm-page:not(.is-side) [data-ev-id="${CSS.escape(id)}"] .ch-calm-ev`)?.focus({ preventScroll: true }));
  }, []);
  const events = useMemo(
    () => (sel.length ? placed.filter((e) => (e.type === 'class' ? e.owner != null && sel.includes(e.owner) : e.people.some((p) => sel.includes(p)))) : placed),
    [placed, sel],
  );
  // A player's own clashes too (wave 7): their payload holds only their classes and the events they're on, so these are
  // theirs alone. The coach's Overlap panel (move, keep) stays the coach's; a player is told, and can message the coach.
  // Read from the events as they stand on the grid: a moved event's mark clears at the drop, and is back if the save fails.
  const overlaps = useMemo(() => findOverlaps(placed.filter((e) => !e.cancelled && !e.id.startsWith('provisional:'))), [placed]);
  const flagged = useMemo(() => flaggedEvents(overlaps, placed), [overlaps, placed]);
  // The List names what each flagged event overlaps, as the phone's day does.
  const clashOf = useMemo(() => overlapLines(overlaps, placed, (e) => eventTitle(e, people, data.viewerPlayerId)), [overlaps, placed, people, data.viewerPlayerId]);

  const desk = useRef<HTMLElement | null>(null);
  const hours = !phone && (view === 'week' || view === 'day');
  // Before the flight below reads where things are: Month and List open at their top, not at the hour Week was scrolled to.
  const wasHours = useRef(hours);
  useLayoutEffect(() => {
    if (wasHours.current && !hours && !phone) canvasScrollNow(0);
    wasHours.current = hours;
  }, [hours, phone]);
  useFirstView(desk, '.ch-ev, .ch-ev-bar, .ch-mo__ev, .ch-mo__ribbon, .ch-ag__row', '.ch-in-wrap');
  const snap = useViewFlight(desk, `${view}${view === 'week' ? weekDates(anchor)[0] : ''}`, DESK_FLIGHT);
  const go = useCallback(
    /** Whether it is on the page now; a date past the loaded window is asked for and shows when it lands. */
    (nextView: ChCalView, nextAnchor: string): boolean => {
      const url = buildUrl(nextView, nextAnchor, data.today, undefined, homeView(data.role));
      chTrail(`calendar ${nextView} ${nextAnchor}`);
      if (nextAnchor >= data.range.from && nextAnchor <= data.range.to && (nextView !== 'month' || monthKey(nextAnchor) === monthKey(data.anchor) || (monthCells(nextAnchor)[0]!.date >= data.range.from && monthCells(nextAnchor).at(-1)!.date <= data.range.to))) {
        target.current = null;
        snap();
        setView(nextView);
        setAnchor(nextAnchor);
        window.history.replaceState(null, '', url);
        return true;
      }
      target.current = nextAnchor;
      start(() => router.push(url, { scroll: false }));
      return false;
    },
    [data.today, data.range, data.anchor, data.role, router, snap],
  );

  const step = useCallback(
    (dir: 1 | -1, swiped = false): boolean => {
      const from = target.current ?? anchor;
      const landed = view === 'agenda' ? false : go(view, view === 'month' ? addMonths(from, dir) : addDays(from, view === 'week' ? 7 * dir : dir));
      // CH-6701: a tick only when the view, the week (day, month) or the players change; opening something is silent. A
      // month turned under the finger has the swipe's own tick (lib/tab-swipe.ts).
      if (!(swiped && landed)) haptic('select');
      return landed;
    },
    [view, anchor, go],
  );
  const goToday = useCallback(() => {
    // A tick only when Today moves the calendar; on today already it only refocuses.
    if ((target.current ?? anchor) !== now.date) haptic('select');
    setFocusTick((t) => t + 1);
    go(view, now.date);
  }, [go, view, anchor, now.date]);

  const refresh = useCallback(() => start(() => router.refresh()), [router]);
  // L6 (motion audit 2026-12-03): the day a save landed on is washed once it shows (the changed-wash, 525 ms, then it
  // fades on the reveal beat): information, not motion, so it holds under Reduce Motion too and only the fade goes.
  // MO-9 B (owner pick, motion options 2026-12-03): on the phone the wash falls on the saved event's own row, so it says
  // which event changed; the edited event's id, or for a new one the ids that were not on that day before the save.
  const [savedOn, setSavedOn] = useState<{ d: string; n: number; id: string | null; before: ReadonlySet<string> } | null>(null);
  const washing = useChangedWash(savedOn ? `${savedOn.d}#${savedOn.n}` : null);
  // The wash waits for the re-read (or the move to that range) to land, so it falls on the cell once the event is there.
  const [washDue, setWashDue] = useState<{ d: string; id: string | null; before: ReadonlySet<string> } | null>(null);
  const serverEvents = useRef(data.events);
  serverEvents.current = data.events;
  const markSaved = useCallback(
    (d: string, id?: string | null) => setWashDue({ d, id: id ?? null, before: new Set(serverEvents.current.filter((e) => e.date === d).map((e) => e.id)) }),
    [],
  );
  useEffect(() => {
    if (!washDue || pending) return;
    setSavedOn((s) => ({ ...washDue, n: (s?.n ?? 0) + 1 }));
    setWashDue(null);
  }, [washDue, pending]);
  useEffect(() => {
    if (!washing || !savedOn) return;
    const ids = savedOn.id ? [savedOn.id] : data.events.filter((e) => e.date === savedOn.d && !savedOn.before.has(e.id)).map((e) => e.id);
    const cells = washTargets(document, savedOn.d, ids);
    for (const c of cells) c.setAttribute('data-ch-saved', '');
    return () => {
      for (const c of cells) c.removeAttribute('data-ch-saved');
    };
  }, [washing, savedOn, pending, data.events]);
  // Restore event (a cancelled event, coach): back to confirmed, as Fairway's event menu does (updateGolfEvent with
  // status 'confirmed', which clears the cancellation and notifies no one). Not destructive, so not asked first; the
  // re-read that follows a landed restore is part of the action, so the toast's Retry does it too.
  const restore = useAction(
    'calendar.restoreEvent',
    async (e: ChCalEvent) => {
      const res = await updateGolfEvent(e.id, { status: 'confirmed' } as never);
      if (normalise(res).success) refresh();
      return res;
    },
    (e) => ({ done: `Restored · ${e.title}`, failed: `Couldn’t restore ${e.title}`, code: 'CH-6016' }),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A key sent to the document or window has no closest (TypeError on the Simulator, 2026-10-14).
      const t = e.target instanceof Element ? e.target : null;
      // A key a control already used (the View radios' arrows, a popover's Esc) is not also a calendar shortcut (A-09).
      if (e.defaultPrevented) return;
      // P-4 6.3: Command or Control Z undoes the latest held move, read before modified keys are dropped below; never
      // inside a field, a dialog or the editor.
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && !t?.closest('input, textarea, select, [contenteditable="true"], dialog[open]') && !editor) {
        if (undoLatest()) e.preventDefault();
        return;
      }
      if (t?.closest('input, textarea, select, [contenteditable="true"], dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || editor || cancelling || deleting || subs || busyOpen) return;
      // Arrows inside a widget that moves its own selection, or inside a popover, belong to it. N and T are page letters
      // (usePageKeys below).
      if (e.key.startsWith('Arrow') && t?.closest(COMPOSITE)) return;
      if (e.key === 'ArrowLeft' && view !== 'agenda') step(-1);
      else if (e.key === 'ArrowRight' && view !== 'agenda') step(1);
      else if (e.key === 'Escape' && insp) setInsp(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, cancelling, deleting, subs, busyOpen, view, insp, step, undoLatest]);
  // N (a coach's new event) and T (today): page letters, through the shell's one guard and desk gate (#2874). Not while
  // the editor or one of the calendar's own sheets is up.
  const calBusy = !!editor || !!cancelling || !!deleting || !!subs || !!busyOpen;
  usePageKeys('Calendar', coach ? CAL_COACH_KEYS : CAL_KEYS, {
    n: () => {
      if (!coach || calBusy) return false;
      setEditor({ event: null, date: view === 'day' ? anchor : undefined });
      return true;
    },
    t: () => {
      if (calBusy) return false;
      goToday();
      return true;
    },
  });

  const dates = view === 'day' ? [anchor] : weekDates(anchor);
  // P006-A1: the global light's sun at the team's place, on the team's clock; one read per day shown.
  const lightPlace = useLightPlace();
  const daylight = useMemo(() => {
    const memo = new Map<string, ChDaylight>();
    return (d: string) => {
      if (!memo.has(d)) memo.set(d, daylightOn(d, lightPlace.place, data.timezone));
      return memo.get(d)!;
    };
  }, [lightPlace.place, data.timezone]);
  const reduced = useChReducedMotion();
  const motion = useChMotionMode();
  const panel = useRef<HTMLElement | null>(null);
  usePanelSmoothScroll(panel);
  // The week's summary, under the grid; the toolbar's button goes to its list.
  const under = useRef<HTMLElement | null>(null);
  // Whether something is open in the panel, and whether it was opened after the page was drawn: the week's panel fades
  // in then (calendar.css, [data-enter]); one the page loads with is simply there, as is another event opened in it.
  const [shown, setShown] = useState({ open: !!insp, late: false });
  if (shown.open !== !!insp) setShown({ open: !!insp, late: true });
  // A-25: was the last press a key that activates a button (Enter or Space), not a pointer?
  const keyed = useRef(false);
  const opener = useRef<{ el: HTMLElement; keyed: boolean } | null>(null);
  const toPanel = useRef(false);
  // Which click of a run the one in hand is (the browser's count: 2 for a double click's second; 0 from the keyboard).
  const clicks = useRef(0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      keyed.current = e.key === 'Enter' || e.key === ' ';
    };
    const point = () => {
      keyed.current = false;
    };
    const click = (e: MouseEvent) => {
      clicks.current = e.detail;
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', point, true);
    window.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', point, true);
      window.removeEventListener('click', click, true);
    };
  }, []);
  useEffect(() => {
    if (insp) {
      if (!toPanel.current) return;
      toPanel.current = false;
      // What it takes the place of is still fading out beside it.
      [...(panel.current?.querySelectorAll<HTMLElement>('.ch-in__title') ?? [])].find((n) => !n.closest('[inert]'))?.focus({ preventScroll: true });
      return;
    }
    // Closed (Esc or Back): focus goes back to the event it was opened from, unless it has already moved on elsewhere.
    const { el, keyed: byKey } = opener.current ?? {};
    opener.current = null;
    if (!el?.isConnected || el.closest('[inert], [aria-hidden="true"]')) return;
    const at = document.activeElement;
    // Opened with a click, the event takes focus only from inside its panel, which is closing under it.
    if (byKey ? at && at !== document.body && !panel.current?.contains(at) : !panel.current?.contains(at)) return;
    chFocusQuietly(el);
  }, [insp]);
  const [openedOn] = useState(view);
  // A link to one event opens the page at that event, not at now.
  const [linkedHour, setLinkedHour] = useState(() =>
    insp?.kind === 'event' && initialEvent === insp.id && dates.includes(insp.date) ? focusHour([insp.date], data.events.filter((e) => e.id === insp.id), { date: '', hour: 0 }) : null,
  );
  if (linkedHour != null && !hours && !phone) setLinkedHour(null);
  // Nothing on in the days on show: the grid says so at the top of its hours, so it starts there.
  // A part of the page that didn't load is said above the grid, so the page starts at its top then too.
  const partFailed = !!(data.settingsError || data.membersError || data.busyError || data.classesError || data.rsvpError || data.tripsError);
  const bare = view === 'month' ? !events.some((e) => monthKey(e.date) === monthKey(anchor)) : view !== 'agenda' && !events.some((e) => dates.includes(e.date));
  useOpenOnNow(focusTick, dates[0]!, hours && !data.eventsError, (focusTick === linkTick.current ? linkedHour : null) ?? focusHour(dates, events, now), reduced, view === openedOn && (linkedHour != null || (!bare && !partFailed && dates.includes(now.date))));
  // The day, week or month on show. Stepping to another slides the grid the way it went (CH-6605): a later period comes in
  // from the right, an earlier one from the left.
  // Another view comes from the side it stands on in the switch.
  const periodKey = `${view} ${view === 'week' ? weekDates(anchor)[0]! : view === 'month' ? monthKey(anchor) : view === 'day' ? anchor : ''}`;
  const [period, setPeriod] = useState<{ key: string; view: ChCalView; dir: 1 | -1 }>({ key: periodKey, view, dir: 1 });
  if (period.key !== periodKey) setPeriod({ key: periodKey, view, dir: (period.view === view ? periodKey > period.key : VIEW_ORDER.indexOf(view) > VIEW_ORDER.indexOf(period.view)) ? 1 : -1 });
  // Stepped or filtered to days with nothing on: to the top, where the page says so. Not when the last event is removed.
  const bareKey = `${periodKey}|${sel.join()}`;
  // Today asked for now, so it stays there.
  const wasBare = useRef({ key: bareKey, tick: focusTick });
  useLayoutEffect(() => {
    const was = wasBare.current;
    wasBare.current = { key: bareKey, tick: focusTick };
    if (was.key === bareKey || was.tick !== focusTick) return;
    if (bare && hours && !data.eventsError) canvasScrollNow(0);
  }, [bareKey, focusTick, bare, hours, data.eventsError]);
  const title = viewTitle(view === 'agenda' ? 'month' : view, anchor);
  // The arrows stand after the title, whose length changes with the date: its place keeps the widest it has been in this
  // view, so the arrow under the pointer isn't pulled away by the next step.
  const mast = useRef<HTMLDivElement | null>(null);
  const widest = useRef({ view, w: 0 });
  useLayoutEffect(() => {
    const el = mast.current;
    if (!el) return;
    el.style.minWidth = '';
    const w = Math.ceil(el.getBoundingClientRect().width);
    widest.current = { view, w: widest.current.view === view ? Math.max(w, widest.current.w) : w };
    if (widest.current.w) el.style.minWidth = `${widest.current.w}px`;
  }, [title.main, view]);
  const away = view === 'day' ? anchor !== now.date : view === 'week' ? !weekDates(anchor).includes(now.date) : monthKey(anchor) !== monthKey(now.date);
  const inView = (d: string) => (view === 'day' || view === 'week' ? dates.includes(d) : monthKey(d) === monthKey(anchor));
  const count = new Set(events.filter((e) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited && inView(e.date)).map((e) => e.id)).size;
  // Closing the week's panel: what was in it stays while it leaves.
  const [kept, setKept] = useState<ChInsp>(insp);
  if (insp && insp !== kept) setKept(insp);
  if (!insp && kept && (view !== 'week' || motion === 'off')) setKept(null);
  useEffect(() => {
    if (insp || !kept) return;
    const t = window.setTimeout(() => setKept(null), PANE_KEPT_MS);
    return () => window.clearTimeout(t);
  }, [insp, kept]);
  const pane = insp ?? (view === 'week' ? kept : null);
  const closing = !insp && !!pane;
  const paneOf = !pane ? 'summary' : pane.kind === 'overlaps' ? `overlaps ${pane.event ?? ''}` : `${pane.kind} ${pane.id} ${'date' in pane ? pane.date : ''}`;
  // Each opening is its own copy: attendance opened again while the last one is still leaving reads again, and never
  // takes back the copy on its way out.
  const [shownPane, setShownPane] = useState({ of: paneOf, n: 0 });
  if (shownPane.of !== paneOf) setShownPane({ of: paneOf, n: shownPane.n + 1 });
  const paneKey = `${paneOf} ${shownPane.n}`;
  // One view leads to the next and back: the new one starts at its top (the summary where it was left), and the one that
  // leaves fades where it was read. The key that led on left with its view, so the keyboard goes to the new title.
  const paneWas = useRef(paneOf);
  const readTo = useRef({ now: 0, summary: 0 });
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const keep = () => void (readTo.current.now = el.scrollTop);
    keep();
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, [paneOf, phone]);
  useLayoutEffect(() => {
    const was = paneWas.current;
    paneWas.current = paneOf;
    const el = panel.current;
    if (!el || was === paneOf) return;
    const from = readTo.current.now;
    if (was === 'summary') readTo.current.summary = from;
    const to = paneOf === 'summary' ? readTo.current.summary : 0;
    if (from !== to || el.scrollTop !== to) {
      const leaving = el.querySelector<HTMLElement>('.ch-swap__body[inert]');
      el.scrollTop = to;
      // On its inside: Motion puts the copy itself back where it measured it.
      if (leaving) leaving.style.transform = `translateY(${to - from}px)`;
    }
    const at = document.activeElement;
    if (was !== 'summary' && paneOf !== 'summary' && (el.contains(at) || (keyed.current && at === document.body))) toPanel.current = true;
  }, [paneOf]);
  // It comes 16px from its own edge as it fades in (calendar.css). An event the page loads with is simply there.
  const over = view === 'week' && shown.open && shown.late;
  useLayoutEffect(() => {
    if (!over || motion !== 'full') return;
    panel.current?.animate?.([{ transform: `translateX(${side === 'start' ? -16 : 16}px)` }, { transform: 'none' }], { duration: PANE_IN_MS, easing: `cubic-bezier(${CH_CURVE.join(',')})` });
    // Only as it opens: another event opening in it swaps in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  // Over the week, on the side the open event's own day is not on: Sunday to Tuesday to the right, the rest to the left.
  const paneDay = !pane || pane.kind === 'overlaps' ? null : pane.kind === 'overlap' ? placed.find((e) => e.id === overlaps.find((o) => o.id === pane.id)?.eventId)?.date : pane.date;
  const side = paneDay && weekDates(paneDay).indexOf(paneDay) > 2 ? 'start' : 'end';
  const selId = insp && (insp.kind === 'event' || insp.kind === 'attendance') ? insp.id : insp?.kind === 'overlap' ? (overlaps.find((o) => o.id === insp.id)?.eventId ?? null) : null;
  const open = (id: string, date?: string) => {
    // A block drawn at Publish (F-0029) has no stored event to open until the page's re-read brings it.
    if (id.startsWith('provisional:')) return;
    const e = placed.find((x) => x.id === id && (!date || x.date === date)) ?? placed.find((x) => x.id === id);
    if (!e) {
      // P-14: a moved-away row can link to a day outside the loaded window; the address carries the event, and its own day opens.
      if (date && !data.eventsError) window.location.assign(buildUrl(view, date, data.today, id, homeView(data.role)));
      return;
    }
    // A-25: an event opened from the keyboard (Enter or Space on its block, bar or agenda row) takes focus into its
    // panel, and closing the panel hands focus back to it. A click leaves focus where the pointer put it.
    const from = document.activeElement;
    const keyboard = keyed.current && !phone && from instanceof HTMLElement && from.matches(OPENS);
    // The week's panel comes in over the grid, so something else can lie under a pointer that has not moved: the second
    // click of a double click must not open that instead (F-0057: a double click runs nothing twice).
    if (view === 'week' && !phone && insp && clicks.current > 1 && !(insp.kind === 'event' && insp.id === e.id)) return;
    opener.current = !phone && from instanceof HTMLElement && from.matches(OPENS) ? { el: from, keyed: keyboard } : null;
    toPanel.current = keyboard;
    // The event already open stays the same state, so a double click runs nothing twice (F-0057).
    setInsp((cur) => (cur?.kind === 'event' && cur.id === e.id && cur.date === e.date ? cur : { kind: 'event', id: e.id, date: e.date }));
  };

  // More than one read failed: the page says so once with one Try again (the shell's CH-1209), and a part with a place
  // of its own (the grid, the inspector) keeps only its title there (states audit b6, c10). The timezone, roster, busy
  // time and classes have no place but this stack, so they fold into the page's notice instead of repeating it on the
  // next line. One failure keeps its own notice and Try again.
  const failedParts = [
    data.eventsError && 'team events',
    data.settingsError && 'your team’s timezone',
    data.membersError && 'the roster',
    data.busyError && 'your busy time',
    data.classesError && (coach ? 'class schedules' : 'your classes'),
    data.rsvpError && 'replies',
    data.tripsError && 'trips',
  ].filter((part): part is string => !!part);
  const covered = failedParts.length > 1;

  const ctx: InspCtx = {
    role: data.role,
    viewerPlayerId: data.viewerPlayerId,
    zoneLabel: data.zoneLabel,
    timezone: data.timezone,
    now,
    loadedHour: data.nowHour,
    range: data.range,
    people,
    // What the grid draws: a new event counts on the Today card the moment it is published, not when the re-read lands.
    events: placed,
    overlaps,
    classTerms: data.classesError ? null : data.classTerms,
    rsvpError: data.rsvpError,
    covered,
    preview,
    teamId: data.teamId,
    // Opening a panel item is navigation: silent (CH-6701).
    go: (n) => setInsp(n),
    onEdit: (e, proposal) => setEditor({ event: e, proposal }),
    onEditBusy: (e) => (setBusyBlock(e), setBusyOpen({})),
    onCancel: (e) => setCancelling(e),
    onRestore: (e) => void restore.run(e),
    onDelete: (e) => setDeleting(e),
    onDuplicate: (e) => setEditor({ event: null, copyOf: e }),
    onFind: (date, invite) => setEditor({ event: null, date, invite }),
    tournamentsEnabled: !!data.tournamentsEnabled,
    onSetUp: (e) => setEditor({ event: e, track: true }),
    onCancelRound: (e) => setCancellingRound(e),
    onRestoreRound: (e) => heldCancel.restore(e, 'round'),
    onRestoreTournament: (e) => heldCancel.restore(e, 'tournament'),
    refresh,
  };

  const summaryCtx: SummaryCtx = {
    ...ctx,
    ...(data.rsvpError && { covered: true }),
    light: daylight,
    on: anchor,
    brief: view === 'week',
    freeUnknown: !!(data.tripsError || data.busyError || data.membersError || data.rsvpError),
    onDay: (d) => go('day', d),
    onNew: coach ? (date, proposal) => setEditor({ event: null, date, proposal }) : undefined,
  };

  // Where the summary (Today, what needs attention) is not beside the view, the masthead says how much is waiting and goes
  // to it: the list's own heading and its count, and nothing when the count is 0. calendar.css hides the button where
  // the summary is beside, so it is drawn on every view.
  const attention = attentionOf(ctx);
  const toAttention = () => {
    // From the keyboard, focus goes with the page, to the first thing that needs an answer.
    const keyboard = keyed.current;
    // Where the summary shares its place with what is open, it takes it back first.
    if (view !== 'week' && insp) setInsp(null);
    requestAnimationFrame(() => {
      const canvas = document.getElementById('ch-canvas');
      const sec = [...((under.current ?? panel.current)?.querySelectorAll<HTMLElement>('[data-ch-attention]') ?? [])].find((n) => !n.closest('[inert]'));
      if (!canvas || !sec) return;
      // The list's heading comes to rest 16px under the top bar.
      const bar = Number.parseFloat(getComputedStyle(canvas).getPropertyValue('--ch-topbar-h')) || 56;
      const top = Math.max(0, Math.round(sec.getBoundingClientRect().top - canvas.getBoundingClientRect().top + canvas.scrollTop - bar - 16));
      const lenis = canvasLenis();
      if (reduced) canvasScrollNow(top);
      else if (lenis) lenis.scrollTo(top);
      else canvas.scrollTo({ top, behavior: 'smooth' });
      if (keyboard) sec.querySelector<HTMLElement>('.ch-in__need, .ch-mt button')?.focus({ preventScroll: true });
    });
  };

  // CH-6301: over the hours or the month, and in the List's place.
  const nothing = (
    <EmptyGrid
      view={view}
      at={dates.includes(now.date) ? dates.indexOf(now.date) : 3}
      filtered={sel.length > 0}
      onEveryone={() => {
        // The button goes with the message; the choice it cleared is the next thing to press.
        if (keyed.current) document.querySelector<HTMLElement>('.ch-cal-head .ch-pp__trigger')?.focus({ preventScroll: true });
        setSel([]);
      }}
      onNew={coach ? () => setEditor({ event: null, date: view === 'day' || view === 'month' ? anchor : undefined }) : undefined}
    />
  );

  // Approved design (Calendar, 2026-12-30): what the colours mean, in one row under the grid (Day, Week and Month; the
  // List names each event's kind). The week names Travel and Busy time too, whose tiles it draws (busy time is the
  // coach's alone); Month names Travel, and Day whichever of the two it has.
  const shows = (type: ChCalEvent['type']) => events.some((e) => e.type === type && dates.includes(e.date));
  const legend = (
    <div className="ch-cal-legend" aria-hidden="true">
      <span>
        <i className="ch-dot-practice" />
        Practice
      </span>
      <span>
        <i className="ch-dot-qualifier" />
        Competition
      </span>
      <span>
        <i className="ch-dot-meeting" />
        Meeting
      </span>
      {view !== 'month' && (
        <span>
          <i className="ch-dot-class" />
          Classes
        </span>
      )}
      {(view !== 'day' || shows('travel')) && (
        <span>
          <i className="ch-dot-travel" />
          Travel
        </span>
      )}
      {coach && (view === 'week' || (view === 'day' && shows('busy'))) && (
        <span>
          <i className="ch-dot-busy" />
          Busy
        </span>
      )}
    </div>
  );

  // F-03: the week's practice hours, the coach's team log and a player's own week.
  const hoursItem = { label: coach ? 'Practice hours' : 'Your practice hours', icon: Timer, onSelect: () => void pushOnce('/golf/dashboard/calendar/hours') };
  const moreItems = [
    hoursItem,
    { label: 'Subscribe in your calendar app', icon: CalendarSync, onSelect: () => setSubs(true) },
    // The board's Print week: the browser's print of what is on screen; the print rules (calendar.css, shell.css) drop the chrome.
    // Not in the iOS app, whose web view has no print (window.print() does nothing there): a key that does nothing is not offered.
    ...(inApp ? [] : [{ label: `Print ${view}`, icon: Printer, onSelect: () => window.print() }]),
    ...(coach ? [{ label: 'Add busy time', icon: Lock, onSelect: () => (setBusyBlock(null), setBusyOpen({})) }] : []),
    ...(coach ? [{ label: 'Copy a week', icon: CopyPlus, onSelect: () => setCopyOpen(true) }] : []),
    ...(coach && overlaps.length ? [{ label: `Overlaps · ${overlaps.length}`, icon: TriangleAlert, onSelect: () => setInsp({ kind: 'overlaps' as const }) }] : []),
  ];

  const notices = (
    <>
      <PageNotice parts={failedParts} onRetry={refresh} retrying={pending} />
      {data.settingsError && !covered && (
        <InlineNotice
          code="CH-6212"
          title="Your team’s timezone didn’t load."
          body={`Times are shown in ${data.zoneLabel} until it does. Try again.`}
          onRetry={refresh}
        />
      )}
      {data.membersError && !covered && (
        <InlineNotice
          code="CH-6213"
          title="The roster didn’t load."
          body="Events are complete, but players can’t be invited or picked until it does. Try again."
          onRetry={refresh}
        />
      )}
      {data.busyError && !covered && (
        <InlineNotice code="CH-6202" title="Your busy time didn’t load." body="Team events are complete, but your own blocks aren’t shown. Try again." onRetry={refresh} />
      )}
      {data.classesError && !covered && (
        <InlineNotice
          code="CH-6203"
          title={coach ? "Class schedules didn’t load." : "Your classes didn’t load."}
          body={coach ? 'Team events are complete, but class overlaps may be missing. Try again.' : 'Team events are complete. Try again.'}
          onRetry={refresh}
        />
      )}
      {data.tripsError && !covered && (
        <InlineNotice code="CH-6214" title="Trips didn’t load." body="Team events are complete, but a trip with no event of its own isn’t shown. Try again." onRetry={refresh} />
      )}

    </>
  );
  // P-5 4.3: a tracked round (or one whose ref didn't load) opens round mode, never the event editor.
  const roundSeed = !!data.tournamentsEnabled && !!editor?.event && !editor.track && (!!editor.event.round || !!editor.event.roundRefFailed);
  const dialogs = (
    <>
      {coach && (
        <RoundEditor
          event={roundSeed ? editor!.event : null}
          onClose={() => setEditor(null)}
          onSaved={(d) => {
            // An answer can come after the coach has opened another event: that form stays, with what is typed in it.
            setEditor((cur) => (cur === editor ? null : cur));
            setInsp(null);
            markSaved(d, editor?.event?.id);
            if (d < data.range.from || d > data.range.to) go(view, d);
            else refresh();
          }}
          people={data.people}
          peopleError={!!data.membersError}
          timezone={data.timezone}
          onCancelRound={(e) => (setEditor(null), setCancellingRound(e))}
          onRestoreRound={(e) => (setEditor(null), heldCancel.restore(e, 'round'))}
        />
      )}
      {coach && (
        <CancelRoundDialog
          event={cancellingRound}
          onClose={() => setCancellingRound(null)}
          onConfirm={(scope, reason) => {
            const e = cancellingRound!;
            setCancellingRound(null);
            heldCancel.cancel(e, scope, reason);
          }}
        />
      )}
      {coach && (
        <EventEditor
          seed={roundSeed ? null : editor}
          onClose={() => setEditor(null)}
          provisional={provisional}
          onSaved={(d, from) => {
            // An answer can come after the coach has opened another event: that form stays, with what is typed in it.
            setEditor((cur) => (cur === from ? null : cur));
            setInsp(null);
            // Set up from calendar is on its way to Tournaments: no move here to race it.
            if (leaving.current) return;
            markSaved(d, from?.event?.id);
            if (d < data.range.from || d > data.range.to) go(view, d);
            else refresh();
          }}
          events={data.events}
          people={data.people}
          peopleError={!!data.membersError}
          timezone={data.timezone}
          today={now.date}
          nowHour={now.hour}
          tournamentsEnabled={!!data.tournamentsEnabled}
          teamId={data.teamId}
          onTournamentSaved={onTournamentSaved}
          // With the events unread there is nothing here to check against, so every date is asked of the server.
          range={data.eventsError ? NOTHING_LOADED : data.range}
          classTerms={data.classesError ? null : (data.classTerms ?? {})}
        />
      )}
      {coach && (
        <DeleteEvent
          event={deleting}
          preview={preview}
          onClose={() => setDeleting(null)}
          onDone={(e) => {
            setDeleting((cur) => (cur?.id === e.id ? null : cur));
            setInsp(null);
            refresh();
          }}
        />
      )}
      {coach && (
        <CancelEvent
          event={cancelling}
          onClose={() => setCancelling(null)}
          onDone={(e) => {
            // A late answer closes its own question, never the one now asked of another event.
            setCancelling((cur) => (cur?.id === e.id ? null : cur));
            refresh();
          }}
        />
      )}
      <SubscribeSheet open={subs} onClose={() => setSubs(false)} role={data.role} />
      {coach && (
        <CopyWeekSheet
          open={copyOpen}
          onClose={() => setCopyOpen(false)}
          weekStart={weekDates(anchor)[0]!}
          events={data.events}
          people={people}
          range={data.range}
          onDone={(nextWeek) => {
            // The copies are real once any lands: the page reads again on the week they made.
            markSaved(nextWeek);
            go(view === 'month' || view === 'agenda' ? 'week' : view, nextWeek);
            // go() only moves within the days already read; the copies need a fresh read (outside them it navigates).
            if (nextWeek >= data.range.from && addDays(nextWeek, 6) <= data.range.to) refresh();
          }}
        />
      )}
      {coach && (
        <BusySheet
          open={!!busyOpen}
          block={busyBlock}
          events={data.events}
          range={data.range}
          today={now.date}
          onClose={() => setBusyOpen(null)}
          onSaved={(d) => {
            setBusyOpen((cur) => (cur === busyOpen ? null : cur));
            markSaved(d, busyBlock?.id);
            // An edited repeat keeps the reader on the day they are on: its first day may be weeks back.
            if (busyBlock?.recurring) return refresh();
            if (d < data.range.from || d > data.range.to) go(view, d);
            else refresh();
          }}
        />
      )}
    </>
  );

  // The question a move asks (which dates of a series, or a tournament round), on the phone and the desk alike: a move that
  // asked on one layout alone stood at its new time with nothing saved (calendar-02).
  const moveAsk = (
    <AnimatePresence>
      {ask?.round && (
        <RoundMoveConfirm
          key={`round:${ask.e.id}`}
          anchorId={ask.e.id}
          question={roundMoveQuestion(ask.e, ask.to, clockPref)}
          teeSheet={!!ask.e.round?.teeSheet}
          onMove={() => {
            move(ask.e, ask.to, { kind: ask.kind });
            answered(ask.e.id);
          }}
          onCancel={() => answered(ask.e.id)}
        />
      )}
      {ask && !ask.round && (
        <SeriesScopeMenu
          key={`series:${ask.e.id}`}
          anchorId={ask.e.id}
          dayChanged={'from' in ask.to || ask.to.date !== ask.e.date}
          onPick={(scope) => {
            move(ask.e, ask.to, { kind: ask.kind, scope });
            answered(ask.e.id);
          }}
          onCancel={() => answered(ask.e.id)}
        />
      )}
    </AnimatePresence>
  );

  if (coach && data.firstRun && !data.eventsError) {
    return (
      <>
        <CalendarFirstRun onNew={() => setEditor({ event: null })} />
        {dialogs}
        <ChangeAnnouncer events={data.events} />
      </>
    );
  }

  if (phone) {
    const sel = insp?.kind === 'event' || insp?.kind === 'attendance' ? data.events.find((x) => x.id === insp.id) : undefined;
    return (
      <>
        <CalendarPhone
          data={data}
          events={events}
          people={people}
          now={now}
          anchor={anchor}
          view={view}
          flagged={flagged}
          overlaps={overlaps}
          selId={selId}
          notices={notices}
          eventsNotice={data.eventsError ? <InlineNotice code="CH-6201" title="The calendar didn’t load." body="Nothing was changed. Try again." onRetry={refresh} covered={covered} /> : null}
          onView={go}
          onStep={step}
          onOpen={open}
          onNew={(d, proposal) => setEditor({ event: null, date: d, proposal })}
          more={moreItems.filter((i) => i.icon !== Printer)}
          onMove={coach ? onGridMove : undefined}
          onAttend={coach ? (e) => setInsp({ kind: 'attendance', id: e.id, date: e.date }) : undefined}
          attention={attentionLine(ctx)}
          onAttention={() => setNeeds(true)}
          onRefresh={refresh}
          covered={covered}
        />
        <PhoneSheets
          ctx={ctx}
          insp={insp}
          title={insp?.kind === 'overlaps' ? 'Schedule overlaps' : insp?.kind === 'overlap' ? (events.find((e) => e.id === overlaps.find((o) => o.id === insp.id)?.eventId)?.title ?? 'Schedule overlap') : insp?.kind === 'attendance' ? 'Attendance' : (sel?.title ?? 'Event')}
          needs={needs}
          onNeeds={setNeeds}
          onInsp={setInsp}
        />
        {moveAsk}
        {dialogs}
      </>
    );
  }

  return (
    <main ref={desk} className="ch-cal" data-canopy="" data-view={view} data-panel={insp ? 'open' : undefined} aria-busy={pending} /* CH-6406: busy while a view, week or save is on its way; the page dims */>
      {/* CH-6805: a completed move, said once (never during a drag): "Practice moved to 4:00 PM, Wednesday 15 October." */}
      <span className="ch-sr-only" role="status" aria-live="polite" data-ch-code="CH-6805">
        {said}
      </span>
      <span className="ch-sr-only" role="status" aria-live="polite" data-ch-code="CH-6843">
        {orderSaid}
      </span>
      {moveAsk}
      <div className="ch-cal-notes">
        {notices}
        {/* The list these replies belong to is under the week's grid, so it is said here, and there without a second key. */}
        {data.rsvpError && !covered && (
          <InlineNotice code="CH-6204" title="Replies didn’t load." body="Events are complete, but who accepted isn’t shown. Try again." onRetry={refresh} />
        )}
      </div>
      {/* The green masthead: the date and its arrows, then the views. The grid hangs from it with no gap. */}
      {/* One sheet for the head and the grid: Week's strip stays pinned over its hours and leaves with them, before the summary. */}
      <div className="ch-cal-sheet">
      <div className="ch-cal-head">
      <header className="ch-cal-mast" data-canopy-head="tight">
        <div ref={mast} className="ch-cal-mast__l">
          <button data-ctl="CTL-P006-010" ref={jumpBtn} type="button" className="ch-cal-title" onClick={() => setJump(!jump)} aria-expanded={jump} aria-haspopup="dialog" aria-label={`${title.main}${title.year ? ` ${title.year}` : ''}. Jump to a date`}>
            <Word k={title.main} dir={period.dir}>
              {title.main}
            </Word>
            {/* F-0011: the space is not drawn (the title is a flex row) but keeps "October 2026" apart for the name to match it. */}
            {title.year && (
              <>
                {' '}
                <span className="ch-cal-title__yr">{title.year}</span>
              </>
            )}
            <Icon icon={ChevronDown} size={16} />
          </button>
          <div className="ch-cal-sub">
            {data.eventsError ? "Events didn’t load" : (count === 0 ? EMPTY_COPY.noEvents(view === 'week' ? 'this week' : view === 'day' ? 'on this day' : 'this month') : `${count} team ${pluralWord(count, 'event')}${view === 'week' ? ' this week' : view === 'day' ? '' : ' this month'}`)} · {data.zoneLabel}
            {zoneGap && <span className="ch-zone-gap"> · {zoneGap}</span>}
          </div>
          <AnimatePresence>
            {jump && (
              <JumpPanel
                key="jump"
                anchor={anchor}
                today={now.date}
                view={view}
                trigger={jumpBtn}
                onClose={closeJump}
                onPick={(d) => {
                  closeJump(true);
                  go(view, d);
                }}
              />
            )}
          </AnimatePresence>
        </div>
        <div className="ch-cal-date-nav" role="group" aria-label="Change date">
          {/* P006 D6: List (the agenda) keeps the arrows' place (hidden, out of reach), so the toolbar doesn't shift as views change. */}
          <span className={'ch-cal-step' + (view === 'agenda' ? ' is-off' : '')} inert={view === 'agenda'} aria-hidden={view === 'agenda' || undefined}>
            <IconButton data-ctl="CTL-P006-014" icon={ChevronLeft} label={`Previous ${view === 'agenda' ? 'month' : view}`} onClick={() => step(-1)} />
            <IconButton data-ctl="CTL-P006-015" icon={ChevronRight} label={`Next ${view === 'agenda' ? 'month' : view}`} onClick={() => step(1)} />
          </span>
          <AnimatePresence initial={false}>
            {away && (
              <m.span key="today" className="ch-cal-now" {...keyFade(motion)}>
                <Button data-ctl="CTL-P006-011" size="sm" leftIcon={CalendarCheck} onClick={goToday}>
                  Today
                </Button>
              </m.span>
            )}
          </AnimatePresence>
        </div>
        <div className="ch-cal-tools">
          <Menu
            width={290}
            label="More calendar actions"
            items={moreItems}
            trigger={(p) => <IconButton data-ctl="CTL-P006-012" icon={Ellipsis} variant="secondary" label="More" menu={p} />}
          />
          {coach && (
            <Button data-ctl="CTL-P006-013" variant="primary" leftIcon={Plus} kbd="N" onClick={() => setEditor({ event: null, date: view === 'day' ? anchor : undefined })}>
              New event
            </Button>
          )}
        </div>
      </header>

      <div className="ch-cal-bar" role="group" aria-label="Calendar navigation and filters">
        <div className="ch-cal-viewctl ch-br-seg">
          <Segmented<ChCalView> on="green" redraws
            label="View"
            value={view}
            onChange={(v) => go(v, anchor)}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
              // One noun with the phone (F-0053, owner default); the value stays `agenda`, so addresses don't change.
              { value: 'agenda', label: 'List' },
            ]}
          />
        </div>
        {coach && data.people.length > 0 && <PeoplePicker people={data.people} sel={sel} setSel={setSel} />}
        <AnimatePresence initial={false}>
          {!data.eventsError && attention.count > 0 && (
            <m.span key="attention" className="ch-cal-key" {...keyFade(motion)}>
              <Button data-ctl="CTL-P006-016" variant="ghost" className="ch-cal-attn ch-num" onClick={toAttention}>
                {attention.heading} · <DigitRoll value={attention.count} />
              </Button>
            </m.span>
          )}
        </AnimatePresence>
      </div>
      {view === 'week' && !data.eventsError && (
        <SectionBoundary surface="calendar.panel" label="The week at a glance" code="CH-6211">
          <WeekBrief events={data.viewerPlayerId ? placed.filter((e) => e.rsvp[data.viewerPlayerId!] !== 'declined') : placed} now={now} range={ctx.range} light={daylight(now.date)} onOpen={open} onDay={(d) => go('day', d)} />
        </SectionBoundary>
      )}
      </div>

      {!data.eventsError && (
        <div className="ch-cal-body" data-view={view} data-open={view === 'week' && pane ? '' : undefined}>
          <div style={{ minWidth: 0 }}>
            <SectionBoundary surface={`calendar.${view}`} label="The calendar" code="CH-6210">
              {/* CH-6604: another view slides from its side of the switch; CH-6605: another day, week or month slides the
                  way it went. Both only fade with reduced motion. */}
              {/* In a box of its own: a Swap glides what follows it to its new place, and the legend would cross the grid. */}
              <div>
              <Swap swapKey={view} kind="slide" dir={period.dir}>
                <Swap swapKey={period.key} kind="slide" dir={period.dir}>
                  {(view === 'week' || view === 'day') && (
                    <TimeGrid pack={view === 'day' || view === 'week'} classesUnder={view === 'week'} dates={dates} events={events} people={people} now={now} selId={selId} flagged={flagged} onSelect={open} onDay={(d) => go('day', d)} onMove={coach ? onGridMove : undefined} onBarMove={coach ? (e, to) => onGridMove(e, to, 'bar') : undefined} daylight={daylight} coach={coach} viewerId={data.viewerPlayerId} onDraw={coach ? (d) => setEditor({ event: null, date: d.date, proposal: [d.start, d.end] }) : undefined} />
                  )}
                  {view === 'month' && (
                    <MonthView
                      anchor={anchor}
                      events={events}
                      now={now}
                      selDate={anchor}
                      // W12: a day, and the “2 more” under it, open that day.
                      onPick={(d) => go('day', d)}
                      onOpen={open}
                      people={people}
                      onMove={coach ? onGridMove : undefined}
                      onBarMove={coach ? (e, to) => onGridMove(e, to, 'bar') : undefined}
                    />
                  )}
                  {view === 'agenda' &&
                    (events.length ? (
                      <AgendaView
                        events={events}
                        people={people}
                        now={now}
                        selId={selId}
                        flagged={flagged}
                        clashOf={clashOf}
                        onSelect={open}
                        viewerId={data.viewerPlayerId}
                        movedAway={data.movedAway}
                        onOpenAt={open}
                        countReplies={coach && !data.rsvpError}
                        nothingAhead={nothing}
                      />
                    ) : (
                      nothing
                    ))}
                  {view !== 'agenda' && bare && nothing}
                </Swap>
              </Swap>
              </div>
              {view !== 'agenda' && <div className="ch-cal-foot">{legend}</div>}
            </SectionBoundary>
          </div>
          {/* Day, Month and List keep the panel beside them: the summary, or what is open. The week is full width with its
              summary under it; an event, an overlap or attendance opened there lies over the grid, on the side its own
              day is not on, so it is on screen wherever the page is scrolled and nothing under it moves. Closed, the
              panel stays on the page, empty and without a place, so it is the live region that says what opens (CH-6802). */}
          <aside ref={panel} className="ch-in-wrap ch-cal-surface" data-side={side} data-enter={shown.open && shown.late ? '' : undefined} data-leaving={closing ? '' : undefined} inert={closing} aria-label="Details" aria-live="polite" /* CH-6802 */>
            <SectionBoundary surface="calendar.panel" label="The detail panel" code="CH-6211">
              <div key={view === 'week' && !pane ? 'none' : 'pane'} aria-hidden={closing || undefined}>
                <Swap swapKey={paneKey} className="ch-cal-pane">
                  {!pane && view !== 'week' && <Summary ctx={summaryCtx} />}
                  {pane?.kind === 'event' && <EventDetail ctx={ctx} id={pane.id} date={pane.date} />}
                  {pane?.kind === 'attendance' && <Attendance ctx={ctx} id={pane.id} date={pane.date} />}
                  {pane?.kind === 'overlap' && <Overlap ctx={ctx} id={pane.id} from={pane.from} />}
                  {pane?.kind === 'overlaps' && <OverlapList ctx={ctx} event={pane.event} date={pane.date} />}
                </Swap>
              </div>
            </SectionBoundary>
          </aside>
        </div>
      )}
      </div>
      {data.eventsError ? (
        <div className="ch-cal-surface ch-cal-fail">
          <InlineNotice code="CH-6201" title="The calendar didn’t load" body="Nothing was changed. Try again." onRetry={refresh} covered={covered} />
        </div>
      ) : (
        view === 'week' && (
          <div className="ch-cal-body ch-cal-body--under" data-view="week">
            <aside ref={under} className="ch-in-wrap ch-cal-surface" data-under="" aria-label="This week">
              <SectionBoundary surface="calendar.panel" label="The summary" code="CH-6211">
                <Summary ctx={summaryCtx} />
              </SectionBoundary>
            </aside>
          </div>
        )
      )}

      {sel.length > 0 && (
        <span className="ch-sr-only" role="status">
          {/* CH-6803 */}
          Showing {sel.length} {pluralWord(sel.length, 'player')}
        </span>
      )}

      {dialogs}
      <ChangeAnnouncer events={data.events} />
    </main>
  );
}

type CalendarProps = ComponentProps<typeof CalendarBody>;

/**
 * The calendar, with the coach's live rounds around it (P-6, 4.8): `onCourse` is the first-paint snapshot, and an event of a
 * kind players score on says how many are playing it now. A player's calendar, and any caller that gives none, is unchanged.
 */
export function Calendar(props: CalendarProps & { onCourse?: LiveSnapshot; liveNow?: number }) {
  const { onCourse, liveNow, ...rest } = props;
  return (
    <ChangeMarksProvider marks={rest.data.marks ?? []}>
      <CalendarLiveProvider initial={rest.data.role === 'coach' ? onCourse : undefined} frozen={rest.frozen} now={liveNow}>
        <CalendarBody {...rest} />
      </CalendarLiveProvider>
    </ChangeMarksProvider>
  );
}

/**
 * L6 and MO-9 B: what the saved day's wash falls on. The desk washes the day's Month cell or Week/Day column (`.ch-cal`).
 * The phone (`.ch-calm`) washes the saved event's own row in each list showing that day (Day, and the agenda under
 * Month), so the wash says which event changed; a list without that row (a save that added nothing to it, a busy
 * block, a re-read still on its way) washes the day's whole agenda instead.
 */
export function washTargets(root: ParentNode, date: string, ids: readonly string[]): HTMLElement[] {
  const d = CSS.escape(date);
  const out = [...root.querySelectorAll<HTMLElement>(`.ch-cal [data-date="${d}"]`)];
  for (const list of root.querySelectorAll<HTMLElement>(`.ch-calm .ch-calm-agenda[data-date="${d}"]`)) {
    const rows = ids.flatMap((id) => [...list.querySelectorAll<HTMLElement>(`:scope > li[data-ev-id="${CSS.escape(id)}"]`)]);
    out.push(...(rows.length ? rows : [list]));
  }
  return out;
}
