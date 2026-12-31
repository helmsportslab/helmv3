'use client';

/**
 * P-4 4.4, the desktop Month. Each day is a gridcell holding its day button (the numeral, which opens the day) and one
 * button per event shown, so chips can be dragged and cells take drops without nesting buttons. A run over several days
 * draws once per week row as a ribbon across its cells (squared where the week breaks, a chevron on a cut end).
 *
 * A coach drags a chip to another day and it keeps its time; a ribbon keeps its length and times. dnd-kit runs the
 * gesture (pointer 5px, touch hold 450ms, keyboard), with its own auto-scroll off (P-4 changelog: it writes scrollTop
 * behind Lenis). The overlay lifts the chip at 1.02 with no tilt; the pill says "Fri 17 · 8:42 AM". It is drawn in the
 * page root: the view's slide is a transform, and a fixed box inside one is placed from it, not the window. The grid is a
 * roving tab stop: arrows move between days, the focused day's chips take Tab, and dnd-kit's arrows stay inside it.
 */
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { haptic } from '../../lib/haptics';
import { chSpringCurve, CH_DUR, CH_EASE } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { chSupportsLinear } from '../../lib/sheet-drag';
import { useChClock } from '../../lib/use-clock';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import type { PeekLift } from '../../ui/Peek';
import { barSpan, daysBetween, draggable, isBar, laneBars, moveSpan, type ChBarTarget, type ChLaneBar, type ChMoveTarget } from './drag-model';
import { addDays, dayNum, dowOf, fmtHour, isMajor, monthCells, monthName, TYPE_LABEL, type ChCalEvent, type ChCalPerson } from './model';
import { EventPeek } from './peek';
import { TYPE_ICON } from './type-icon';
import { markGlyph, useRowMark } from './change-note';
import { roundLabel, RoundTitle } from './round-label';
import type { ChDragKind } from './use-time-drag';

/**
 * "Qualifier · Pinehurst No. 2" is "Pinehurst No. 2" where the outline and the glyph already say qualifier and the space
 * is one narrow column. The spoken name keeps the type.
 */
export function lead(e: Pick<ChCalEvent, 'title' | 'type'>): string {
  const kind = `${TYPE_LABEL[e.type]} · `;
  return e.title.startsWith(kind) ? e.title.slice(kind.length) : e.title;
}
/** The dot between two facts stays with the first, so a line never starts with it. A round's own number is read off the end of
    its stored title, so its dot is left as it is. */
export const dot = (t: string) => t.replace(/ · (?!R\d+$)/g, '\u00a0· ');
const drawnName = (e: ChCalEvent) => (e.round ? lead(e) : dot(lead(e)));
/** The type `lead` took off, for the hidden words. */
const kindSaid = (e: ChCalEvent) => (lead(e) === e.title ? '' : `, ${TYPE_LABEL[e.type]}`);

const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const longDay = (d: string) => `${DOW_LONG[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${monthName(d)} ${dayNum(d)}`;
const LANE_PX = 24;
/** A one-day ribbon's name longer than this takes two lines. */
const LONG_NAME = 13;
/** What a day holds under its numeral: its ribbons, its events and "N more". */
const DAY_ROWS = 3;
const NO_PEOPLE = new Map<string, ChCalPerson>();
/** On touch a hold picks the event up, so its peek card stays out of the way. */
const HOLD_LIFTS: PeekLift = { lift: () => true, drag: () => {}, settle: () => {} };

