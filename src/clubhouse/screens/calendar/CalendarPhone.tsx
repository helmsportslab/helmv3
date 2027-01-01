'use client';

import { CalendarDays, Check, ClipboardCheck, Plus, TriangleAlert, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ChCalendarData } from '../../data/calendar';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { Button, IconButton } from '../../ui/Button';
import { PhoneIconAction } from '../../ui/PhoneBar';
import type { MenuItem } from '../../ui/Menu';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { ScrollPager } from '../../ui/ScrollPager';
import { Swap } from '../../ui/Swap';
import { WeekStrip, type WeekStripDay } from '../../ui/WeekStrip';
import { haptic } from '../../lib/haptics';
import { useChClock } from '../../lib/use-clock';
import type { ChClock } from '../../lib/clock-cookie';
import { chMotionModeNow, useChMotionMode, useChReducedMotion } from '../../lib/reduced-motion';
import { claimTouch } from '../../lib/touch-claim';
import type { PeekLift } from '../../ui/Peek';
import { DayTimeline, flipFrom, holdCardStill, rectsOf, usePhoneDayDrag } from './day-timeline';
import type { ChMoveTarget } from './drag-model';
import { EventPeek } from './peek';
import { MarkBadge, MovedAwayRow, useRowMark } from './change-note';
import type { ChMovedAway } from './change-view';
import { useMarkReader } from '../../lib/use-change-marks';
import { PhoneTop } from '../../shell/phone-chrome';
import { addDays, dayNum, dowOf, fmtHour, monthKey, monthName, overlapLines, playerReplyNeeded, repliesOut, rowTimes, onDeck, inBand, runDay, yourTimeLine, zoneGapMin, zoneGapWords, rangeLabel, isPastEvent, weekDates, type ChCalEvent, type ChCalOverlap, type ChCalPerson, type ChCalView, type ChRsvp } from './model';
import { AgendaView } from './agenda';
import { dot } from './month-dnd';
import { eventTitle, type ChNow } from './views';
import { roundLabel } from './round-label';
import { useDeviceZone } from './device-zone';
import { myAnswer, useAnswerLandings } from './reply-landing';
import { tallyKey, useAttendanceTallies, type ChAttendanceTally } from './attendance-tally';
import { MonthGrid } from './month';
import { plural } from '../../lib/plural';
import { EMPTY_COPY } from '../../ui/Notices';
import { Attn, BarTitle, DayAfter, DayTop, MonthCard, PhoneHead, dayCounts, type ChCalPhoneView } from './phone-head';
import { clashDay, MyTasks, NextLine } from './my-tasks';
import { landAfter, useFirstView, useViewFlight, type ViewFlight } from './flight';
import { DayLight, useDaylight } from './day-light';
import { noScheduleOn } from './free-check';
import { TYPE_ICON } from './type-icon';
import { nextCompetition, nextFree, pastSunset, weekLoad } from './day-facts';
import { DeckRun, FreeNext, NextComp, RowFacts, rowFacts, WeekHours } from './phone-widgets';
import { StateSignal } from '../../ui/StateSignal';
import { CH_CURVE, CH_DUR_MS } from '../../lib/motion';

export const phoneViewOf = (v: ChCalView): ChCalPhoneView => (v === 'month' ? 'month' : v === 'agenda' ? 'list' : 'day');
const desktopViewOf = (v: ChCalPhoneView): ChCalView => (v === 'month' ? 'month' : v === 'list' ? 'agenda' : 'day');

const EASE = `cubic-bezier(${CH_CURVE.join(',')})`;
/** The views in the switch's order: a later one comes in from the right. */
const ORDER: Record<ChCalPhoneView, number> = { day: 0, month: 1, list: 2 };
/** What stands in every view and so travels between them: the green, down to the line under it, and that line. */
const FLIGHT: ViewFlight = {
  head: '.ch-calm-mast',
  foot: '.ch-calm-needs',
  line: '.ch-calm-attn',
  slabClass: 'ch-calm-slab',
  ghostClass: 'ch-calm-ghost',
  bandVar: '--ch-calm-band',
  footVar: '--ch-calm-foot',
};

/** Month's lower cards glide to their new place when another month is longer or shorter. Laid-out places, so a scroll or a slide in between moves nothing. */
function useGlide(root: RefObject<HTMLElement | null>, of: string, key: string) {
  const full = useChMotionMode() === 'full';
  const was = useRef<{ key: string; at: Map<HTMLElement, number> }>({ key, at: new Map() });
  useLayoutEffect(() => {
    const at = new Map([...(root.current?.querySelectorAll<HTMLElement>(of) ?? [])].map((el) => [el, el.offsetTop]));
    const before = was.current;
    was.current = { key, at };
    if (!full || before.key === key) return;
    for (const [el, y] of at) {
      const dy = (before.at.get(el) ?? y) - y;
      if (dy) el.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: CH_DUR_MS.quick, easing: EASE });
    }
  });
}

/**
 * Month's day card takes its new height at once; its paper rolls there. While it does, the card's own paper is off and a
 * still one stands in: a cap with the card's head, and a sheet whose foot travels from the old height to the new.
 */
const CAP = 24;
function useRolledCard(ref: RefObject<HTMLElement | null>, key: string) {
  const full = useChMotionMode() === 'full';
  const was = useRef<{ key: string; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return void (was.current = null);
    const before = was.current;
    const to = el.offsetHeight;
    was.current = { key, h: to };
    if (!full || !before || before.key === key || (Math.abs(before.h - to) < 1 && !el.querySelector(':scope > .ch-calm-paper')) || !el.animate) return;
    // Turned again part way: the new roll starts from where the last one is drawn.
    const last = el.querySelector(':scope > .ch-calm-paper');
    const drawn = last?.querySelector('i')?.getBoundingClientRect().bottom;
    const from = drawn == null ? before.h : drawn - el.getBoundingClientRect().top;
    last?.remove();
    const paper = document.createElement('div');
    const roll = document.createElement('i');
    const tall = Math.max(from, to);
    paper.className = 'ch-calm-paper';
    paper.setAttribute('aria-hidden', 'true');
    roll.style.height = `${tall - CAP}px`;
    const under = document.createElement('div');
    under.append(roll);
    paper.append(under);
    el.prepend(paper);
    el.dataset.rolling = '';
    const go = roll.animate([{ transform: `translateY(${from - tall}px)` }, { transform: `translateY(${to - tall}px)` }], { duration: CH_DUR_MS.quick, easing: EASE, fill: 'both' });
    go.onfinish = () => {
      if (paper.isConnected) delete el.dataset.rolling;
      paper.remove();
    };
  });
}

