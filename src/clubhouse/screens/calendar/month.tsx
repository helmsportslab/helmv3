'use client';

import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type TableHTMLAttributes, type ThHTMLAttributes } from 'react';
import { DayButton as RdpDayButton, DayPicker, type ClassNames, type CustomComponents, type DayButtonProps, type DayProps, type Formatters, type WeekProps } from 'react-day-picker';
import { haptic } from '../../lib/haptics';
import { addMonths, dayNum, dowOf, isMajor, monthKey, monthName, type ChCalEvent } from './model';
import type { ChNow } from './views';
import { plural } from '../../lib/plural';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useTabSwipe } from '../../lib/tab-swipe';
import { Swap } from '../../ui/Swap';

/**
 * The phone's Month (board: Coach - Calendar - Mobile.html, m-cal.jsx) on react-day-picker: the library keeps the
 * weeks, today, the chosen day and the keyboard (the arrows walk the days and cross into the next month, Page Up and
 * Page Down turn a month, Home and End reach the week's ends), and Clubhouse draws every element. Dates stay the
 * Calendar's team-timezone calendar dates (YYYY-MM-DD): each crosses into a Date at local noon only to be laid out, and
 * comes back by its local fields, so the browser's zone never moves a day. Weeks start on Sunday, as `monthCells` does.
 */

const pad = (n: number) => String(n).padStart(2, '0');
/** A calendar date as a Date the grid can lay out: local noon, so no zone or DST edge moves it to another day. */
export const dateOfDay = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12);
};
/** Back to the calendar date, by the Date's local fields (never toISOString, which would read UTC). */
export const dayOfDate = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

interface ChDayMarks {
  n: number;
  major: boolean;
  /** The kinds of event the day holds, in DOT_ORDER (CAL-C69). */
  kinds: Set<DotKind>;
  /** A competition over several days: which part of it this day is. */
  run?: 'from' | 'mid' | 'to';
}
/** The dots a day may carry, in the order they are drawn: the week's own colors (`.ch-dot-*`), a qualifier with the
 * tournaments and an "Event" with the meetings, as the week's legend groups them. */
const DOT_ORDER = ['tournament', 'practice', 'meeting', 'travel', 'busy'] as const;
type DotKind = (typeof DOT_ORDER)[number];
const DOTS_MAX = 3;
const dotOf = (t: ChCalEvent['type']): DotKind => (isMajor(t) ? 'tournament' : t === 'practice' || t === 'travel' || t === 'busy' ? t : 'meeting');
/** The key counts what the month holds, one for a run of days. It stays while the grid over it turns; a month pulled by the finger brings its own. */
const KEY = [['tournament', 'Competition'], ['practice', 'Practice'], ['meeting', 'Meeting'], ['travel', 'Travel']] as const;
const Legend = ({ counts }: { counts?: Map<DotKind, number> }) => (
  <div className="ch-calm-month__lg ch-num" aria-hidden="true">
    {KEY.map(([kind, word]) => {
      const n = counts?.get(kind) ?? 0;
      return (
        <span key={kind} data-none={counts && !n ? '' : undefined}>
          <i className={`ch-dot-${kind}${kind === 'tournament' ? ' is-major' : ''}`} />
          {counts && (
            <>
              <b>{n}</b>{' '}
            </>
          )}
          {word}
        </span>
      );
    })}
  </div>
);
const Marks = createContext<Map<string, ChDayMarks>>(new Map());

const CLASSES: Partial<ClassNames> = {
  root: 'ch-calm-month__dp',
  months: 'ch-calm-month__ms',
  month: 'ch-calm-month__m',
  month_caption: 'ch-sr-only',
  caption_label: '',
  month_grid: 'ch-calm-month__grid',
  weekdays: 'ch-calm-month__h',
  weekday: '',
  weeks: 'ch-calm-month__g',
  week: 'ch-calm-month__w',
  day: 'ch-calm-month__d',
  day_button: 'ch-calm-month__c',
  today: '',
  selected: '',
  outside: '',
  focused: '',
  disabled: '',
  hidden: '',
};

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const FORMATTERS: Partial<Formatters> = { formatWeekdayName: (date) => WEEKDAY[date.getDay()]! };

/**
 * Clubhouse markup for the grid: one 7-column row per week under the weekdays' engraved rule, with the grid's ARIA
 * roles on plain elements (a table changed to a CSS grid loses its semantics in WebKit). Module scope, so each render
 * keeps the same components and the focused day keeps its focus.
 */