/** CH-6806: what the month says while a chip is carried by keyboard or pointer. */
export function monthAnnouncements(clock: ReturnType<typeof useChClock>): Announcements {
  const ev = (a: { data: { current?: unknown } }) => (a.data.current as { e: ChCalEvent }).e;
  const timeOf = (e: ChCalEvent) => (e.allDay || e.start == null ? '' : ` at ${fmtHour(e.start, true, clock)}`);
  return {
    onDragStart: ({ active: a }) => `Picked up ${ev(a).title}, ${longDay(ev(a).date)}. Arrow keys choose a day, Space drops, Escape cancels.`,
    onDragOver: ({ over: o }) => (o ? `Over ${longDay(String(o.id))}.` : undefined),
    onDragEnd: ({ active: a, over: o }) => (o ? `${ev(a).title} moved to ${longDay(String(o.id))}${timeOf(ev(a))}.` : `Move cancelled. ${ev(a).title} stays on ${longDay(ev(a).date)}.`),
    onDragCancel: ({ active: a }) => `Move cancelled. ${ev(a).title} stays on ${longDay(ev(a).date)}.`,
  };
}

type Now = { date: string };

export function DndMonth({
  anchor,
  events,
  now,
  selDate,
  onPick,
  onOpen,
  onMove,
  onBarMove,
  coach,
  people = NO_PEOPLE,
}: {
  anchor: string;
  events: ChCalEvent[];
  now: Now;
  selDate: string;
  onPick: (date: string) => void;
  /** Opens one event. Without it an event opens its day, by `onPick`. */
  onOpen?: (id: string, date: string) => void;
  onMove?: (e: ChCalEvent, to: ChMoveTarget, kind: ChDragKind) => void;
  onBarMove?: (e: ChCalEvent, to: ChBarTarget) => void;
  coach?: boolean;
  /** For the card a rest of the pointer or keyboard focus opens on an event (EventPeek), as the week's blocks have. */
  people?: Map<string, ChCalPerson>;
}) {
  const clock = useChClock();
  const reduced = useChReducedMotion();
  const cells = monthCells(anchor);
  const weeks = useMemo(() => Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7)), [cells]);
  const team = events.filter((e) => e.type !== 'class' && (e.type !== 'busy' || !!e.prospect));
  const rowMark = useRowMark();
  const [focusDate, setFocusDate] = useState(() => (cells.some((c) => c.date === selDate) ? selDate : cells.find((c) => !c.out)!.date));
  const grid = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState<{ e: ChCalEvent; ribbon: boolean } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** The day under the pointer when a ribbon was grabbed, so a drop moves it by the days the pointer went. */
  const grabDate = useRef<string | null>(null);
  const [root, setRoot] = useState<Element | null>(null);
  const follow = useFollow(grid, setFocusDate, events);
  const canDrag = (e: ChCalEvent) => !!coach && !!draggable(e, true);

  // dnd-kit numbers its contexts as they mount (DndDescribedBy-0, -1…), and the server's count and the browser's differ,
  // so every draggable's aria-describedby failed hydration on each load. React's id is the same on both.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 450, tolerance: 10 } }),
    // Space alone picks up: Enter opens the event, as it does everywhere else.
    useSensor(KeyboardSensor, { coordinateGetter: dayCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  );
  const announcements = monthAnnouncements(clock);
  const drop: DropAnimation | null = reduced
    ? null
    : (() => {
        const c = chSpringCurve('settle');
        return chSupportsLinear() ? { duration: c.ms, easing: c.linear } : { duration: CH_DUR.base * 1000, easing: `cubic-bezier(${CH_EASE.join(',')})` };
      })();

  const start = ({ active: a, activatorEvent }: DragStartEvent) => {
    const d = a.data.current as { e: ChCalEvent; ribbon: boolean };
    // Picked up: `lift`. Each day crossed ticks (onDragOver); a drop on a new day snaps into it (`snap`).
    haptic('lift');
    setRoot(grid.current?.closest('.ch-root') ?? null);
    setActive(d);
    // By keyboard a run is held by the day under its middle: the first day it is over (onDragOver).
    if (activatorEvent.type === 'keydown') grabDate.current = null;
    else if (!d.ribbon || !grabDate.current) grabDate.current = d.e.date;
  };
  const end = ({ active: a, over: o, activatorEvent }: DragEndEvent) => {
    setActive(null);
    setOver(null);
    const d = a.data.current as { e: ChCalEvent; ribbon: boolean };
    const target = o ? String(o.id) : null;
    const from = grabDate.current ?? d.e.date;
    grabDate.current = null;
    if (!target || target === from) return;
    haptic('snap');
    const days = daysBetween(from, target);
    if (activatorEvent.type === 'keydown') follow(d.e.id, target);
    if (isBar(d.e)) onBarMove?.(d.e, moveSpan(barSpan(d.e), days));
    else if (d.e.start != null && d.e.end != null) onMove?.(d.e, { date: addDays(d.e.date, days), start: d.e.start, end: d.e.end }, 'move');
  };

  const openEvent = (e: ChCalEvent, date: string) => (onOpen ? onOpen(e.id, date) : onPick(date));
  const openRun = (r: ChLaneBar, dates: string[]) => openEvent(r.e, r.span.from < dates[0]! ? dates[0]! : r.span.from);
  const nudge = (e: ChCalEvent, days: number) => {
    if (e.start == null || e.end == null) return;
    const to = addDays(e.date, days);
    follow(e.id, to);
    onMove?.(e, { date: to, start: e.start, end: e.end }, 'move');
  };

  /** Arrows between days on the grid's one tab stop; Enter opens the day. Alt with the arrows moves a chip a day. */
  const gridKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    const t = ev.target as HTMLElement;
    if (!t.classList.contains('ch-mo__n')) return;
    const step = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowUp' ? -7 : ev.key === 'ArrowDown' ? 7 : 0;
    if (!step) return;
    const next = addDays(focusDate, step);
    if (!cells.some((c) => c.date === next)) return;
    ev.preventDefault();
    setFocusDate(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-date="${next}"] .ch-mo__n`)?.focus());
  };

  const body = (
    <div className="ch-mo ch-cal-surface">
      <div className="ch-mo__dow" aria-hidden="true">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="ch-mo__grid" role="grid" tabIndex={-1} aria-label={`${monthName(anchor)} ${anchor.slice(0, 4)}`} ref={grid} onKeyDown={gridKey}>
        {weeks.map((week) => {
          const dates = week.map((c) => c.date);
          const ribbons = laneBars(team, dates);
          const tall = ribbons.some((r) => r.c0 === r.c1 && lead(r.e).length > LONG_NAME);
          return (
            <div key={dates[0]} className={'ch-mo__week' + (tall ? ' is-tall' : '')} role="row">
              {week.map(({ date, out }, ci) => {
                const evs = team.filter((e) => e.date === date && !isBar(e)).sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
                const spanned = team.filter((e) => e.date === date && isBar(e)).length;
                // Only the days a ribbon crosses give it room.
                const lanes = Math.max(0, ...ribbons.filter((r) => r.c0 <= ci && ci <= r.c1).map((r) => r.row + 1));
                const fits = Math.max(1, DAY_ROWS - lanes);
                const shown = evs.length > fits ? evs.slice(0, Math.max(1, fits - 1)) : evs;
                const hidden = evs.length - shown.length;
                // P-14: a changed event wears a small glyph after its title (month cells are too small to read a struck value).
                const changed = evs.filter((e) => rowMark(e)).length;
                return (
                  <Cell key={date} date={date} over={over === date} drop={!!active}>
                    <div
                      className={'ch-mo__cell' + (out ? ' is-out' : '') + (date === now.date ? ' is-today' : !out && date < now.date ? ' is-past' : '') + (date === selDate ? ' is-sel' : '') + (over === date ? ' is-target' : '')}
                      style={lanes ? ({ ['--ch-mo-lanes' as string]: lanes } as React.CSSProperties) : undefined}
                    >
                      <button data-ctl="CTL-P006-146"
                        type="button"
                        data-print-visible
                        className="ch-mo__n"
                        tabIndex={date === focusDate ? 0 : -1}
                        aria-label={`${dowOf(date)}, ${monthName(date)} ${dayNum(date)}${date === now.date ? ', today' : ''}: ${evs.length + spanned ? plural(evs.length + spanned, 'event') : 'no events'}${changed ? `, ${changed} changed` : ''}`}
                        aria-pressed={date === selDate}
                        onFocus={() => setFocusDate(date)}
                        onClick={() => {
                          haptic('select');
                          onPick(date);
                        }}
                      >
                        {dayNum(date)}
                      </button>
                      {/* While one event is carried no other peeks; the one in hand keeps its pointer-leave, so its own card goes. */}
                      {ribbons
                        .filter((r) => r.c0 === ci)
                        .map((r) => (
                          <EventPeek key={r.e.id} e={r.e} coach={!!coach} people={people} onOpen={() => openRun(r, dates)} lift={canDrag(r.e) ? HOLD_LIFTS : undefined} disabled={!!active && active.e.id !== r.e.id}>
                            <Ribbon r={r} tab={dates.includes(focusDate) && r.c0 <= dates.indexOf(focusDate) && dates.indexOf(focusDate) <= r.c1} canDrag={canDrag(r.e)} onPick={() => openRun(r, dates)} onGrab={(d) => (grabDate.current = d)} dates={dates} lifted={active?.e.id === r.e.id} />
                          </EventPeek>
                        ))}
                      <div className="ch-mo__evs">
                        {shown.map((e) => (
                          <EventPeek key={e.id} e={e} coach={!!coach} people={people} onOpen={() => openEvent(e, date)} lift={canDrag(e) ? HOLD_LIFTS : undefined} disabled={!!active && active.e.id !== e.id}>
                            <Chip e={e} tab={date === focusDate} canDrag={canDrag(e)} onPick={() => openEvent(e, date)} lifted={active?.e.id === e.id} onAltMove={(d) => nudge(e, d)} />
                          </EventPeek>
                        ))}
                        {hidden > 0 && (
                          <button
                            data-ctl="CTL-P006-211"
                            type="button"
                            data-print-visible
                            className="ch-mo__more"
                            tabIndex={date === focusDate ? 0 : -1}
                            onClick={() => {
                              haptic('select');
                              onPick(date);
                            }}
                          >
                            {`${hidden} more`}
                            <span className="ch-sr-only">{` on ${longDay(date)}`}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </Cell>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
  if (!coach) return body;
  const inHand = (
    <DragOverlay dropAnimation={drop}>
      {active && (
        <div className="ch-mo__lift" data-ch-code="CH-6806">
          <span className={'ch-mo__ev' + (isMajor(active.e.type) ? ` is-major is-${active.e.type}` : '')}>
            {isMajor(active.e.type) ? <Icon icon={TYPE_ICON[active.e.type]} size={11} /> : <i className={`ch-dot-${active.e.type}`} />}
            <span>{lead(active.e)}</span>
          </span>
          {over && (
            <span className="ch-dd-pill ch-num">
              <span>
                {dowOf(over)} {dayNum(over)}
                {active.e.allDay || active.e.start == null ? '' : ` · ${fmtHour(active.e.start, true, clock)}`}
              </span>
            </span>
          )}
        </div>
      )}
    </DragOverlay>
  );
  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      autoScroll={false}
      collisionDetection={dayCollision}
      accessibility={{ announcements, screenReaderInstructions: { draggable: 'Press Space to pick the event up. Arrow keys choose a day, Space drops it there, Escape cancels.' } }}
      onDragStart={start}
      onDragOver={({ over: o }) => {
        const d = o ? String(o.id) : null;
        grabDate.current ??= d;
        if (d && d !== over) haptic('select');
        setOver(d);
      }}
      onDragEnd={end}
      onDragCancel={() => {
        setActive(null);
        setOver(null);
        grabDate.current = null;
      }}
    >
      {body}
      {root ? createPortal(inHand, root) : inHand}
    </DndContext>
  );
}

/**
 * S2-18: an event moved from the keyboard keeps the focus on its new day. The button it left goes with its old cell, so
 * the focus falls to the page; this waits for the event's new one (a question may stand between), and leaves the focus
 * alone wherever else the person has taken it. An event folded into "N more" gives it to the day.
 */
function useFollow(grid: RefObject<HTMLDivElement | null>, setFocusDate: (d: string) => void, events: ChCalEvent[]) {
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const look = useRef<(() => void) | null>(null);
  useEffect(() => () => clearInterval(timer.current), []);
  // As the moved event is drawn, before the next key: held down, an Alt and arrow on the bare page is the browser's Back.
  useLayoutEffect(() => look.current?.(), [events]);
  return useCallback(
    (id: string, to: string) => {
      clearInterval(timer.current);
      let since = Date.now();
      look.current = () => {
        const at = document.activeElement;
        if (document.querySelector('dialog[open]') || at?.closest('[role="menu"], [role="dialog"]')) {
          since = Date.now();
          return;
        }
        const waited = Date.now() - since;
        if (waited > FOLLOW_MS) {
          clearInterval(timer.current);
          look.current = null;
        }
        if (at && at !== document.body) return;
        const ev = grid.current?.querySelector<HTMLElement>(`[data-ev-id="${CSS.escape(id)}"]`);
        const day = ev?.closest<HTMLElement>('[data-date]')?.dataset.date;
        const el = ev ?? (waited > FOLD_MS ? grid.current?.querySelector<HTMLElement>(`[data-date="${to}"] .ch-mo__n`) : null);
        if (!el) return;
        setFocusDate(day ?? to);
        el.focus({ preventScroll: true });
      };
      timer.current = setInterval(() => look.current?.(), 60);
    },
    [grid, setFocusDate],
  );
}
/** How long a moved event is waited for, and how long before the day stands in for one that is folded away. */
const FOLLOW_MS = 1500;
const FOLD_MS = 400;

/** The day under the pointer; by keyboard (no pointer), the cell nearest the moved chip. */
const dayCollision: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : closestCenter(args));

/** dnd-kit's arrows inside the month: a day left or right, a week up or down, onto the next cell's centre. */
const dayCoordinates: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  const step = event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : event.code === 'ArrowUp' ? -7 : event.code === 'ArrowDown' ? 7 : 0;
  if (!step) return undefined;
  event.preventDefault();
  const cur = context.over?.id ? String(context.over.id) : (context.active?.data.current as { e: ChCalEvent } | undefined)?.e.date;
  if (!cur) return currentCoordinates;
  const rect = context.droppableRects.get(addDays(cur, step));
  if (!rect) return currentCoordinates;
  const w = context.collisionRect?.width ?? 0;
  const h = context.collisionRect?.height ?? 0;
  return { x: rect.left + rect.width / 2 - w / 2, y: rect.top + rect.height / 2 - h / 2 };
};

function Cell({ date, children, over, drop }: { date: string; children: ReactNode; over: boolean; drop: boolean }) {
  const { setNodeRef } = useDroppable({ id: date });
  return (
    <div ref={setNodeRef} role="gridcell" data-date={date} className="ch-mo__gc" aria-selected={over && drop ? true : undefined}>
      {children}
    </div>
  );
}

function useMaybeDraggable(id: string, data: object, on: boolean) {
  const d = useDraggable({ id, data, disabled: !on });
  return on ? d : { ...d, attributes: {}, listeners: undefined };
}

/** A prospect's date has no peek card (EventPeek), so a name cut short is whole in its tooltip. */
const noCard = (e: ChCalEvent) => (e.type === 'busy' ? e.title : undefined);

function Chip({ e, tab, canDrag, onPick, lifted, onAltMove }: { e: ChCalEvent; tab: boolean; canDrag: boolean; onPick: () => void; lifted: boolean; onAltMove: (days: number) => void }) {
  const { setNodeRef, attributes, listeners } = useMaybeDraggable(`chip:${e.id}`, { e, ribbon: false }, canDrag);
  const mk = useRowMark()(e);
  const clock = useChClock();
  // The name has the row; its time is in the peek card and in the hidden words.
  return (
    <button data-ctl="CTL-P006-147"
      ref={setNodeRef}
      type="button"
      data-print-visible
      {...attributes}
      {...listeners}
      data-ev-id={e.id}
      title={noCard(e)}
      tabIndex={tab ? 0 : -1}
      aria-roledescription={canDrag ? 'draggable event' : undefined}
      className={'ch-mo__ev' + (isMajor(e.type) ? ` is-major is-${e.type}` : '') + (canDrag ? ' is-draggable' : '') + (lifted ? ' is-held' : '') + (e.cancelled ? ' is-cancelled' : '')}
      onKeyDown={(ev) => {
        if (canDrag && ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
          ev.preventDefault();
          ev.stopPropagation();
          onAltMove(ev.key === 'ArrowLeft' ? -1 : 1);
          return;
        }
        listeners?.onKeyDown?.(ev);
      }}
      onClick={() => {
        haptic('select');
        onPick();
      }}
    >
      {isMajor(e.type) ? <Icon icon={TYPE_ICON[e.type]} size={11} /> : <i className={`ch-dot-${e.type}`} />}
      <RoundTitle e={e} title={drawnName(e)} />
      {/* SWP-03 (WCAG 2.5.3 Label in Name): named by the title it shows, then these hidden words. An aria-label named it
          "Range and wedges, 3:30 PM" over "3:30" and "Range and wedges", which axe and Voice Control could not match. */}
      <span className="ch-sr-only">{`${kindSaid(e)}${roundLabel(e, e.title).spokenRound}${e.allDay || e.start == null ? '' : `, ${fmtHour(e.start, true, clock)}`}${e.cancelled ? ', cancelled' : ''}${mk?.aria ?? ''}`}</span>
      {mk && !e.cancelled && <Icon icon={markGlyph(mk.change)} size={10} className="ch-mo__chg" />}
    </button>
  );
}

function Ribbon({ r, tab, canDrag, onPick, onGrab, dates, lifted }: { r: ChLaneBar; tab: boolean; canDrag: boolean; onPick: () => void; onGrab: (date: string) => void; dates: string[]; lifted: boolean }) {
  const { setNodeRef, attributes, listeners } = useMaybeDraggable(`ribbon:${r.e.id}:${dates[0]}`, { e: r.e, ribbon: true }, canDrag);
  const n = r.c1 - r.c0 + 1;
  const { e, span } = r;
  return (
    <button data-ctl="CTL-P006-148"
      ref={setNodeRef}
      type="button"
      data-print-visible
      {...attributes}
      {...listeners}
      data-ev-id={e.id}
      title={noCard(e)}
      tabIndex={tab ? 0 : -1}
      aria-roledescription={canDrag ? 'draggable event' : undefined}
      className={`ch-mo__ribbon ch-ev--${e.type}${isMajor(e.type) ? ' is-major' : ''}${r.clipStart ? ' is-clip-start' : ''}${r.clipEnd ? ' is-clip-end' : ''}${canDrag ? ' is-draggable' : ''}${lifted ? ' is-held' : ''}`}
      style={{ ['--ch-mo-span' as string]: n, ['--ch-mo-lane' as string]: r.row } as React.CSSProperties}
      onPointerDownCapture={(ev) => {
        const box = ev.currentTarget.getBoundingClientRect();
        const i = box.width > 0 ? Math.min(n - 1, Math.max(0, Math.floor(((ev.clientX - box.left) / box.width) * n))) : 0;
        onGrab(dates[r.c0 + i]!);
      }}
      onClick={() => {
        haptic('select');
        onPick();
      }}
    >
      <Icon icon={TYPE_ICON[e.type]} size={11} />
      <RoundTitle e={e} title={drawnName(e)} />
      {/* SWP-03: named by the title it shows, then the days in hidden words. */}
      <span className="ch-sr-only">{`${kindSaid(e)}${roundLabel(e, e.title).spokenRound}, ${dowOf(span.from)} ${dayNum(span.from)} to ${dowOf(span.to)} ${dayNum(span.to)}${e.cancelled ? ', cancelled' : ''}`}</span>
    </button>
  );
}

export const MONTH_LANE_PX = LANE_PX;