const byStart = (a: ChCalEvent, b: ChCalEvent) => (a.allDay ? -1 : (a.start ?? 0)) - (b.allDay ? -1 : (b.start ?? 0));

/**
 * Calendar on the phone (v2, design/handoff/Coach - Calendar - Mobile.html,
 * m-cal.jsx): a green head with the date and a Day, Month or List switch; Day
 * is the week strip and that day's card with classes and the now line. An event opens
 * in a sheet (the desktop's detail panel, in `Calendar`). The coach's tab
 * root has New event in the top bar; a player reaches Calendar from More.
 * State, writes and dialogs stay in `Calendar`, shared with desktop.
 */
export function CalendarPhone({
  data,
  events,
  people,
  now,
  anchor,
  view,
  flagged,
  overlaps,
  selId,
  notices,
  eventsNotice,
  onView,
  onStep,
  onOpen,
  onNew,
  more,
  onMove,
  onAttend,
  attention,
  onAttention,
  onRefresh = () => {},
  covered,
}: {
  data: ChCalendarData;
  events: ChCalEvent[];
  people: Map<string, ChCalPerson>;
  now: ChNow;
  anchor: string;
  view: ChCalView;
  flagged: Set<string>;
  /** What the flagged events overlap: a day's row says it in words ("Overlaps Short-game block"). */
  overlaps?: ChCalOverlap[];
  selId: string | null;
  /** The failed-read notices, shared with desktop. */
  notices: ReactNode;
  /** CH-6201, when the events didn't load: Day keeps its week strip and arrows and shows this where the day's list goes. */
  eventsNotice?: ReactNode;
  onView: (view: ChCalView, anchor: string) => void;
  /** The Calendar's step (its arrow keys): one day, week or month on from where the page is headed, with a tick. */
  onStep: (dir: 1 | -1, swiped?: boolean) => boolean;
  onOpen: (id: string, date: string) => void;
  /** `window`: the hours it opens on, when the page names them (the next time everyone is free). */
  onNew: (date: string, window?: [number, number]) => void;
  /** More (row 81): desktop's items without Print. Both roles subscribe from here; a coach also adds busy time, copies a week and sees overlaps. */
  more?: MenuItem[];
  /** P-4 4.7: a coach's held move from the phone Day (Calendar's `useHeldMoves`); players get none. */
  onMove?: (e: ChCalEvent, to: ChMoveTarget, kind: 'move' | 'resize') => void;
  /** CAL-5: a coach's on-deck card opens the event's Attendance panel; players get none. */
  onAttend?: (e: ChCalEvent) => void;
  /** CAL-1: the week's "Needs attention" in one line (`attentionLine`), or null when nothing is due; and its sheet. */
  attention?: string | null;
  onAttention?: () => void;
  /** Reads the page again, for Try again on the replies. */
  onRefresh?: () => void;
  /** Another notice on the page already says what didn't load. */
  covered?: boolean;
}) {
  const coach = data.role === 'coach';
  // A player's own class is titled without their name; their replies still owed are marked (P006, wave 7).
  const viewerId = coach ? null : data.viewerPlayerId;
  // CAL-6: a coach's rows count the replies still out; never when the replies read failed (CH-6205: unknown, not zero).
  const countReplies = coach && !data.rsvpError;
  const deviceTz = useDeviceZone();
  const zoneGap = zoneGapWords(zoneGapMin(Date.parse(`${anchor}T17:00:00Z`), data.timezone, deviceTz));
  const pv = phoneViewOf(view);
  // The other event is named from everything loaded, not only the players on show, as the page titles it.
  const clashOf = useMemo(() => overlapLines(overlaps ?? [], data.events, (e) => eventTitle(e, people, viewerId)), [overlaps, data.events, people, viewerId]);
  // Another view: it comes in from its side of the switch, and what both views have travels (flight.ts).
  const page = useRef<HTMLElement>(null);
  const snap = useViewFlight(page, pv, FLIGHT);
  const show = (v: ChCalView, d: string) => {
    if (phoneViewOf(v) !== pv) snap();
    onView(v, d);
  };
  const [turn, setTurn] = useState<{ pv: ChCalPhoneView; dir: 1 | -1 }>({ pv, dir: 1 });
  if (turn.pv !== pv) setTurn({ pv, dir: ORDER[pv] > ORDER[turn.pv] ? 1 : -1 });
  useFirstView(page, '[data-ev-id], .ch-mt, .ch-ag__day', '[data-ev-id], .ch-mt, .ch-ag__day');
  useGlide(page, '.ch-calm-monthday, .ch-mt, .ch-pcard', pv === 'month' ? monthKey(anchor) : pv);
  const lower = useRef<HTMLDivElement>(null);
  useRolledCard(lower, anchor);
  // The arrows step as the Calendar's own do, so a second tap while a day loads goes on from the one it is headed to. On
  // the week's address (a coach's first page) that step is a week, so the first tap goes to the day itself.
  const arrow = (dir: 1 | -1) => {
    if (view === 'day') return void onStep(dir);
    haptic('select');
    onView('day', addDays(anchor, dir));
  };
  const setPv = (v: ChCalPhoneView) => show(desktopViewOf(v), anchor);
  // B10.4: away from today (another day, or another month on Month), a Today key brings the page back, as on desktop.
  const away = pv === 'month' ? monthKey(anchor) !== monthKey(now.date) : anchor !== now.date;
  const goToday = () => {
    haptic('select');
    onView(view, now.date);
  };

  // What comes first: a coach's week in one line (CAL-1, from attentionOf), a player's next event. Not from events that didn't load.
  // Months from today this week was never read (`windowFor`), so nothing is said about it: not "Next", not "Nothing needs you".
  const readToday = data.range.from <= now.date && now.date <= data.range.to;
  // Nor from a window that stops short of the days the words cover: a page read months back can end just after today.
  const readTo = (days: number) => readToday && data.range.to >= addDays(now.date, days);
  // Nor while classes or busy time are missing (an overlap may be), or one falls on a later day of a run that has begun.
  const quiet = readTo(6) && !data.classesError && !data.busyError && !(overlaps ?? []).some((o) => (clashDay(o, data.events, now)?.date ?? '9999') < addDays(now.date, 7));
  const attn = <Attn line={attention} onOpen={onAttention} week={pv === 'day' && !weekDates(anchor).includes(now.date)} />;
  const lead = coach || data.eventsError ? attn : readToday ? <NextLine events={events} now={now} onOpen={onOpen} sure={readTo(28)} /> : null;
  const said = attention ? null : data.eventsError ? 'Events didn’t load' : coach && quiet ? 'Nothing needs you this week' : null;
  const light = useDaylight(data.timezone);
  // The cards under the day: each says only what was read, and goes when its own read failed.
  // An event a player has said no to is not their time.
  const mine = useMemo(() => (viewerId && !coach ? events.filter((e) => e.rsvp[viewerId] !== 'declined') : events), [events, viewerId, coach]);
  const week = useMemo(() => {
    const [from, to] = [weekDates(anchor)[0]!, weekDates(anchor)[6]!];
    if (data.eventsError || from < data.range.from || to > data.range.to) return null;
    const before = addDays(from, -7);
    const last = before >= data.range.from ? weekLoad(mine, before) : null;
    return { now: weekLoad(mine, anchor), last: last && !last.untimed ? last.hours : null };
  }, [mine, anchor, data.eventsError, data.range.from, data.range.to]);
  const comp = useMemo(() => (readToday && !data.eventsError ? nextCompetition(mine, now) : null), [mine, now, readToday, data.eventsError]);
  const canFree = coach && readTo(7) && !data.eventsError && !data.classesError && !data.busyError && !data.membersError && !data.rsvpError && !data.tripsError && data.people.length > 0;
  // Everyone on the team, whatever players the page shows.
  const free = useMemo(() => (canFree ? nextFree({ events: data.events, people: data.people.map((p) => p.id), terms: data.classTerms ?? null, now, to: data.range.to, light }) : null), [canFree, data.events, data.people, data.classTerms, data.range.to, now, light]);
  const compCard = comp && <NextComp next={comp} coach={coach} leads={pv === 'month'} onOpen={onOpen} />;
  // A bar turns the page to its day, and the day stands at the top: bring it into view.
  const toDay = (d: string) => {
    if (d !== anchor || pv !== 'day') {
      haptic('select');
      onView('day', d);
    }
    window.scrollTo({ top: 0, behavior: chMotionModeNow() === 'full' ? 'smooth' : 'instant' });
  };
  const weekCard = week && (week.now.n > 0 || week.now.classes > 0) && <WeekHours week={week.now} last={week.last} chosen={anchor} now={now} coach={coach} onDay={toDay} />;
  const under = (
    <div className="ch-calm-under">
      {weekCard}
      {compCard}
      {canFree && data.classTerms && <FreeNext at={free} known={data.people.filter((p) => !noScheduleOn(data.classTerms![p.id], free?.date ?? now.date)).length} of={data.people.length} today={now.date} onNew={onNew} />}
    </div>
  );
  const top = (step: (dir: 1 | -1) => void) => <DayTop light={<DayLight date={anchor} events={data.eventsError ? [] : events} now={now} light={light(anchor)} />} lead={lead} said={said} notices={notices} onStep={step} />;
  // CAL-2: what a player still has to answer, after the schedule on Day and Month (a week ahead) and before it on List (all of it).
  const tasks = (days?: number) => (coach ? null : <MyTasks events={events} overlaps={overlaps} now={now} viewerId={viewerId} onOpen={onOpen} onRefresh={onRefresh} failed={!!data.rsvpError} covered={covered} days={days} quiet={days == null && events.length && readTo(28) ? 'Nothing to accept' : undefined} />);
  // The weeks on the page may not reach today, or stop soon after it: then only they are spoken of.
  const noneAhead = (
    <EmptyState
      code="CH-6301"
      icon={CalendarDays}
      title={EMPTY_COPY.noEvents(readTo(28) ? 'coming up' : 'in this range')}
      body={coach ? 'Plan something for the team.' : 'Events your coach invites you to will show up here.'}
      action={
        coach ? (
          <Button data-ctl="CTL-P006-180" variant="primary" size="lg" leftIcon={Plus} onClick={() => onNew(now.date)}>
            New event
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <main ref={page} className="ch-calm" aria-label="Calendar">
      <PhoneTop
        start
        title={<BarTitle anchor={anchor} pv={pv} />}
        action={
          coach ? <PhoneIconAction data-ctl="CTL-P006-018" icon={Plus} label="New event" onClick={() => onNew(anchor)} /> : undefined
        }
      />
      <PhoneHead pv={pv} setPv={setPv} anchor={anchor} away={away} goToday={goToday} more={more} zone={data.zoneLabel} zoneGap={zoneGap} lead={lead} said={said} />
      {pv !== 'day' && notices}
      {data.eventsError &&
        (pv === 'day' ? (
          <DayView anchor={anchor} events={[]} people={people} now={now} flagged={flagged} selId={selId} onDay={(d) => onView('day', d)} onArrow={arrow} onOpen={onOpen} coach={coach} viewerId={viewerId} range={data.range} failed={eventsNotice} top={top} />
        ) : pv === 'month' ? (
          <MonthCard anchor={anchor} events={[]} onStep={onStep} failed>
            <div className="ch-calm-fail">{eventsNotice}</div>
          </MonthCard>
        ) : (
          <div className="ch-calm-fail">{eventsNotice}</div>
        ))}
      {!data.eventsError && (
        <SectionBoundary surface={`calendar.phone.${pv}`} label="The calendar" code="CH-6210">
          {/* CH-6604: Day, Month and List come in from their side of the switch; a fade with reduced motion. */}
          <Swap swapKey={pv} kind="slide" dir={turn.dir}>
            {pv === 'day' && <DayView anchor={anchor} events={events} people={people} now={now} flagged={flagged} clashOf={clashOf} selId={selId} onDay={(d) => onView('day', d)} onArrow={arrow} onOpen={onOpen} coach={coach} viewerId={viewerId} range={data.range} onNew={onNew} onMove={coach ? onMove : undefined} movedAway={data.movedAway} countReplies={countReplies} teamTz={data.timezone} onAttend={coach ? onAttend : undefined} top={top} />}
            {pv === 'month' && (
              <>
                <MonthCard anchor={anchor} events={events} onStep={onStep}>
                  <MonthGrid anchor={anchor} events={events} now={now} onPick={(d) => show('day', d)} onStep={onStep} onMonth={(d) => onView('month', d)} />
                </MonthCard>
                {compCard}
                {/* The chosen day's events under the grid, as Day lists them: the grid ended at two thirds of the screen
                    and the rest stood empty, with a tap needed to learn what the ringed day holds. */}
                <div ref={lower} className="ch-calm-monthday">
                  <Swap swapKey={anchor}>
                    <DayPage month date={anchor} events={events} people={people} now={now} flagged={flagged} clashOf={clashOf} selId={selId} onOpen={onOpen} coach={coach} viewerId={viewerId} onNew={onNew} movedAway={data.movedAway} countReplies={countReplies} teamTz={data.timezone} onAttend={coach ? onAttend : undefined} />
                  </Swap>
                </div>
              </>
            )}
            {pv === 'list' ? tasks() : tasks(7)}
            {pv === 'day' && under}
            {pv === 'month' && weekCard && <div className="ch-calm-under">{weekCard}</div>}
            {pv === 'list' &&
              // As the desktop's list: a range whose events are all past lists them under a "No events coming up" card,
              // rather than saying there is nothing (calendar audit F22) or showing only a button (#2854).
              (events.length ? (
                <AgendaView
                  events={events}
                  people={people}
                  now={now}
                  selId={selId}
                  flagged={flagged}
                  clashOf={clashOf}
                  onSelect={(id) => onOpen(id, events.find((e) => e.id === id)?.date ?? anchor)}
                  viewerId={viewerId}
                  movedAway={data.movedAway}
                  onOpenAt={onOpen}
                  countReplies={countReplies}
                  // Said over days gone by only when the days ahead were read; otherwise those days stand on their own.
                  nothingAhead={readTo(28) ? noneAhead : undefined}
                />
              ) : (
                noneAhead
              ))}
          </Swap>
        </SectionBoundary>
      )}
    </main>
  );
}

/**
 * The week strip, then the chosen day's agenda: classes in their place, the now line on today. The chosen day is one
 * green plate that glides along the strip to the day you tap, and the day's agenda slides 12px the way the day went
 * (CH-6606). Both are instant with reduced motion and with Animations off (the duration tokens are zero there).
 */
function DayView({
  anchor,
  events,
  people,
  now,
  flagged,
  clashOf,
  selId,
  onDay,
  onArrow,
  onOpen,
  coach,
  viewerId,
  range,
  failed,
  onNew,
  movedAway,
  onMove,
  countReplies = false,
  teamTz,
  onAttend,
  top,
}: {
  anchor: string;
  events: ChCalEvent[];
  people: Map<string, ChCalPerson>;
  now: ChNow;
  flagged: Set<string>;
  clashOf?: Map<string, string>;
  selId: string | null;
  onDay: (date: string) => void;
  /** The day before or after, from the two arrows. */
  onArrow: (dir: 1 | -1) => void;
  onOpen: (id: string, date: string) => void;
  coach: boolean;
  /** The signed-in player (null for a coach): their own class titles, and the replies they still owe. */
  viewerId: string | null;
  /** New event on a day (coach): the empty day's action. */
  onNew?: (date: string) => void;
  /** The dates the page has loaded: a neighbouring day outside it waits for its week instead of reading as empty. */
  range: { from: string; to: string };
  /** The events didn't load (CH-6201): the strip and the day arrows still move the page, with no counts and no swipe,
   * and this notice stands where the day's list goes. */
  failed?: ReactNode;
  /** P-14: events that left a day for another; each is a quiet row on the day it left. */
  movedAway?: ChMovedAway[];
  onMove?: (e: ChCalEvent, to: ChMoveTarget, kind: 'move' | 'resize') => void;
  /** CAL-6: a coach's rows say how many replies are still out (off for a player, and when the replies read failed). */
  countReplies?: boolean;
  /** CAL-11: the team's zone, to add the device's reading when it differs. */
  teamTz?: string;
  /** CAL-5: the on-deck card's Take attendance. */
  onAttend?: (e: ChCalEvent) => void;
  /** Between the strip and the day: what comes first and the day's arrows (`DayTop`). */
  top: (step: (dir: 1 | -1) => void) => ReactNode;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const reduced = useChReducedMotion();
  const hint = useDragHint();
  // P-4 4.7: the gesture's owner sits above the pager and the day's swap, so a day change mid-drag swaps what is drawn
  // and never unmounts the row the finger is on.
  const engine = usePhoneDayDrag({ root, events, coach: coach && !!onMove, anchor, reduced, onDrop: (e, to, kind) => onMove?.(e, to, kind), onDay, onLanded: hint.dismiss });
  const held = !!engine.lifted || engine.unfolded;
  const shown = engine.unfolded ? engine.day : anchor;
  const week = weekDates(shown);
  const stripDays = (dates: string[]): WeekStripDay[] =>
    dates.map((d) => {
      // Team events that are on, as the desk's count (Calendar.tsx): a cancelled one is no dot (Calendar tab scout, 2026-12-03).
      const n = events.filter((e) => e.date === d && e.type !== 'class' && (e.type !== 'busy' || !!e.prospect) && !e.cancelled).length;
      // A player's reply still owed that day: one amber dot beside the day's own (wave 7).
      const reply = !failed && events.some((e) => e.date === d && playerReplyNeeded(e, viewerId, now));
      return {
        date: d,
        top: dowOf(d).slice(0, 1),
        num: dayNum(d),
        isToday: d === now.date,
        dots: failed ? 0 : n,
        flag: reply ? 'reply' : undefined,
        label: `${dowOf(d)} ${dayNum(d)}${d === now.date ? ', today' : ''}${failed ? '' : `, ${plural(n, 'event')}`}${reply ? ', to accept' : ''}`,
      };
    });
  // The day on show and the way it went: a later day comes in from the right, an earlier one from the left. A swipe has
  // already carried the day into place, so it keeps the slide's key and nothing slides twice (P006-B2).
  const swiped = useRef(false);
  const [day, setDay] = useState<{ key: string; dir: 1 | -1; slide: number }>({ key: anchor, dir: 1, slide: 0 });
  if (day.key !== anchor) setDay({ key: anchor, dir: anchor > day.key ? 1 : -1, slide: swiped.current ? day.slide : day.slide + 1 });
  const page = (date: string, live: boolean) =>
    date < range.from || date > range.to ? (
      <div className="ch-calm-dayk is-waiting" aria-hidden="true">
        <h3>
          {dowOf(date)}, {monthName(date)} {dayNum(date)}
        </h3>
      </div>
    ) : (
      <DayPage
        date={date}
        events={events}
        people={people}
        now={now}
        flagged={flagged}
        clashOf={clashOf}
        selId={selId}
        onOpen={onOpen}
        coach={coach}
        viewerId={viewerId}
        closing
        onNew={live ? onNew : undefined}
        liftFor={live && onMove ? engine.liftFor : undefined}
        onAdjust={live && onMove ? engine.adjust : undefined}
        liftedId={live ? (engine.lifted?.id ?? null) : null}
        hint={live && onMove && hint.show ? hint.dismiss : undefined}
        movedAway={movedAway}
        countReplies={countReplies}
        teamTz={teamTz}
        onAttend={onAttend}
      />
    );
  const strip = (
    <WeekStrip
      label="This week"
      days={stripDays(week)}
      selected={shown}
      frozen={held}
      dropDate={engine.over}
      onSelect={(d) => {
        if (d !== anchor) haptic('select');
        swiped.current = false;
        onDay(d);
      }}
      onPage={failed ? undefined : (dir) => ((swiped.current = false), onDay(addDays(anchor, 7 * dir)))}
      around={{ prev: stripDays(weekDates(addDays(shown, -7))), next: stripDays(weekDates(addDays(shown, 7))) }}
    />
  );
  return (
    <div ref={root} className={'ch-calm-dayv' + (held ? ' is-held' : '') + (engine.unfolded ? ' is-unfolded' : '')}>
      {failed ? (
        <div className="ch-wks-pager">
          <div className="ch-wks-page">{strip}</div>
        </div>
      ) : (
        strip
      )}
      {top((dir) => ((swiped.current = false), onArrow(dir)))}
      {failed ? (
        // The same card as a day that loaded, standing still: there is no day beside it to swipe to.
        <div className="ch-calm-pager">
          <section className="ch-calm-page" aria-label="The day">
            <DayPage date={anchor} events={[]} people={people} now={now} flagged={flagged} selId={selId} onOpen={onOpen} coach={coach} viewerId={viewerId} failed={<div className="ch-calm-fail">{failed}</div>} />
          </section>
        </div>
      ) : (
        <ScrollPager
          pageKey={anchor}
          className="ch-calm-pager"
          pageClassName="ch-calm-page"
          label="The day"
          frozen={held}
          onSettle={(dir) => {
            swiped.current = true;
            onDay(addDays(anchor, dir));
          }}
          prev={page(addDays(anchor, -1), false)}
          next={page(addDays(anchor, 1), false)}
        >
          <Swap swapKey={day.slide} kind="slide" dir={day.dir} className="ch-calm-dayswap">
            {page(anchor, true)}
          </Swap>
        </ScrollPager>
      )}
      <DayTimeline engine={engine} events={events} people={people} now={now} viewerId={viewerId} range={range} />
    </div>
  );
}

const HINT_KEY = 'ch-cal-drag-hint';

/** P-4 4.7.7 (OC-6): "Hold an event to move it." once per device, until the first drag or the close. */
function useDragHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(window.localStorage.getItem(HINT_KEY) !== 'done');
    } catch {
      // No storage (a private window): no hint rather than one that can never be dismissed for good.
      setShow(false);
    }
  }, []);
  const dismiss = () => {
    setShow(false);
    try {
      window.localStorage.setItem(HINT_KEY, 'done');
    } catch {
      // A private window keeps no note: the hint simply comes back next time.
    }
  };
  return { show, dismiss };
}