const COMPONENTS: Partial<CustomComponents> = {
  MonthGrid: ({ children, ...rest }: TableHTMLAttributes<HTMLTableElement>) => (
    <div {...(rest as HTMLAttributes<HTMLDivElement>)} role="grid">
      {children}
    </div>
  ),
  Weekdays: ({ children, ...rest }: HTMLAttributes<HTMLTableRowElement>) => (
    <div {...(rest as HTMLAttributes<HTMLDivElement>)} role="row" aria-hidden="true">
      {children}
    </div>
  ),
  Weekday: ({ children, scope: _scope, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) => (
    <span {...(rest as HTMLAttributes<HTMLSpanElement>)} role="columnheader">
      {children}
    </span>
  ),
  Weeks: ({ children, ...rest }: HTMLAttributes<HTMLTableSectionElement>) => (
    <div {...(rest as HTMLAttributes<HTMLDivElement>)} role="rowgroup">
      {children}
    </div>
  ),
  Week: ({ children, week: _week, ...rest }: WeekProps) => (
    <div {...(rest as HTMLAttributes<HTMLDivElement>)} role="row">
      {children}
    </div>
  ),
  Day: ({ children, day: _day, modifiers: _modifiers, ...rest }: DayProps) => <div {...rest}>{children}</div>,
  DayButton: MonthDay,
};

/** A day: its number in the disc (today filled green, the chosen day ringed green) and up to three dots, one for each kind of event in the week's colors. */
function MonthDay({ day, modifiers, className, children, ...rest }: DayButtonProps) {
  const date = dayOfDate(day.date);
  const marks = useContext(Marks).get(date);
  const n = marks?.n ?? 0;
  const cls = [className, modifiers.outside && 'is-out', modifiers.today && 'is-today', modifiers.selected && 'is-on'].filter(Boolean).join(' ');
  return (
    <RdpDayButton data-ctl="CTL-P006-149"
      {...rest}
      day={day}
      modifiers={modifiers}
      className={cls}
      data-run={marks?.run}
      aria-label={`${dowOf(date)}, ${monthName(date)} ${dayNum(date)}${modifiers.today ? ', today' : ''}: ${n ? `${plural(n, 'event')}${marks?.major ? ', competition' : ''}` : 'no events'}`}
    >
      {/* The strip's brass plate: the chosen day looks the same in Day and Month. Today keeps its green. */}
      <b className={'ch-num' + (modifiers.selected && !modifiers.today ? ' ch-br-chosen' : '')}>{children}</b>
      {marks && (
        <span className="ch-calm-month__dots">
          {DOT_ORDER.filter((k) => marks.kinds.has(k))
            .slice(0, DOTS_MAX)
            .map((k) => (
              <i key={k} className={`ch-dot-${k}${k === 'tournament' ? ' is-major' : ''}`} />
            ))}
        </span>
      )}
    </RdpDayButton>
  );
}

/**
 * The month grid with the legend. A day opens its Day view. The month turns a month at a time with a swipe across the
 * grid, with the keyboard inside it (the arrows past either end, Page Up and Page Down) and with the Calendar's arrow
 * keys from outside it, all through the Calendar's own `step` (one tick, and a second turn while the next window loads
 * steps on from the month it is headed to). A longer jump from the keyboard (Shift with Page Up or Down, a year) goes
 * straight to that month.
 */
export function MonthGrid({
  anchor,
  events,
  now,
  onPick,
  onStep,
  onMonth,
}: {
  anchor: string;
  events: ChCalEvent[];
  now: ChNow;
  onPick: (date: string) => void;
  /** Turns a month; false when that month is still loading. `swiped`: the swipe gives the tick. */
  onStep: (dir: 1 | -1, swiped?: boolean) => boolean;
  onMonth: (date: string) => void;
}) {
  const marks = useMemo(() => {
    const by = new Map<string, ChDayMarks>();
    for (const e of events) {
      if (e.type === 'class' || (e.type === 'busy' && !e.prospect)) continue;
      const m = by.get(e.date) ?? { n: 0, major: false, kinds: new Set<DotKind>() };
      const run = isMajor(e.type) && !e.cancelled && e.span && e.span.from !== e.span.to ? (e.date === e.span.from ? 'from' : e.date === e.span.to ? 'to' : 'mid') : m.run;
      by.set(e.date, { n: m.n + 1, major: m.major || isMajor(e.type), kinds: m.kinds.add(dotOf(e.type)), run });
    }
    return by;
  }, [events]);
  const countOf = (month: string) => {
    const ids = new Map<DotKind, Set<string>>();
    for (const e of events) {
      if (monthKey(e.date) !== month || e.type === 'class' || e.type === 'busy' || e.cancelled || e.notInvited) continue;
      const k = dotOf(e.type);
      ids.set(k, (ids.get(k) ?? new Set()).add(e.id));
    }
    return new Map([...ids].map(([k, v]) => [k, v.size]));
  };
  const key = monthKey(anchor);
  // Which month is drawn and the way it went. A swipe has already carried it into place, and a turn from inside the grid
  // must keep the keyboard on its day, so both keep the slide's number and nothing slides twice.
  const kept = useRef(false);
  const [drawn, setDrawn] = useState<{ key: string; dir: 1 | -1; n: number }>({ key, dir: 1, n: 0 });
  // The month the finger is pulling in, drawn beside this one.
  const [beside, setBeside] = useState<1 | -1 | null>(null);
  if (drawn.key !== key) {
    setDrawn({ key, dir: key > drawn.key ? 1 : -1, n: kept.current ? drawn.n : drawn.n + 1 });
    setBeside(null);
  }
  useLayoutEffect(() => {
    kept.current = false;
  }, [key]);
  const step = (dir: 1 | -1, swiped?: boolean) => {
    kept.current = true;
    const landed = onStep(dir, swiped);
    // Still loading: a swipe's month comes later and slides in as an arrow's does. The keyboard's keeps this grid, so the
    // focus is not left behind in a copy on its way out.
    if (!landed && swiped) kept.current = false;
    return landed;
  };
  const turn = (date: string) => {
    if (date === addMonths(anchor, 1)) return void step(1);
    if (date === addMonths(anchor, -1)) return void step(-1);
    haptic('select');
    kept.current = true;
    onMonth(date);
  };

  // A sideways finger carries the month with it and turns it past the mark or on a flick, else it springs home, as the
  // Team Hub's tabs do (lib/tab-swipe.ts). The page only scrolls up and down here (touch-action: pan-y), and the tap a
  // swipe ends on never opens a day. A month still loading: this one goes home, and the next shows when it lands.
  const area = useRef<HTMLElement>(null);
  const reduced = useChReducedMotion();
  useTabSwipe(area, {
    pageKey: key,
    canPrev: true,
    canNext: true,
    follow: (dir, fraction) => fraction > 0 && setBeside(dir),
    onTurn: (dir) => {
      const el = area.current;
      const still = reduced || !el ? null : leaveBehind(el, dir);
      const landed = step(dir, true);
      if (still && landed) el!.append(still);
      return landed;
    },
    reduced,
    enabled: true,
  });
  const grid = (at: string, live: boolean) => (
    <DayPicker
      mode="single"
      required
      selected={dateOfDay(at)}
      onSelect={(_, picked) => {
        if (!live) return;
        haptic('select');
        onPick(dayOfDate(picked));
      }}
      month={dateOfDay(at)}
      onMonthChange={(m) => live && turn(dayOfDate(m))}
      today={dateOfDay(now.date)}
      weekStartsOn={0}
      showOutsideDays
      hideNavigation
      classNames={CLASSES}
      formatters={FORMATTERS}
      components={COMPONENTS}
    />
  );

  return (
    <section ref={area} data-ctl="CTL-P006-150" className="ch-calm-month" aria-label={monthName(anchor)}>
      <Marks.Provider value={marks}>
        <Swap swapKey={drawn.n} kind="slide" dir={drawn.dir}>
          {grid(anchor, true)}
        </Swap>
        <Legend counts={events.length ? countOf(key) : undefined} />
        {beside && (
          <div className="ch-calm-month__side" data-dir={beside} inert aria-hidden="true">
            {grid(addMonths(anchor, beside), false)}
            <Legend counts={events.length ? countOf(monthKey(addMonths(anchor, beside))) : undefined} />
          </div>
        )}
      </Marks.Provider>
    </section>
  );
}

/** A still copy of the month being left, one width behind the one coming in, so it rides out with it from where the finger let go. */
function leaveBehind(area: HTMLElement, dir: 1 | -1): HTMLElement {
  const copy = document.createElement('div');
  copy.className = 'ch-calm-month__side';
  copy.dataset.dir = String(-dir);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  // A swipe right after another: the month before last goes now, not over this one.
  area.querySelectorAll('[data-left]').forEach((n) => n.remove());
  copy.dataset.left = '';
  for (const part of area.children) if (!part.matches('.ch-calm-month__side')) copy.append(part.cloneNode(true));
  window.setTimeout(() => copy.remove(), RIDE_MS);
  return copy;
}
/** Longer than the slowest ride (lib/tab-swipe.ts `swipeFinish`). */
const RIDE_MS = 700;
