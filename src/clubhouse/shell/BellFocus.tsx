'use client';

import { Check, ChevronDown, ChevronLeft, ChevronRight, Clock, CornerDownLeft, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { isUnread, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { haptic } from '../lib/haptics';
import { CH_DUR_MS } from '../lib/motion';
import { useChMotionMode } from '../lib/reduced-motion';
import { chLiveX, chLiveY } from '../lib/sheet-drag';
import { Icon } from '../ui/Icon';
import { BellAvatar, BellModule } from './BellCards';
import { BellTicket } from './BellTicket';
import { BellViewSwitch } from './BellViewSwitch';
import {
  CARD_COMMIT_PX,
  FULL_CLOSE_PX,
  KIND_WORDS,
  agoLong,
  buildFocusQueue,
  buttonWordFor,
  cardSwipeCommit,
  focusCounter,
  focusIsDone,
  focusReducer,
  focusSegments,
  focusSummary,
  moreAfter,
} from './bell-briefing';
import { detailLine } from './bell-detail';
import { headlineFor, previewFor, senderFor, wordsFor } from './bell-preview';
import { useChClock } from '../lib/use-clock';
import { ago, notificationKey } from './notification-stacks';
import { otherTeamOf } from './notification-team';

/**
 * The bell's Focus view (docs/clubhouse/notifications SPEC 3, owner 2026-12-13): one card at a time, oldest first. Swipe
 * left (or Mark read) clears it, swipe right (or Keep until tomorrow) keeps it until 6:00 AM, More or a tap on the card
 * grows it into the full view (SPEC 3a), and the kind's button opens it. The run is a snapshot taken as the view opens;
 * Bell.tsx owns the writes (clearItems, openItem) and Keep until tomorrow's store (BellSheet).
 *
 * Motion (MOTION.md, on the kit's beats): a drag follows the finger 1:1 and tilts up to 4°; past 110px the wash turns solid
 * and says what a release does, with a tick; a commit holds the stamp for the press beat and flies out over the release
 * beat on ease-out; the next card rises from the deck's first edge over the base beat. Reduce Motion fades in place over
 * the quick beat and Animations off is instant; the swipe itself still works, being input.
 */

const TILT_DEG = 4;
const TILT_AT_PX = 160;
const FLY_DEG = 14;

type Leave = 'read' | 'keep';

export function BellFocus({
  items,
  kept,
  olderUnread = 0,
  activeTeamId,
  onBack,
  onOpen,
  onRead,
  onKeep,
  glass = false,
  open = true,
}: {
  items: readonly UnifiedNotificationItem[];
  kept: ReadonlySet<string>;
  /** Unread the badge counts past this list (CH-1307): the end of the cards never says all clear over them. */
  olderUnread?: number;
  activeTeamId: string | null;
  onBack: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onRead: (item: UnifiedNotificationItem) => void;
  onKeep: (item: UnifiedNotificationItem) => void;
  /**
   * Whether the panel is open. A close cancels the headline's pending focus: an Esc in the frame after the panel opens
   * would otherwise move focus from the Bell into the panel on its way out, and onto the body once it is gone.
   */
  open?: boolean;
  /**
   * The desktop glass Bell (top bar package part D): the head carries the One at a time / All
   * switch, the swipe hint gives way to the key legend, and the keys work: left clears, right keeps until tomorrow,
   * Space opens More, Enter opens the item.
   */
  glass?: boolean;
}) {
  const clock = useChClock();
  const [state, dispatch] = useReducer(focusReducer, undefined, () => buildFocusQueue(items, kept));
  const byKey = useMemo(() => new Map(items.map((i) => [notificationKey(i), i])), [items]);
  const current = state.queue[0] ? byKey.get(state.queue[0]) : undefined;
  const done = focusIsDone(state) || !current;
  const mode = useChMotionMode();
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);
  const [full, setFull] = useState(false);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  // The card's own leave (its stamp and fly-out), so a key sends it the way a swipe or a button does.
  const leaveRef = useRef<((how: Leave) => void) | null>(null);

  // A read the server did not keep comes back unread (Bell.tsx writeRead): the card goes back at the end of the queue.
  useEffect(() => {
    for (const k of state.read) {
      const it = byKey.get(k);
      if (it && isUnread(it)) dispatch({ type: 'readFailed', key: k });
    }
  }, [byKey, state.read]);

  // Focus follows the run: the card's headline, then "Back to the list" at the end (SPEC 9).
  const currentKey = current ? notificationKey(current) : null;
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => (done ? backRef.current : titleRef.current)?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [currentKey, done, open]);

  const handle = useCallback(
    (item: UnifiedNotificationItem, how: Leave) => {
      const key = notificationKey(item);
      dispatch({ type: how === 'read' ? 'read' : 'keep', key });
      if (how === 'read') onRead(item);
      else onKeep(item);
    },
    [onRead, onKeep],
  );

  // The glass Bell's keys (SPEC, part D): only while focus is in the panel and on no control of its own, so Enter and
  // Space on a button still press it and the view switch keeps its arrows.
  useEffect(() => {
    if (!glass || done || full || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target instanceof Element ? e.target : null;
      const panel = hostRef.current?.closest('[role="dialog"]');
      if (!t || !panel?.contains(t)) return;
      if (t.closest('input, textarea, select, [contenteditable="true"], [role="radiogroup"], [role="tablist"]')) return;
      const onControl = !!t.closest('button, a[href]');
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        leaveRef.current?.('read');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        leaveRef.current?.('keep');
      } else if (e.key === ' ' && !onControl) {
        e.preventDefault();
        setFull(true);
      } else if (e.key === 'Enter' && !onControl) {
        e.preventDefault();
        onOpen(current);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [glass, done, full, current, onOpen]);

  const segs = focusSegments(state);
  const first = state.queue.length === state.run.length;
  const rest = state.queue.slice(1).map((k) => byKey.get(k)).filter((i): i is UnifiedNotificationItem => !!i);

  return (
    <section ref={hostRef} className="ch-bf" aria-label="Go through notifications" data-motion={mode}>
      {glass ? (
        <div className="ch-bf__top ch-gl-bhead">
          <h2>Notifications</h2>
          <b className="ch-bf__count ch-num" aria-live="polite">
            {focusCounter(state)}
          </b>
          <span className="ch-bf__sp" />
          <BellViewSwitch view="focus" canFocus onPick={(v) => v === 'list' && onBack()} />
        </div>
      ) : (
        <div className="ch-bf__top">
          <button data-ctl="CTL-P001-069" type="button" className="ch-bf__back" onClick={onBack}>
            <Icon icon={ChevronLeft} size={22} />
            All
          </button>
          <b className="ch-bf__count ch-num" aria-live="polite">
            {focusCounter(state)}
          </b>
          <span className="ch-bf__sp" />
        </div>
      )}
      <div className="ch-bf__segs" role="progressbar" aria-valuemin={0} aria-valuemax={state.run.length} aria-valuenow={state.read.length + state.kept.length} aria-label={`${state.read.length + state.kept.length} of ${state.run.length} handled`}>
        {segs.map((s, i) => (
          <i key={state.run[i]} data-state={s} />
        ))}
      </div>

      {done ? (
        <FocusDone segs={segs} state={state} olderUnread={olderUnread} backRef={backRef} onBack={onBack} />
      ) : (
        <>
          <div className="ch-bf__mid">
            <div className="ch-bf__deck">
              {rest.length > 1 && <span className="ch-bf__peek" data-step="2" aria-hidden="true" />}
              {rest.length > 0 && <span className="ch-bf__peek" data-step="1" aria-hidden="true" />}
              <FocusCard
                key={currentKey}
                item={current}
                activeTeamId={activeTeamId}
                mode={mode}
                hidden={full}
                rise={!first}
                titleRef={titleRef}
                moreRef={moreRef}
                leaveRef={leaveRef}
                onMore={() => setFull(true)}
                onOpen={onOpen}
                onLeave={handle}
              />
            </div>
            {first && !glass && <p className="ch-bf__hint">Swipe left to clear, right to keep for tomorrow</p>}
            {glass && (
              <p className="ch-gl-bkeys">
                <span className="ch-sr-only">Keys: Left arrow clears, Right arrow keeps it until tomorrow, Space shows more, Enter opens it.</span>
                <span className="ch-gl-bkeys__k" aria-hidden="true">
                  <kbd className="ch-gl-kbd">
                    <Icon icon={ChevronLeft} size={12} />
                  </kbd>
                  Clear
                </span>
                <span className="ch-gl-bkeys__k" aria-hidden="true">
                  <kbd className="ch-gl-kbd">
                    <Icon icon={ChevronRight} size={12} />
                  </kbd>
                  Tomorrow
                </span>
                <span className="ch-gl-bkeys__k" aria-hidden="true">
                  <kbd className="ch-gl-kbd">Space</kbd>
                  More
                </span>
                <span className="ch-gl-bkeys__k" aria-hidden="true">
                  <kbd className="ch-gl-kbd">
                    <Icon icon={CornerDownLeft} size={12} />
                  </kbd>
                  Open
                </span>
              </p>
            )}
            {rest.length > 0 && (
              <div className="ch-bf__next" aria-label="Up next" role="group">
                <h4>Up next</h4>
                {rest.map((it) => {
                  const p = previewFor(it);
                  const sender = senderFor(it, KIND_WORDS[it.category].label);
                  // A person leads with their name; a kind says nothing new, so there the news itself leads and the fact that
                  // settles it follows.
                  const headline = headlineFor(it, p);
                  const fact = (it.detail && detailLine(it.detail, clock)) || wordsFor(it, p);
                  const byPerson = sender.kind === 'person';
                  // "Pat Sample accepted" under Pat Sample's name is "Accepted", and then to what.
                  const words = p.t === 'plain' ? wordsFor(it, p) : null;
                  const did = words?.startsWith(`${sender.name} `) ? words.slice(sender.name.length + 1) : null;
                  return (
                    <div key={notificationKey(it)} className="ch-bf__nrow">
                      <BellAvatar sender={sender} kind={it.category} size={28} />
                      <span className="ch-bf__nrow-t">
                        <b>{byPerson ? sender.name : headline}</b>
                        <span>{byPerson ? (did && did.length < 16 ? `${did[0]!.toUpperCase()}${did.slice(1)} · ${headline}` : headline) : (fact ?? sender.name)}</span>
                      </span>
                      <time className="ch-num" dateTime={it.created_at}>
                        {ago(it.created_at)}
                      </time>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="ch-bf__bot">
            <button data-ctl="CTL-P001-070" type="button" className="ch-bf__keep" onClick={() => current && handle(current, 'keep')}>
              <Icon icon={Clock} size={17} />
              Keep until tomorrow
            </button>
            <span className="ch-bf__after">{moreAfter(state)}</span>
          </div>
          {full && current && (
            <FullView
              item={current}
              activeTeamId={activeTeamId}
              mode={mode}
              host={hostRef}
              onClosed={() => {
                setFull(false);
                requestAnimationFrame(() => moreRef.current?.focus({ preventScroll: true }));
              }}
              onOpen={onOpen}
              onAct={(how) => {
                setFull(false);
                handle(current, how);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

function FocusCard({
  item,
  activeTeamId,
  mode,
  hidden,
  rise,
  titleRef,
  moreRef,
  leaveRef,
  onMore,
  onOpen,
  onLeave,
}: {
  item: UnifiedNotificationItem;
  activeTeamId: string | null;
  mode: ReturnType<typeof useChMotionMode>;
  hidden: boolean;
  rise: boolean;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  moreRef: React.RefObject<HTMLButtonElement | null>;
  leaveRef?: React.RefObject<((how: Leave) => void) | null>;
  onMore: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onLeave: (item: UnifiedNotificationItem, how: Leave) => void;
}) {
  const card = useRef<HTMLElement | null>(null);
  const wash = useRef<HTMLSpanElement | null>(null);
  const moved = useRef(false);
  const leaving = useRef(false);
  const [armed, setArmed] = useState<Leave | null>(null);
  const kind = KIND_WORDS[item.category];
  const p = previewFor(item);
  const sender = senderFor(item, kind.label);
  const word = buttonWordFor(item);
  const meta = wordsFor(item, p);
  const headline = headlineFor(item, p);
  const other = otherTeamOf(item, activeTeamId);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  // A tap on the card, not on one of its buttons and not the end of a drag, opens the full view (SPEC 3: "More, or tap the
  // card"). A native listener: the card is an article, and More is its keyboard and VoiceOver way in.
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const tap = (e: MouseEvent) => {
      if (moved.current || leaving.current || (e.target as Element).closest('button')) return;
      onMore();
    };
    el.addEventListener('click', tap);
    return () => el.removeEventListener('click', tap);
  }, [onMore]);
  // The next card rises from the deck's first edge over the base beat (MOTION: Next card); the first card arrives with
  // the sheet, so it stands still.
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || !rise || mode !== 'full') return;
    el.dataset.rise = '';
    const id = requestAnimationFrame(() => requestAnimationFrame(() => delete el.dataset.rise));
    return () => cancelAnimationFrame(id);
  }, [rise, mode]);

  /** The card leaves the way it was sent, then the run moves on (MOTION: stamp held over press, fly-out over release). */
  const leave = useCallback(
    (how: Leave, from = 0) => {
      if (leaving.current) return;
      leaving.current = true;
      const el = card.current;
      setArmed(how);
      if (wash.current) {
        wash.current.dataset.dir = how;
        wash.current.style.opacity = '1';
      }
      if (!el || mode === 'off') return onLeave(item, how);
      if (mode === 'fade') {
        el.dataset.leave = 'fade';
        timers.current.push(window.setTimeout(() => onLeave(item, how), CH_DUR_MS.fade));
        return;
      }
      const dir = how === 'read' ? -1 : 1;
      const width = el.offsetWidth || 360;
      el.style.transform = `translateX(${from}px) rotate(${(from / TILT_AT_PX) * TILT_DEG}deg)`;
      timers.current.push(
        window.setTimeout(() => {
          el.dataset.leave = 'fly';
          el.style.transform = `translateX(${dir * (width + 60)}px) rotate(${dir * FLY_DEG}deg)`;
        }, CH_DUR_MS.press),
        window.setTimeout(() => onLeave(item, how), CH_DUR_MS.press + CH_DUR_MS.release),
      );
    },
    [item, mode, onLeave],
  );
  useEffect(() => {
    if (!leaveRef) return;
    leaveRef.current = (how) => leave(how);
    return () => {
      leaveRef.current = null;
    };
  }, [leaveRef, leave]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (leaving.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if ((e.target as Element).closest('button')) return;
    const el = e.currentTarget;
    const id = e.pointerId;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let lock: 'x' | 'y' | null = null;
    // Where the card stood as the finger took it: on its way home from the last drag, it is held there, not put back at 0.
    let base = 0;
    let dx = 0;
    let v = 0;
    let last = x0;
    let lastT = performance.now();
    let armedNow: Leave | null = null;
    moved.current = false;
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const now = performance.now();
      v = 0.8 * ((ev.clientX - last) / Math.max(1, now - lastT)) + 0.2 * v;
      last = ev.clientX;
      lastT = now;
      const mx = ev.clientX - x0;
      if (!lock) {
        const dy = ev.clientY - y0;
        if (Math.abs(mx) < 6 && Math.abs(dy) < 6) return;
        lock = Math.abs(mx) > Math.abs(dy) ? 'x' : 'y';
        if (lock === 'y') return stop();
        moved.current = true;
        base = chLiveX(el);
        el.dataset.drag = '';
        try {
          el.setPointerCapture(id);
        } catch {
          // A pointer already gone.
        }
      }
      dx = base + mx;
      const tilt = mode === 'full' ? (Math.max(-TILT_AT_PX, Math.min(TILT_AT_PX, dx)) / TILT_AT_PX) * TILT_DEG : 0;
      el.style.transform = `translateX(${dx}px) rotate(${tilt}deg)`;
      const dir: Leave = dx < 0 ? 'read' : 'keep';
      const isArmed = Math.abs(dx) >= CARD_COMMIT_PX;
      if (wash.current) {
        wash.current.dataset.dir = dir;
        wash.current.style.opacity = String(isArmed ? 1 : Math.min(0.5, (Math.abs(dx) / CARD_COMMIT_PX) * 0.5));
      }
      const nextArmed = isArmed ? dir : null;
      if (nextArmed !== armedNow) {
        armedNow = nextArmed;
        if (nextArmed) haptic('threshold'); // a commit threshold crossed, not a value changing
        setArmed(nextArmed);
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      delete el.dataset.drag;
      if (lock !== 'x') return;
      window.setTimeout(() => {
        moved.current = false;
      }, 0);
      const how = ev.type === 'pointerup' ? cardSwipeCommit(dx, v * 1000) : null;
      if (how) return leave(how, dx);
      setArmed(null);
      el.style.transform = '';
      if (wash.current) wash.current.style.opacity = '0';
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <article data-ctl="CTL-P001-071"
      ref={card}
      className="ch-bf-card"
      data-hidden={hidden || undefined}
      data-motion={mode}
      aria-labelledby={`bf-h-${item.id}`}
      onPointerDown={onPointerDown}
    >
      <span ref={wash} className="ch-bf-card__wash" aria-hidden="true">
        <b data-on={armed === 'read' || undefined} data-side="read">
          <Icon icon={Check} size={26} />
          Mark read
        </b>
        <b data-on={armed === 'keep' || undefined} data-side="keep">
          <Icon icon={Clock} size={26} />
          Until tomorrow
        </b>
      </span>
      <div className="ch-bf-card__who">
        <BellAvatar sender={sender} kind={item.category} size={40} />
        <span className="ch-bf-who">
          <b>{sender.name}</b>
          <span>
            {sender.name === kind.label ? agoLong(item.created_at) : `${kind.label} · ${agoLong(item.created_at)}`}
          </span>
        </span>
      </div>
      {other && <span className="ch-bf-team">{other.name}</span>}
      {/* The headline is the card's name; a person's message stands as its own headline (prototype). */}
      <h3 ref={titleRef} id={`bf-h-${item.id}`} tabIndex={-1} className="ch-bf-card__hl" data-quiet={p.t === 'message' || undefined}>
        {headline}
      </h3>
      {meta && meta !== headline && <p className="ch-bf-card__meta">{meta}</p>}
      {item.detail && <BellTicket detail={item.detail} />}
      <div className="ch-bf-card__acts">
        <button data-ctl="CTL-P001-072" ref={moreRef} type="button" className="ch-bf-btn ch-bf-btn--quiet" aria-haspopup="dialog" onClick={onMore}>
          More
          <Icon icon={ChevronDown} size={18} />
        </button>
        {word ? (
          <button data-ctl="CTL-P001-073" type="button" className="ch-bf-btn ch-bf-btn--primary" onClick={() => onOpen(item)}>
            {word}
          </button>
        ) : (
          <button data-ctl="CTL-P001-074" type="button" className="ch-bf-btn ch-bf-btn--primary" onClick={() => leave('read')}>
            Mark read
          </button>
        )}
      </div>
      {/* Every swipe has a button (SPEC 3, AX-4): Mark read for VoiceOver, Switch Control and the keyboard. */}
      {word && (
        <button data-ctl="CTL-P001-075" type="button" className="ch-sr-only ch-sr-only--focusable" onClick={() => leave('read')}>
          Mark read
        </button>
      )}
    </article>
  );
}

/**
 * More: the card grows down into the full view in place (SPEC 3a): its top and sides stay put and its foot comes down to
 * fit, over the reveal beat on the iOS curve, the sheet dimming behind it; it shrinks back over the release beat. It drags
 * down from its grabber or head, or from its body once scrolled to the top, and closes past 120pt or on a downward throw.
 */
function FullView({
  item,
  activeTeamId,
  mode,
  host,
  onClosed,
  onOpen,
  onAct,
}: {
  item: UnifiedNotificationItem;
  activeTeamId: string | null;
  mode: ReturnType<typeof useChMotionMode>;
  host: React.RefObject<HTMLElement | null>;
  onClosed: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onAct: (how: Leave) => void;
}) {
  const kind = KIND_WORDS[item.category];
  const p = previewFor(item);
  const sender = senderFor(item, kind.label);
  const word = buttonWordFor(item);
  const other = otherTeamOf(item, activeTeamId);
  const headline = headlineFor(item, p);
  const panel = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement | null>(null);
  const [top, setTop] = useState<number | null>(null);
  const [cardH, setCardH] = useState(0);
  const [phase, setPhase] = useState<'in' | 'open' | 'out'>('in');
  const after = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const card = host.current?.querySelector<HTMLElement>('.ch-bf-card');
    const h = host.current;
    if (!card || !h) return;
    setTop(card.getBoundingClientRect().top - h.getBoundingClientRect().top);
    setCardH(card.offsetHeight);
  }, [host]);
  useEffect(() => {
    if (top === null) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setPhase('open')));
    const f = window.setTimeout(() => closeBtn.current?.focus({ preventScroll: true }), mode === 'full' ? CH_DUR_MS.base : 0);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(f);
    };
  }, [top, mode]);

  const close = useCallback(
    (then?: () => void) => {
      after.current = then ?? null;
      setPhase('out');
      const el = panel.current;
      if (el) el.style.transform = '';
      const finish = () => {
        onClosed();
        after.current?.();
      };
      if (mode === 'off') finish();
      else window.setTimeout(finish, mode === 'fade' ? CH_DUR_MS.fade : CH_DUR_MS.release);
    },
    [mode, onClosed],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [close]);

  /** The drag down (SPEC 3a): from the grabber or head, or the body once it is at its top. */
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== 'open' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target as Element;
    if (t.closest('button')) return;
    const inBody = !!t.closest('.ch-bf-x__body');
    if (inBody && (body.current?.scrollTop ?? 0) > 0) return;
    const el = panel.current;
    if (!el) return;
    const id = e.pointerId;
    const y0 = e.clientY;
    const x0 = e.clientX;
    // Where the view stood as the finger took it (sliding back up from the last drag), so the drag goes on from there.
    let base = 0;
    let dy = 0;
    let v = 0;
    let lastY = y0;
    let lastT = performance.now();
    let lock: 'y' | 'no' | null = null;
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const now = performance.now();
      v = 0.8 * ((ev.clientY - lastY) / Math.max(1, now - lastT)) + 0.2 * v;
      lastY = ev.clientY;
      lastT = now;
      if (!lock) {
        if (Math.abs(ev.clientY - y0) < 6 && Math.abs(ev.clientX - x0) < 6) return;
        lock = ev.clientY - y0 > Math.abs(ev.clientX - x0) ? 'y' : 'no';
        if (lock === 'no') return stop();
        base = chLiveY(el);
        el.dataset.drag = '';
        try {
          el.setPointerCapture(id);
        } catch {
          // A pointer already gone.
        }
      }
      if (ev.cancelable) ev.preventDefault();
      dy = Math.max(0, base + ev.clientY - y0);
      el.style.transform = `translateY(${dy}px) scale(${1 - Math.min(dy, 400) / 2400})`;
      el.parentElement?.style.setProperty('--ch-bf-x-scrim', String(Math.max(0, 1 - dy / 300)));
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      delete el.dataset.drag;
      el.parentElement?.style.removeProperty('--ch-bf-x-scrim');
      if (lock !== 'y') return;
      if (ev.type === 'pointerup' && (dy > FULL_CLOSE_PX || v * 1000 > 650)) close();
      else el.style.transform = '';
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  if (top === null) return null;
  return (
    <div className="ch-bf-x" data-phase={phase} data-motion={mode}>
      {/* The dimmed sheet closes it; the keyboard has Esc and Close. */}
      <div data-ctl="CTL-P001-076" className="ch-bf-x__scrim" aria-hidden="true" onClick={() => close()} />
      <div data-ctl="CTL-P001-077"
        ref={panel}
        className="ch-bf-x__panel"
        role="dialog"
        aria-modal="true"
        aria-label={`${sender.name}. ${headline}`}
        style={{ top, ['--ch-bf-x-top' as string]: `${top}px`, ['--ch-bf-x-card' as string]: `${cardH}px` }}
        onPointerDown={onPointerDown}
      >
        <div className="ch-bf-x__pull" aria-hidden="true">
          <span className="ch-grab" />
        </div>
        <div className="ch-bf-x__head">
          <BellAvatar sender={sender} kind={item.category} size={40} />
          <span className="ch-bf-who">
            <b>{sender.name}</b>
            <span>
              {sender.name === kind.label ? agoLong(item.created_at) : `${kind.label} · ${agoLong(item.created_at)}`}
            </span>
          </span>
          <button data-ctl="CTL-P001-078" ref={closeBtn} type="button" className="ch-bf-x__close" aria-label="Close" onClick={() => close()}>
            <Icon icon={X} size={16} />
          </button>
        </div>
        <div ref={body} className="ch-bf-x__body">
          {other && <span className="ch-bf-team">{other.name}</span>}
          {p.t !== 'message' && <p className="ch-bf-x__hl">{headline}</p>}
          <BellModule preview={p} body={wordsFor(item, p)} />
          {item.detail && <BellTicket detail={item.detail} />}
          {p.t !== 'plain' && p.t !== 'message' && item.body && <p className="ch-bf-xbody">{item.body}</p>}
        </div>
        <div className="ch-bf-x__foot">
          {word && (
            <button data-ctl="CTL-P001-079" type="button" className="ch-bf-btn ch-bf-btn--primary ch-bf-btn--wide" onClick={() => onOpen(item)}>
              {word}
            </button>
          )}
          <span className="ch-bf-x__two">
            <button data-ctl="CTL-P001-080" type="button" className="ch-bf-btn ch-bf-btn--quiet" onClick={() => close(() => onAct('read'))}>
              <Icon icon={Check} size={16} />
              Mark read
            </button>
            <button data-ctl="CTL-P001-081" type="button" className="ch-bf-btn ch-bf-btn--quiet" onClick={() => close(() => onAct('keep'))}>
              <Icon icon={Clock} size={16} />
              Tomorrow
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/** The end of the run: a ring of what was done (green read, gold kept) around a check, and the way back (SPEC 3). */
function FocusDone({
  segs,
  state,
  olderUnread,
  backRef,
  onBack,
}: {
  segs: ReturnType<typeof focusSegments>;
  state: Parameters<typeof focusSummary>[0];
  olderUnread: number;
  backRef: React.RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}) {
  const { title, line } = focusSummary(state, olderUnread);
  const n = Math.max(1, segs.length);
  const r = 52;
  const c = 2 * Math.PI * r;
  const gap = n > 1 ? 6 : 0;
  const len = c / n - gap;
  return (
    <div className="ch-bf-done">
      <span className="ch-bf-done__ring" aria-hidden="true">
        <svg viewBox="0 0 120 120" width="120" height="120">
          {segs.map((s, i) => (
            <circle key={i} cx="60" cy="60" r={r} data-state={s} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-(i * (c / n))} transform="rotate(-90 60 60)" />
          ))}
        </svg>
        <span className="ch-bf-done__mk">
          <Icon icon={Check} size={34} />
        </span>
      </span>
      <h3>{title}</h3>
      {line && <p className="ch-bf-done__line ch-num">{line}</p>}
      {olderUnread > 0 && (
        <p className="ch-bf-done__sub" data-ch-code="CH-1307">
          {olderUnread} older unread {olderUnread === 1 ? 'is' : 'are'} still waiting. The list can show {olderUnread === 1 ? 'it' : 'them'}.
        </p>
      )}
      {(olderUnread === 0 || state.kept.length > 0) && <p className="ch-bf-done__sub">{state.kept.length ? 'Kept items come back at 6:00 AM.' : 'Nothing else needs you right now.'}</p>}
      <button data-ctl="CTL-P001-082" ref={backRef} type="button" className="ch-bf-btn ch-bf-btn--quiet" onClick={onBack}>
        Back to the list
      </button>
    </div>
  );
}