/** One day's heading and agenda: classes in their place, the now line on today. */
function DayPage({
  date,
  events,
  people,
  now,
  flagged,
  clashOf,
  selId,
  onOpen,
  coach,
  viewerId,
  closing = false,
  month = false,
  failed,
  onNew,
  movedAway,
  liftFor,
  onAdjust,
  liftedId = null,
  hint,
  countReplies = false,
  teamTz,
  onAttend,
}: {
  date: string;
  events: ChCalEvent[];
  people: Map<string, ChCalPerson>;
  now: ChNow;
  flagged: Set<string>;
  /** What each flagged event overlaps, in words (model.ts `overlapLines`). */
  clashOf?: Map<string, string>;
  selId: string | null;
  onOpen: (id: string, date: string) => void;
  coach: boolean;
  viewerId: string | null;
  /** Day: the heading is for VoiceOver and the count closes the card. Month shows the heading with its count. */
  closing?: boolean;
  /** Under Month's grid: a day with nothing on is one quiet line, and a month with nothing on says so. */
  month?: boolean;
  /** The events didn't load: the heading stays, no count, and the notice in the list's place. */
  failed?: ReactNode;
  /** The day on show's New event (coach); the neighbouring days drawn beside it for a swipe have none. */
  onNew?: (date: string) => void;
  /** P-14: events that left a day for another; each is a quiet row on the day it left. */
  movedAway?: ChMovedAway[];
  /** P-4: a coach's movable row lifts on a hold (the day on show only). */
  liftFor?: (e: ChCalEvent) => PeekLift | undefined;
  /** P-4: the peek's "Adjust time". */
  onAdjust?: (e: ChCalEvent) => void;
  /** The row in hand. */
  liftedId?: string | null;
  /** The first-run hint is due: its close. */
  hint?: () => void;
  /** CAL-6: say how many replies are still out on a coach's row. */
  countReplies?: boolean;
  /** CAL-11: the team's zone; a row adds "6:10 AM your time" when the device is in another. */
  teamTz?: string;
  /** CAL-5: today, a coach's card for the event that is on, with Take attendance (opens the Attendance panel). */
  onAttend?: (e: ChCalEvent) => void;
}) {
  const deviceTz = useDeviceZone();
  const clock = useChClock();
  const rowMark = useRowMark();
  const read = useMarkReader();
  const anchor = date;
  const list = events.filter((e) => e.date === anchor).sort(byStart);
  // CAL-9: all-day items and a run's whole middle days sit in a band above the times; the list below starts at the first time.
  const band = list.filter(inBand);
  const timed = list.filter((e) => !inBand(e));
  // The rows of events that left this day, at the time they started; not counted in the day's total, not part of the now line.
  const gone = (movedAway ?? []).filter((m) => m.fromDate === anchor && !read(m.changeId).got);
  // P-4 M12, M13: Undo, a refused or stale write, or another coach's move puts a row somewhere else in the
  // day; it glides there on smooth from where it stood. Measured against the list, so a scroll in between moves nothing.
  const motion = useChMotionMode();
  const reduced = motion !== 'full';
  const agenda = useRef<HTMLOListElement | null>(null);
  const order = useRef<string | null>(null);
  const lastDay = useRef(anchor);
  const rowsAt = useRef<Map<string, DOMRect>>(new Map());
  useLayoutEffect(() => {
    const el = agenda.current;
    const key = list.map((e) => `${e.id}@${e.start}`).join(',');
    const was = order.current;
    order.current = key;
    const sameDay = lastDay.current === anchor;
    lastDay.current = anchor;
    if (!el) return void (rowsAt.current = new Map());
    const box = el.getBoundingClientRect();
    const before = rowsAt.current;
    const now = new Map([...rectsOf(el, ':scope > li[data-ev-id]')].map(([id, r]) => [id, new DOMRect(r.left - box.left, r.top - box.top, r.width, r.height)]));
    rowsAt.current = now;
    if (liftedId || was == null || was === key || !sameDay || motion === 'off') return;
    // A new row opens where it belongs, once the sheet it came from is out of the way; what stands under it glides.
    // Not when it only takes its own id from the first read after a save (editor.tsx): that row is already here.
    const named = [...before.keys()].some((id) => id.startsWith('provisional:'));
    for (const li of el.querySelectorAll<HTMLElement>(':scope > li[data-ev-id]')) {
      if (named || before.has(li.dataset.evId!)) continue;
      li.animate?.(reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(-8px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: reduced ? CH_DUR_MS.fade : 240, delay: landAfter(), easing: EASE, fill: 'backwards' });
    }
    if (reduced || !was) return;
    const from = new Map([...before].map(([id, r]) => [id, new DOMRect(r.left + box.left, r.top + box.top, r.width, r.height)]));
    flipFrom(el.querySelectorAll<HTMLElement>(':scope > li[data-ev-id]'), from, false);
  });
  // CAL-12: the player's own answer on each row, and the rows where the re-read just confirmed a new one.
  const answers = new Map(list.flatMap((e) => {
    const a = myAnswer(e, coach ? null : (viewerId ?? null), now);
    return a ? [[`${e.id}${e.date}`, a] as const] : [];
  }));
  const landings = useAnswerLandings(answers);
  // CAL-5: the event that is on (or about to be, or just ended with marks unsaved) leads a coach's today.
  const tallies = useAttendanceTallies();
  const deckAt = onAttend && !failed ? onDeck(list, now, (e) => { const t = tallies?.get(tallyKey(e.id, e.date)); return !!t && t.marked >= t.invited; }) : null;
  // The sun's times for the golf still on when it sets.
  const daylight = useDaylight(teamTz ?? 'UTC');
  const sun = teamTz ? daylight : null;
  const deck = deckAt ? (list.find((e) => e.id === deckAt.id && e.date === deckAt.date) ?? null) : null;
  // An empty day has no "0 events": the empty state under it says so.
  const counts = !failed && list.length > 0 ? dayCounts(list, coach) : null;
  const isToday = anchor === now.date;
  // The now line sits before the first timed event still to start; when the rest of the day is behind us it closes the list.
  const nowAt = isToday ? timed.findIndex((e) => (e.start ?? 0) > now.hour) : -1;
  const nowLast = isToday && nowAt === -1 && timed.some((e) => (e.end ?? 0) <= now.hour);
  const nowLine = (
    <div className="ch-calm-now" role="separator" aria-label={`Now, ${fmtHour(now.hour, true, clock)}`}>
      <span className="ch-num">{fmtHour(now.hour, true, clock)}</span>
    </div>
  );
  return (
    <>
      <div className="ch-calm-dayk">
        <h3>
          {dowOf(anchor)}, {monthName(anchor)} {dayNum(anchor)}
        </h3>
        {counts && <span className="ch-num">{counts.join(' · ')}</span>}
      </div>
      {hint && !failed && list.some((e) => liftFor?.(e)) && (
        <p className="ch-calm-hint">
          <span>Hold an event to move it.</span>
          <IconButton data-ctl="CTL-P006-026" icon={X} label="Dismiss" size="sm" className="ch-calm-hint__x" onClick={hint} />
        </p>
      )}
      {deck && deckAt && onAttend && <OnDeck e={deck} now={now} people={people} phase={deckAt.phase} tally={tallies?.get(tallyKey(deck.id, deck.date)) ?? null} clock={clock} onAttend={onAttend} facts={<RowFacts facts={rowFacts(deck, { coach, replies: countReplies, over: isPastEvent(deck, now), dark: pastSunset(deck, sun?.(deck.date)) })} out={countReplies ? repliesOut(deck, now) : 0} due />} />}
      {failed ? (
        failed
      ) : !list.length && !gone.length && month && events.some((e) => monthKey(e.date) === monthKey(anchor)) ? (
        <p className="ch-calm-quiet" data-ch-code="CH-6308">
          <StateSignal code="CH-6308" />
          {EMPTY_COPY.noEvents('on this day')}
        </p>
      ) : !list.length && !gone.length ? (
        <EmptyState
          code={month ? 'CH-6301' : 'CH-6308'}
          icon={CalendarDays}
          title={EMPTY_COPY.noEvents(month ? 'this month' : 'on this day')}
          body={coach ? 'Plan something for the team.' : 'Events your coach invites you to will show up here.'}
          action={
            coach && onNew ? (
              <Button data-ctl="CTL-P006-027" variant="primary" size="lg" leftIcon={Plus} onClick={() => onNew(anchor)}>
                New event
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
        {band.length > 0 && (
          <ul className="ch-calm-band" aria-label="All day">
            {band.map((e) => {
              const title = eventTitle(e, people, viewerId);
              const run = runDay(e);
              const reply = playerReplyNeeded(e, viewerId, now);
              const tail = run ? `Day ${run.n} of ${run.of}` : 'All day';
              return (
                <li key={`${e.id}${e.date}`} data-ev-id={e.id}>
                  <EventPeek e={e} coach={coach} people={people} onOpen={() => onOpen(e.id, e.date)}>
                    <button data-ctl="CTL-P006-174" type="button" className={`ch-calm-band__row is-${e.type}` + (selId === e.id ? ' is-sel' : '') + (e.cancelled ? ' is-cancelled' : '')} onClick={() => onOpen(e.id, e.date)}>
                      <i className={`ch-calm-band__dot ch-dot-${e.type}`} aria-hidden="true" />
                      <b data-ch-sheet-title={e.id}>{dot(title)}</b>
                      <span className="ch-sr-only">{`, ${run ? `day ${run.n} of ${run.of}` : 'all day'}${reply ? ', to accept' : ''}${e.cancelled ? ', cancelled' : ''}`}</span>
                      {reply ? (
                        <Badge tone="warning" decorative>
                          Accept
                        </Badge>
                      ) : e.cancelled ? (
                        <Badge tone="warning" decorative>
                          Cancelled
                        </Badge>
                      ) : (
                        <span className="ch-calm-band__day ch-num" aria-hidden="true">
                          {tail}
                        </span>
                      )}
                    </button>
                  </EventPeek>
                </li>
              );
            })}
          </ul>
        )}
        {(timed.length > 0 || gone.length > 0) && (
        // L6, MO-9 B: the saved event's row (`li[data-ev-id]`), or this agenda without it, takes the wash (Calendar.tsx washTargets).
        <ol ref={agenda} className="ch-calm-agenda" data-date={anchor}>
          {timed.map((e, i) => {
            // The rows of events that left this day come before the first event that starts after them.
            const before = gone.filter((g) => (g.fromStart ?? -1) <= (e.allDay ? -1 : (e.start ?? 0)) && !timed.slice(0, i).some((x) => (g.fromStart ?? -1) <= (x.allDay ? -1 : (x.start ?? 0))));
            const past = isToday && !e.allDay && (e.end ?? 0) <= now.hour;
            const live = isToday && !e.allDay && (e.start ?? 0) <= now.hour && (e.end ?? 0) > now.hour;
            const block = e.type === 'class' || e.type === 'busy';
            // The player's reply is still owed (and the server would take it): marked as Team Hub marks one.
            const reply = playerReplyNeeded(e, viewerId, now);
            const title = eventTitle(e, people, viewerId);
            const mark = rowMark(e);
            const lift = liftFor?.(e);
            // An overlap is said in words under the row, naming what it overlaps; it was a bare amber triangle.
            const clash = flagged.has(e.id) ? (clashOf?.get(e.id) ?? 'Overlaps another event') : null;
            // CAL-6: replies still out on a coach's row, after every other badge (they give way to it).
            const out = countReplies ? repliesOut(e, now) : 0;
            const facts = rowFacts(e, { coach, replies: countReplies, out, over: isPastEvent(e, now), dark: pastSunset(e, sun?.(e.date)) });
            const times = rowTimes(e, false, clock);
            const yours = teamTz ? yourTimeLine(e, teamTz, deviceTz, clock) : null;
            // CAL-12: the player's answer stays on the row as their mark; it lands (wash, crossfade) when just confirmed.
            const mine = answers.get(`${e.id}${e.date}`) ?? null;
            const landedFrom = landings.get(`${e.id}${e.date}`);
            return (
              <Fragment key={`${e.id}${e.date}`}>
                {before.map((g) => (
                  <li key={`away-${g.id}`}>
                    <MovedAwayRow g={g} variant="phone" onOpen={() => onOpen(g.id, g.toDate)} />
                  </li>
                ))}
              <li data-ev-id={e.id} data-ch-saved={landedFrom !== undefined ? '' : undefined}>
                {i === nowAt && nowLine}
                {/* P006-C3: a hold lifts the event's card with its actions; the row keeps its tap. P-4: a coach's movable
                    row is picked up by the hold instead, and opens its peek when let go without moving. */}
                <EventPeek e={e} coach={coach} people={people} onOpen={() => onOpen(e.id, e.date)} lift={lift} onAdjust={onAdjust && (() => onAdjust(e))}>
                  <button data-ctl="CTL-P006-028"
                    type="button"
                    className={`ch-calm-ev is-${e.type}` + (past ? ' is-past' : '') + (live ? ' is-live' : '') + (selId === e.id ? ' is-sel' : '') + (e.cancelled ? ' is-cancelled' : '') + (lift ? ' is-movable' : '') + (liftedId === e.id ? ' is-lifted' : '')}
                    ref={lift ? holdCardStill : undefined}
                    onTouchStart={lift ? () => claimTouch('pending') : undefined}
                    // D-70: opening an event is plain navigation, so it is silent (F-0071).
                    onClick={() => onOpen(e.id, e.date)}
                  >
                    {/* SWP-03 (WCAG 2.5.3 Label in Name): the row is named by the title it shows, then hidden words with its
                        time and state. An aria-label named it in other words than its face ("6:30 7:30 Strength Weight
                        room"), which axe and Voice Control could not match. The time, the line under the title and the
                        badge are for the eye (aria-hidden); the hidden words say them. */}
                    {/* CAL-10: the start over the end with its half; an overnight run names its part ("– 2:00 AM", "Until"). */}
                    <span className="ch-calm-ev__t ch-num" aria-hidden="true">
                      {times.top}
                      {times.end != null && <em>{times.through ? `– ${times.end}` : times.end}</em>}
                    </span>
                    {/* The day's rail: each event sits on it in a seat that says its kind by its picture, brass for a competition. */}
                    <span className="ch-calm-ev__rail" aria-hidden="true">
                      <i className={`ch-calm-ev__seat ch-dot-${e.type}`}>
                        <Icon icon={TYPE_ICON[e.type]} size={15} />
                      </i>
                    </span>
                    <span className="ch-calm-ev__b">
                      {/* Option C (owner pick, 2026-12-16): the title that flies into the event's sheet (lib/sheet-title-flight.ts). */}
                      <b data-ch-sheet-title={e.id}>{dot(title)}</b>
                      <span className="ch-sr-only">{`${roundLabel(e, title).spokenRound}, ${e.allDay ? 'all day' : e.span?.start != null || e.noEnd ? rangeLabel(e, clock) : `${fmtHour(e.start!, true, clock)} to ${fmtHour(e.end!, true, clock)}`}${yours ? `, ${yours}` : ''}${past ? ', ended' : ''}${clash ? `, ${clash.charAt(0).toLowerCase()}${clash.slice(1)}` : ''}${reply ? ', to accept' : ''}${e.cancelled ? ', cancelled' : ''}${out ? `, ${out} not accepted` : ''}${mine === 'accepted' && !reply ? ', accepted' : ''}${e.notInvited ? ', not on your list' : ''}${mark?.aria ?? ''}${facts.said}`}</span>
                      {/* A class's code is already in its title ("Priya · STAT 201"), so its line names only the room. */}
                      <span className={mark?.sub ? 'ch-calm-ev__sub' : undefined} aria-hidden="true">
                        {mark?.sub ?? (block && e.busyOnly ? 'Busy' : e.prospect ? 'Prospect' : e.type === 'busy' ? 'Your busy time' : [roundLabel(e, title).caption, e.location, e.notInvited && 'Not on your list'].filter(Boolean).join(' · '))}
                      </span>
                      {/* CAL-11: the device is in another zone: its reading of the start, under the place. */}
                      {yours && (
                        <span className="ch-calm-ev__yours ch-num" aria-hidden="true">
                          {yours}
                        </span>
                      )}
                      {clash && (
                        <span className="ch-calm-ev__clash" aria-hidden="true">
                          <Icon icon={TriangleAlert} size={13} />
                          {dot(clash)}
                        </span>
                      )}
                      {/* The event that leads the day has them on its card above. */}
                      {deck !== e && <RowFacts facts={facts} out={out} due={e.date === now.date} />}
                    </span>
                    {reply ? (
                      // Accept is the action on this row; an overlap reads on its own line under the place.
                      <Badge tone="warning" decorative>
                        Accept
                      </Badge>
                    ) : e.cancelled ? (
                      <Badge tone="warning" decorative>
                        Cancelled
                      </Badge>
                    ) : mark ? (
                      // A live event that moved shows Moved, not Now, until Got it (P-14).
                      <MarkBadge change={mark.change} decorative />
                    ) : live ? (
                      <Badge tone="accent" decorative>
                        Now
                      </Badge>
                    ) : mine === 'accepted' ? (
                      <AnswerMark from={landedFrom} />
                    ) : null}
                  </button>
                </EventPeek>
                {nowLast && i === timed.length - 1 && nowLine}
              </li>
              </Fragment>
            );
          })}
          {gone
            .filter((g) => !timed.some((x) => (g.fromStart ?? -1) <= (x.allDay ? -1 : (x.start ?? 0))))
            .map((g) => (
              <li key={`away-${g.id}`}>
                <MovedAwayRow g={g} variant="phone" onOpen={() => onOpen(g.id, g.toDate)} />
              </li>
            ))}
        </ol>
        )}
        </>
      )}
      {closing && counts && <DayAfter counts={counts} />}
    </>
  );
}

/**
 * CAL-12, with the owner's accept (2026-12-03: "just put accept or acknowledge"): a player's accepted event reads
 * a round green check on its row, "Accepted" to VoiceOver (the row's hidden words). When the re-read has just confirmed it (`from`), the Accept badge and the check share the slot and
 * crossfade on the quick beat on the iOS curve; Reduce Motion keeps the fade (no scale anywhere), Animations off makes
 * it instant (the tokens go to 0). An older Maybe or Can't make it shows no mark (the player UI has no such choice now).
 */
function AnswerMark({ from }: { from?: ChRsvp }) {
  const badge = (accepted: boolean) =>
    accepted ? (
      <span className="ch-calm-ev__mark" aria-hidden="true">
        <Icon icon={Check} size={16} />
        <span className="ch-sr-only">Accepted</span>
      </span>
    ) : (
      <Badge tone="warning" decorative>
        Accept
      </Badge>
    );
  if (from === undefined || from === 'accepted') return <span className="ch-calm-ev__mine">{badge(true)}</span>;
  return (
    <span className="ch-calm-ev__mine is-landing">
      <span className="ch-calm-ev__mine-out">{badge(false)}</span>
      <span className="ch-calm-ev__mine-in">{badge(true)}</span>
    </span>
  );
}

/**
 * CAL-5: today's on-deck card, above the day's rows (they keep theirs): the event that is on, its time and place, the
 * attendance so far, and Take attendance, which opens the Attendance panel. The counts are the panel's own read; before
 * it has read this event the card says who is invited. Once every mark is saved it quiets ("12 marked · 11 here") and its
 * key steps down; after the event it leaves. Opening it is navigation, so it is silent.
 */
function OnDeck({ e, now, people, phase, tally, clock, onAttend, facts }: { /** Who is coming and the plan, as on a row. */ facts: ReactNode; e: ChCalEvent; now: ChNow; people: Map<string, ChCalPerson>; phase: 'now' | 'next' | 'ended'; tally: ChAttendanceTally | null; clock: ChClock; onAttend: (e: ChCalEvent) => void }) {
  const invited = e.people.length;
  const settled = !!tally && tally.marked >= tally.invited;
  const word = phase === 'now' ? 'Now' : phase === 'next' ? 'Next' : 'Just ended';
  const counts = settled ? `${tally.marked} marked · ${tally.here} here` : tally ? `${invited} invited · ${tally.marked} marked` : `${invited} invited`;
  return (
    <section className={'ch-calm-deck' + (settled ? ' ch-br-rim is-settled' : ' ch-br-frame')} aria-label={`${word}: ${e.title}`}>
      <div className="ch-calm-deck__when ch-num">
        <span className="ch-calm-deck__phase">{word}</span> · {rangeLabel(e, clock)}
        {e.location ? ` · ${e.location}` : ''}
      </div>
      <b className="ch-calm-deck__title">{e.title}</b>
      <DeckRun e={e} now={now} people={people} phase={phase} />
      {facts}
      <div className="ch-calm-deck__foot">
        <span className="ch-num">{counts}</span>
        <Button data-ctl="CTL-P006-172" size="sm" variant={settled ? 'ghost' : 'primary'} leftIcon={ClipboardCheck} feel={null} onClick={() => onAttend(e)}>
          {settled ? 'Attendance' : 'Take attendance'}
        </Button>
      </div>
    </section>
  );
}
