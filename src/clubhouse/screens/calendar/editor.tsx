'use client';

import { plural } from '../../lib/plural';
import { CalendarPlus, Check, Copy, RotateCw, Info, Trash2, TriangleAlert, UserRound, Users } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { createGolfEvent, deleteGolfEvent, deleteGolfEventPermanently, updateGolfEvent } from '@/app/golf/actions/calendar-events';
import { createTournamentFromCalendar } from '@/app/golf/actions/tournaments-calendar';
import { useRouter } from 'next/navigation';
import { readPracticeOnEvent, type PracticeOnEventResult } from '@/app/golf/actions/practice-event';
import { createRecurringEvent, deleteRecurringEvent, editRecurringEvent } from '@/app/golf/actions/recurring-events';
import { createCalendarFeed, deleteCalendarFeed, getCalendarFeeds, regenerateCalendarFeed } from '@/app/golf/actions/calendar-feeds';
import { generateOccurrences, serializeRecurrenceRule, type RecurrenceRule } from '@/lib/golf/recurrence';
import { offsetMinutesFor } from '@/lib/golf/timezone';
import { Avatar } from '../../ui/Avatar';
import { AVAILABILITY_WORD } from '../roster/format';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { TimeField } from '../../ui/TimeField';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import { Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { forgetLiveFeed, openInCalendar, opensWebcal, webcalUrl } from './add-to-calendar';
import { normalise, useAction } from '../../lib/use-action';
import { newRequestId } from '../../data/recruiting-shape';
import { chReport, chTrail } from '../../lib/track';
import { haptic } from '../../lib/haptics';
import { useChPhone } from '../../lib/use-phone';
import { useChClock } from '../../lib/use-clock';
import { clockAxisLabel, restyleClock } from '../../lib/clock-format';
import { TYPE_LABEL, addDays, busyFor, coachBlocksOn, dayNum, dayWindow, dowOf, fmtHour, isPastEvent, monthName, overlaps, listedCount, lastPracticeWindow, openTimes, rangeLabel, rsvpCounts, seedWindow, weekDates, type ChCalEvent, type ChCalPerson, type ChCalType } from './model';
import { freeCheck, freeWords, playerWord, seriesWords, splitDates, type ChClassTerms, type ChFreeWords } from './free-check';
import { useFreeDates } from './use-free-dates';
import type { checkFreeDates } from '../../data/free-dates';
import { useLinkedTrip } from './extras';
import { TYPE_ICON } from './views';
import { tournamentSavedToast, TournamentSaveNotice, TournamentSection, type TrackBlock } from './editor-tournament';
import { LIVE_WRITES, type ChQWrites } from '../qualifiers/writes';
import { setupDays, titleStem } from '../tournaments/setup-groups';
import { initialTourState, receiptSentence, LOCK_NOT_SAVED, TIEBREAK_NOT_SAVED, toCreatePayload, tourStateFromDays, validate, type ChTourErrors, type ChTourState } from '../tournaments/fields/rounds-model';
import { refusalNotice, type TournamentRefusal } from '../tournaments/fields/refusals';
import { Input, Textarea } from '../../ui/Input';
import { SaveFailed, usePopupSave, type ChSaveFailure } from './save-failed';
import { loadOf } from './panel-model';
import { Seat, Share, WeekLoad } from './panel-widgets';
import { Settle } from './settle';
import { DraftKept, DraftOffer } from '../../ui/DraftOffer';
import { useLocalDraft } from '../../lib/use-local-draft';
import { formatClock } from '../../lib/dates';

const EDIT_TYPES: ChCalType[] = ['practice', 'qualifier', 'tournament', 'meeting', 'travel', 'other'];

/** From whole minutes, so a time off the quarter hour can't come out as 16:60. */
const toHHMM = (h: number) => {
  const m = Math.round(h * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const fromHHMM = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return (h ?? 0) + (m ?? 0) / 60;
};
/** Quarter hours, for a time placed by dragging. A typed time stays as it was typed (CAL-C49). */
const snap = (h: number) => Math.round(h * 4) / 4;
/**
 * The last minute of a day (11:59 PM). A time of day is sent as HH:MM, so an end of 24:00 or later is refused by the
 * server as "Time must be HH:MM": a 10 PM start keeping its two hours ended at 24:00, showed "Pick a time" with "120 min"
 * beside it, and failed only at Publish (calendar audit F4).
 */
const DAY_END = 23 + 59 / 60;
/** A wall-clock date and HH:MM moved by `minutes`, across midnight when it has to be. */
function shiftWall(date: string, time: string, minutes: number): { date: string; time: string } {
  if (!minutes) return { date, time };
  const total = Math.round(fromHHMM(time) * 60) + minutes;
  const days = Math.floor(total / 1440);
  const m = ((total % 1440) + 1440) % 1440;
  return { date: addDays(date, days), time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` };
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
/** Extra days a multi-day all-day event covers after its first: 2 for 16–18 October. */
const spanDays = (e: ChCalEvent | null | undefined) => (e?.span ? daysBetween(e.span.from, e.span.to) : 0);
/** A timed event over several days (the loader gives each day's entry the whole run's start and end): any day's entry edits the run. */
const timedRun = (e: ChCalEvent | null | undefined): e is ChCalEvent & { span: { from: string; to: string; start: number; end: number } } =>
  !!e && !e.allDay && e.span?.start != null && e.span.end != null;
/** What the editor opens on for an event: a timed run starts on its first day at its first day's start and ends on its last day at its end. */
function runOf(e: ChCalEvent): { date: string; win: [number, number]; extra: number } | null {
  if (!timedRun(e)) return null;
  // A run that ends at midnight is held as 24:00 on its last day: the editor writes it as 00:00 the day after.
  const midnight = e.span.end >= 24;
  return { date: e.span.from, win: [e.span.start, midnight ? 0 : e.span.end], extra: spanDays(e) + (midnight ? 1 : 0) };
}

type Repeat = 'none' | 'weekly' | 'weekdays';
/** The rule a repeating event is saved with, and the one its dates are checked with: one definition, so they are the same dates. */
const repeatRule = (repeat: Exclude<Repeat, 'none'>, date: string, until: string, moreDays: number[]): RecurrenceRule => ({
  frequency: 'weekly',
  weekdays: repeat === 'weekdays' ? [1, 2, 3, 4, 5] : weeklyDays(date, moreDays),
  until,
});
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** A weekly event's days, Sunday first: the first date's own day, always, and the ones picked beside it. */
const weeklyDays = (date: string, moreDays: number[]) => [...new Set([weekdayOf(date), ...moreDays])].sort((a, b) => a - b);
/** "Tue", "Tue and Thu", "Mon, Wed and Fri". */
const listDays = (days: number[]) => new Intl.ListFormat('en-GB').format(days.map((d) => WEEKDAYS[d]!.slice(0, 3)));

/** P-5: a tournament made from the editor, for the calendar's optimistic blocks (4.2). */
export interface ChTournamentSaved {
  tournamentId: string;
  version: number;
  name: string;
  rounds: { roundNumber: number; eventId: string }[];
  state: ChTourState;
  invited: string[];
  rsvp: boolean;
  notes: string | null;
  fromEventId: string | null;
}
type Scope = 'this' | 'thisAndFuture' | 'all';

export interface EditorSeed {
  event: ChCalEvent | null;
  proposal?: [number, number];
  date?: string;
  /** A new event's type and invitees (Roster's Plan 1:1). Ids the Calendar doesn't list are dropped, never widened to the team. */
  type?: ChCalType;
  invite?: string[];
  /** Duplicate (the event's More menu): a new event with this one's title, type, day, time, place, notes and invitees. */
  copyOf?: ChCalEvent;
  /** P-5 E4: the inspector's Set up on an untracked tournament event opens the editor with Track already on. */
  track?: boolean;
  /** Reopened after a publish drawn at once failed (F-0029): the same event keeps its request id, so a Retry can't make it twice. */
  resend?: boolean;
}

function FindTime({
  rows,
  events,
  date,
  win,
  setWin,
  ignoreId,
  people,
}: {
  rows: string[];
  events: ChCalEvent[];
  date: string;
  win: [number, number];
  setWin: (w: [number, number]) => void;
  ignoreId?: string;
  people: Map<string, ChCalPerson>;
}) {
  const clock = useChClock();
  const ref = useRef<HTMLDivElement | null>(null);
  const grab = useRef<number | null>(null);
  // The kind of pointer that last pressed a lane. A finger only moves the time once it lifts without scrolling (a click):
  // moved on the touch, a scroll of the sheet that began on a lane carried the event to wherever the finger landed.
  const laneTouch = useRef(false);
  const [FROM, TO] = useMemo(() => dayWindow(events), [events]);
  const len = win[1] - win[0];
  const pct = (h: number) => ((h - FROM) / (TO - FROM)) * 100;
  const toH = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    return snap(FROM + ((x - r.left) / r.width) * (TO - FROM));
  };
  const clamp = (s: number) => Math.min(Math.max(s, FROM), TO - len);
  const move = (s: number) => {
    const c = clamp(s);
    if (c !== win[0]) {
      haptic('select');
      setWin([c, c + len]);
    }
  };
  const onDown = (e: PointerEvent<HTMLSpanElement>) => {
    laneTouch.current = false;
    e.preventDefault();
    e.stopPropagation();
    grab.current = toH(e.clientX) - win[0];
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (grab.current == null) return;
    move(toH(e.clientX) - grab.current);
  };
  const onKey = (e: KeyboardEvent<HTMLSpanElement>) => {
    const d = e.key === 'ArrowRight' ? 0.25 : e.key === 'ArrowLeft' ? -0.25 : 0;
    if (!d) return;
    e.preventDefault();
    move(win[0] + d * (e.shiftKey ? 4 : 1));
  };
  const ticks: number[] = [];
  for (let h = FROM; h <= TO; h += 3) ticks.push(h);
  const shown = rows.slice(0, 6);
  // The band's place as a share of the lane, drawn as a transform (calendar.css), so a new quarter glides (CAL-C63).
  const bandAt = { '--ch-band-at': pct(win[0]), width: `${pct(win[1]) - pct(win[0])}%` } as CSSProperties;
  return (
    <div className="ch-cal-ft">
      <div className="ch-lanes">
        <span />
        <div className="ch-lanes__axis" aria-hidden="true">
          {ticks.map((h) => (
            <span key={h} style={{ left: `${pct(h)}%` }}>
              {clockAxisLabel(h, clock)}
            </span>
          ))}
        </div>
        {shown.map((pid, i) => (
          <div key={pid} style={{ display: 'contents' }}>
            <span className="ch-lanes__who">{people.get(pid)?.name.split(' ')[0] ?? 'Player'}</span>
            {/* A pointer shortcut to place the time; the keyboard moves it with the band, the lane's slider. */}
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- see above */}
            <div data-ctl="CTL-P006-068"
              className="ch-lane"
              ref={i === 0 ? ref : undefined}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('.ch-cal-ft__band')) return;
                laneTouch.current = e.pointerType === 'touch';
                if (!laneTouch.current) move(toH(e.clientX) - len / 2);
              }}
              onClick={(e) => {
                if (!laneTouch.current || (e.target as HTMLElement).closest('.ch-cal-ft__band')) return;
                laneTouch.current = false;
                move(toH(e.clientX) - len / 2);
              }}
            >
              {busyFor(events, pid, date, ignoreId).map((b) => {
                const rangeOf = (x: ChCalEvent) => `${fmtHour(x.start!, true, clock)} to ${fmtHour(x.end!, true, clock)}`;
                const hit = overlaps(win, [b.start!, b.end!]);
                return (
                  <span
                    key={b.id}
                    className={`ch-lane__b ${b.type === 'class' ? 'is-busy' : 'is-ev'}${hit ? ' is-clash' : ''}`}
                    style={{ left: `${pct(Math.max(FROM, b.start!))}%`, width: `${pct(Math.min(TO, b.end!)) - pct(Math.max(FROM, b.start!))}%` }}
                  >
                    <span className="ch-lane__t" title={`${b.title}, ${rangeOf(b)}`}>
                      <span aria-hidden="true">{b.type === 'class' ? 'Class' : b.title}</span>
                      <span className="ch-sr-only">{`${b.title}, ${rangeOf(b)}`}</span>
                    </span>
                  </span>
                );
              })}
              {i === 0 ? (
                <span data-ctl="CTL-P006-069"
                  className="ch-lane__b is-prop ch-cal-ft__band"
                  style={bandAt}
                  role="slider"
                  tabIndex={0}
                  aria-label="Event time"
                  aria-valuemin={FROM}
                  aria-valuemax={TO - len}
                  aria-valuenow={win[0]}
                  aria-valuetext={`${fmtHour(win[0], true, clock)} to ${fmtHour(win[1], true, clock)}`}
                  onPointerDown={onDown}
                  // CH-6602: the band follows the finger or pointer as it is dragged.
                  onPointerMove={onMove}
                  onPointerUp={() => (grab.current = null)}
                  onPointerCancel={() => (grab.current = null)}
                  onKeyDown={onKey}
                />
              ) : (
                <span className="ch-lane__b is-prop" style={bandAt} aria-hidden="true" />
              )}
            </div>
          </div>
        ))}
      </div>
      {rows.length > 6 && <p className="ch-in__quiet" style={{ marginTop: 8 }}>{rows.length - 6} more invitees checked in the line below</p>}
    </div>
  );
}

/** The three nearest the time in the form, in the day's order. */
const nearTimes = (times: Array<[number, number]>, at: number) => [...times].sort((a, b) => Math.abs(a[0] - at) - Math.abs(b[0] - at)).slice(0, 3).sort((a, b) => a[0] - b[0]);

/** The times that day nothing known stands in the way of, for everyone invited; pressing one sets it. */
function OpenTimes({ events, terms, invited, date, ignoreId, after, win, setWin }: { events: ChCalEvent[]; /** Null when the classes didn't load. */ terms: ChClassTerms | null; invited: string[]; date: string; ignoreId?: string; /** Today: nothing that has gone by. */ after: number; win: [number, number]; setWin: (w: [number, number]) => void }) {
  const clock = useChClock();
  const len = win[1] - win[0];
  const times = useMemo(
    () => nearTimes(openTimes(events, invited, date, len, ignoreId, Math.max(win[0], Math.ceil(after * 4) / 4), 99).filter((t) => t[0] >= after), win[0]),
    // Nearest the time it had when the day, the length or the list last changed: a press or a drag never moves the keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, invited, date, len, ignoreId, after],
  );
  // What holds for the whole day whatever the hour: who is gone, and what could not be checked. "Everyone" only when neither.
  const day = freeCheck({ events, terms, invited, date, win: times[0] ?? win, ignoreId });
  const rest = invited.length - day.away.length;
  const unsure = !terms || day.unscheduled.length > 0 || day.trips.length > 0;
  if (!rest) return null;
  const word = !times.length ? 'No open time this long that day.' : `${unsure ? 'No clash found' : 'Open'} for ${day.away.length ? `the other ${rest}` : 'everyone'}`;
  return (
    <div className="ch-pw-open">
      <span>{unsure && times.length && !day.away.length ? 'Times with no clash found' : word}</span>
      {times.length > 0 && (
        <div className="ch-pw-open__t" role="group" aria-label="Open times">
          {times.map((t) => (
            <button key={t[0]} type="button" data-ctl="CTL-P006-246" className="ch-pw-open__b ch-num" aria-pressed={t[0] === win[0] && t[1] === win[1]} onClick={() => (haptic('select'), setWin(t))}>
              {rangeLabel({ allDay: false, start: t[0], end: t[1] }, clock)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type EditorValues = { title: string; type: ChCalType; date: string; win: [number, number]; allDay: boolean; repeat: Repeat; moreDays: number[]; loc: string; notes: string; invited: string[]; rsvp: boolean; /** Days after the first. */ extra?: number };
/** A new event's draft (KB-4): the editor's values, the repeat's end and the run's length. The tournament details are not kept. */
type EventDraft = Omit<EditorValues, 'moreDays'> & { until: string; extraDays: number; /** Not on drafts kept before the days could be picked. */ moreDays?: number[] };

/** The editor's values as one comparable string, so edits can be told from a look. */
function snapshot(v: EditorValues): string {
  // A fixed field order, so the same values always make the same string.
  return JSON.stringify([v.title.trim(), v.type, v.date, v.win, v.allDay, v.repeat, v.repeat === 'weekly' ? weeklyDays(v.date, v.moreDays) : [], v.loc.trim(), v.notes.trim(), [...v.invited].sort(), v.rsvp, v.extra ?? 0]);
}

/** An event's own values as the editor shows them (an edit opens on these, and a newer version is compared with them). */
function valuesOf(e: ChCalEvent): Omit<EditorValues, 'repeat' | 'moreDays'> & { extra: number } {
  const run = runOf(e);
  return {
    title: e.title,
    type: (e.type === 'class' ? 'practice' : e.type) as ChCalType,
    // Each day of a multi-day event is its own entry; the event starts on the span's first day, not the one clicked.
    date: run?.date ?? e.span?.from ?? e.date,
    win: run?.win ?? [e.start ?? 8, e.end ?? 17],
    allDay: e.allDay,
    loc: e.location ?? '',
    notes: e.notes ?? '',
    invited: e.people,
    rsvp: e.rsvpRequired,
    extra: run?.extra ?? spanDays(e),
  };
}
const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

export function EventEditor({
  seed,
  onClose,
  onSaved,
  events,
  people,
  peopleError = false,
  timezone,
  today,
  nowHour,
  tournamentsEnabled = false,
  teamId,
  courseWrites = LIVE_WRITES,
  onTournamentSaved,
  provisional,
  range = null,
  classTerms = null,
  checkDates,
}: {
  seed: EditorSeed | null;
  onClose: () => void;
  /** `from`: the opening it was sent from, which by then may not be the one on the page. */
  onSaved: (date: string, from: EditorSeed | null) => void;
  /**
   * A new single event is drawn the moment it is published (F-0029): `add` puts its block on the calendar and closes the
   * editor, and returns the undo; a failure takes the block back and `reopen` opens the editor on what was typed.
   */
  provisional?: { add: (e: ChCalEvent, from: EditorSeed | null) => () => void; reopen: (e: ChCalEvent) => void };
  events: ChCalEvent[];
  people: ChCalPerson[];
  /** The roster didn't load: the invite list is unknown, never "no players" (C-21). */
  peopleError?: boolean;
  timezone: string;
  today: string;
  /** The hour now on the team's clock, so a new event today opens after it (P006 D3). */
  nowHour?: number;
  /** P-5: the tournament tables answered: choosing Tournament opens the tournament section. Otherwise a plain event. */
  tournamentsEnabled?: boolean;
  /** P-5: the calendar's team, which a tournament is made on (D-81: one tournament per team). */
  teamId?: string;
  /** P-5: the course picker's reads (the qualifiers' live set; the preview and tests pass their own). */
  courseWrites?: Pick<ChQWrites, 'courses' | 'tees'>;
  /** P-5: a tournament landed: its rounds, for the calendar's optimistic blocks. */
  onTournamentSaved?: (saved: ChTournamentSaved) => void;
  /** The days `events` holds. A date outside them is asked of the server, never called free (CAL-C09). Null: all of them. */
  range?: { from: string; to: string } | null;
  /** The terms each player has classes saved for (CAL-C08); null when the classes didn't load. */
  classTerms?: ChClassTerms | null;
  /** The read for later dates; tests pass their own. */
  checkDates?: typeof checkFreeDates;
}) {
  // calendar-04: once the server refuses a save because the event changed, the version it changed to is what this edit
  // is of. `caught` belongs to one opening, so the next event never starts from it.
  const [caught, setCaught] = useState<{ seed: EditorSeed; event: ChCalEvent } | null>(null);
  const base = (caught && caught.seed === seed ? caught.event : seed?.event) ?? null;
  /** The refused save: waiting for the newer event, then what it changed, or that it is no longer on these days. */
  const [behind, setBehind] = useState<{ seed: EditorSeed; events: ChCalEvent[]; changes: string[] | null; gone: boolean } | null>(null);
  const resent = useRef<EditorSeed | null>(null);
  const open = seed != null;
  const phone = useChPhone();
  const clock = useChClock();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ChCalType>('practice');
  const [date, setDate] = useState(today);
  const [win, setWin] = useState<[number, number]>([15.5, 17.5]);
  const [allDay, setAllDay] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [until, setUntil] = useState(addDays(today, 56));
  /** A weekly event's days beside the first date's own. */
  const [moreDays, setMoreDays] = useState<number[]>([]);
  const [loc, setLoc] = useState('');
  const [notes, setNotes] = useState('');
  const [invited, setInvited] = useState<string[]>([]);
  // Require RSVP: off unless the coach turns it on (owner, 2026-10-08). Off, players get no notification and no reply
  // controls; the event is still on every invitee's calendar.
  const [rsvp, setRsvp] = useState(false);
  const [scope, setScope] = useState<Scope>('this');
  // A multi-day all-day event keeps its length through an edit, a move or a Duplicate (CAL-06).
  const [extraDays, setExtraDays] = useState(0);
  const [touched, setTouched] = useState(false);
  const [endPicked, setEndPicked] = useState(false);
  // What the editor opened with, to tell edits from a look (CH-6503).
  const [baseline, setBaseline] = useState('');
  const [discarding, setDiscarding] = useState(false);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const router = useRouter();
  // P-5: the tournament section. `trackPref` is the coach's own answer; until they give one, Track is on for a new
  // event or a type change and off for a legacy tournament event (4.1.3).
  const [trackPref, setTrackPref] = useState<boolean | null>(null);
  const [tour, setTour] = useState<ChTourState>(() => initialTourState(today));
  const [tourBaseline, setTourBaseline] = useState('');
  const [tourNote, setTourNote] = useState<{ code: string; text: string; refusal: TournamentRefusal; tournamentId?: string } | null>(null);
  const [said, setSaid] = useState('');
  const section = useRef<HTMLElement | null>(null);

  // The editor seeds once per opening. A page re-read that lands while it is open (a slower refresh, a Retry
  // elsewhere) brings the same team in new arrays, and seeding again would wipe what the coach has typed.
  const latest = useRef({ people, today, events, nowHour });
  useEffect(() => {
    latest.current = { people, today, events, nowHour };
  }, [people, today, events, nowHour]);
  useEffect(() => {
    if (!seed) return;
    const { people, today, events, nowHour } = latest.current;
    const e = seed.event;
    const c = seed.copyOf;
    const run = e ? runOf(e) : c ? runOf(c) : null;
    const init = e
      ? { ...valuesOf(e), ...(seed.proposal ? { win: seed.proposal } : {}) }
      : c
        ? {
            title: c.title,
            type: (c.type === 'class' ? 'practice' : c.type) as ChCalType,
            date: seed.date ?? c.span?.from ?? c.date,
            win: (run?.win ?? [c.start ?? 8, c.end ?? 17]) as [number, number],
            allDay: c.allDay,
            loc: c.location ?? '',
            notes: c.notes ?? '',
            // Invitees the Calendar no longer lists (a player who left) are dropped, never widened to the team.
            invited: c.people.filter((id) => people.some((p) => p.id === id)),
            rsvp: c.rsvpRequired,
          }
        : (() => {
            const date = seed.date ?? today;
            const invited = seed.invite ? seed.invite.filter((id) => people.some((p) => p.id === id)) : people.map((p) => p.id);
            const type = seed.type ?? ('practice' as ChCalType);
            const now = { date: today, hour: nowHour ?? 0 };
            return {
              title: '',
              type,
              date,
              // CAL-8: a window drawn on the week is the new event's; otherwise a practice takes the last one's times
              // (CAL-C18), and failing that the first free window.
              win: seed.proposal ?? (type === 'practice' ? lastPracticeWindow(events, invited, date, now) : null) ?? seedWindow(events, invited, date, now),
              allDay: false,
              loc: '',
              notes: '',
              invited,
              rsvp: false,
            };
          })();
    // A tournament entered as one entry a day ("Fall Classic · R1" to "R3") is set up whole: each day keeps its own entry.
    // One save writes one place, set of notes, invites and reply rule to every day, so days that differ are never set up together.
    const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
    const says = (x: ChCalEvent) => JSON.stringify([x.notes ?? '', x.location ?? '', x.rsvpRequired, [...x.people].sort()]);
    const open = events.filter((x) => x.type === 'tournament' && !x.round && !x.seriesId && !x.cancelled);
    const days = e?.type === 'tournament' && !e.round ? setupDays(open.map((x) => ({ id: x.id, title: x.title, date: x.span?.from ?? x.date, end: x.span?.to, tee: x.allDay || x.start == null ? null : hhmm(x.start), says: says(x) })), e.id) : [];
    const group = days.every((d) => d.says === days[0]!.says) ? tourStateFromDays(days) : null;
    if (group && seed.track) init.title = titleStem(init.title);
    setTitle(init.title);
    setType(init.type);
    setDate(init.date);
    setWin(init.win);
    setAllDay(init.allDay);
    setLoc(init.loc);
    setNotes(init.notes);
    setInvited(init.invited);
    setRsvp(init.rsvp);
    // A drag-to-move proposal is already a change worth keeping.
    // A reopened publish (F-0029) is unsaved work: closing it asks first, as before it was sent.
    // A window drawn for a new event (CAL-8) is only where it goes: closing it untouched asks nothing.
    setBaseline((seed.proposal && e) || seed.resend ? '' : snapshot({ ...init, repeat: 'none', moreDays: [], extra: run?.extra ?? spanDays(e ?? c) }));
    setDiscarding(false);
    setRepeat('none');
    setMoreDays([]);
    setUntil(addDays(init.date, 56));
    setScope('this');
    setExtraDays(run?.extra ?? spanDays(e ?? c));
    setTouched(false);
    setEndPicked(false);
    const first = run?.date ?? (e ?? c)?.span?.from ?? init.date;
    const nextTour = group ?? initialTourState(first, addDays(first, run?.extra ?? spanDays(e ?? c)));
    setTour(nextTour);
    setTourBaseline(JSON.stringify(nextTour));
    setTrackPref(seed.track ?? null);
    setTourNote(null);
    setSaid('');
    setBehind(null);
  }, [seed]);

  const moved = !!base && !!seed?.proposal && (seed.proposal[0] !== base.start || seed.proposal[1] !== base.end);
  const series = !!base?.seriesId;
  // An overnight event is loaded ending at 24:00 on its first day. Its stored end is kept unless the coach picks a new one.
  // Its real end isn't loaded, so it can't move with the start: moving the day asks for a new end time instead.
  // A timed run over several days (the loader gives its real end) is not one of these: it keeps its days and its end.
  const isRun = !!(timedRun(base) || timedRun(seed?.copyOf)) && extraDays > 0;
  const overnight = !!base && !isRun && !base.allDay && (base.end ?? 0) >= 24 && !allDay && win[1] >= 24;
  const keepEnd = overnight && date === base!.date;
  const needsEnd = overnight && !keepEnd;
  /** The event has no end (CAL-C56): `win` holds the hour it is drawn as, which is saved only once the coach picks an end. */
  const noEnd = !!(base ?? seed?.copyOf)?.noEnd && !endPicked && !allDay && !extraDays;
  /** Timed, over several days: its end is a time on a later day, so it may read earlier than the start. */
  const multiTimed = isRun && !allDay;
  const endDate = (allDay || multiTimed) && extraDays ? addDays(date, extraDays) : date;
  // A run edited without touching its days or times keeps its stored end, as an untouched overnight end is kept: the
  // end is sent only when the coach changed when it is.
  const baseRun = base ? runOf(base) : null;
  const runKept = multiTimed && !!baseRun && date === baseRun.date && win[0] === baseRun.win[0] && win[1] === baseRun.win[1] && extraDays === baseRun.extra;
  // A run over several days isn't checked against one day's classes, as an all-day event isn't.
  const checked = open && !allDay && !multiTimed && invited.length > 0 && win[1] > win[0];
  const repeating = !base && repeat !== 'none';
  // Every date a repeating event will land on is checked, by the rule it is saved with; the ones not loaded, on the server.
  const dates = useMemo(() => (repeating ? generateOccurrences(date, repeatRule(repeat, date, until, moreDays)) : [date]), [repeating, repeat, date, until, moreDays]);
  const { here, later } = useMemo(() => splitDates(dates, range), [dates, range]);
  const asked = useFreeDates(checked ? later : [], invited, win, base?.id, checkDates);
  const checks = [...here.map((d) => freeCheck({ events, terms: classTerms, invited, date: d, win, ignoreId: base?.id })), ...asked.checks];
  const verify = ((): ChFreeWords => {
    if (!invited.length) return { tone: 'quiet', text: 'Invite players to check their schedules.' };
    if (allDay) return { tone: 'quiet', text: 'All-day events aren’t checked against classes.' };
    if (multiTimed) return { tone: 'quiet', text: 'Events over several days aren’t checked against classes.' };
    if (!checked) return { tone: 'quiet', text: 'Pick an end after the start to check schedules.' };
    const classesRead = classTerms != null || !here.length;
    if (dates.length > 1) return seriesWords(checks, dates.length, { invited: invited.length, classesRead, pending: asked.pending, failed: asked.failed });
    if (!checks[0]) return { tone: 'quiet', text: asked.failed ? 'Schedules for this date couldn’t be checked.' : dates.length ? 'Checking schedules for this date.' : 'No dates to check. Pick a later end date.' };
    const words = freeWords(checks[0], invited.length, byId, classesRead);
    // An edit to more of a series is checked on the date in the form only, so it never reads as clear for the rest.
    return series && scope !== 'this' ? { tone: words.tone === 'ok' ? 'quiet' : words.tone, text: `${words.text} Only this date was checked.` } : words;
  })();
  // The coach's own blocked time is part of the check too (only a coach's calendar carries it): it was left out, so an
  // event could be published over a block the coach had set with no word (calendar audit F13).
  const blockedAt = allDay || multiTimed ? [] : coachBlocksOn(events, date, base?.id).filter((b) => overlaps(win, [b.start!, b.end!]));
  const week = useMemo(() => {
    const days = weekDates(date);
    return range && days[0]! >= range.from && days[6]! <= range.to ? loadOf(events, days, base?.id) : null;
  }, [date, range, events, base?.id]);
  // P-5: the tournament section (4.1). Track off, or the flag off, leaves every field below as it was.
  const tourOn = tournamentsEnabled && type === 'tournament';
  const legacyTour = !!base && base.type === 'tournament';
  const trackBlock: TrackBlock = base?.seriesId ? 'series' : base?.cancelled ? 'cancelled' : null;
  const tracked = tourOn && !trackBlock && (trackPref ?? !legacyTour);
  const tourState: ChTourState = { ...tour, name: title };
  const tourErrors: ChTourErrors = tracked ? validate(tourState) : {};
  const orphanRound = tracked && legacyTour && tour.rounds.every((r) => !r.eventId) ? /\s·\sR(\d)$/.exec(base!.title)?.[1] : undefined;
  // Who this save takes off the event. Until 23 Dec 2026 they weren't told, and found out by turning up: the coach now
  // picks "Save and tell" or a plain "Save" (CAL-C44). An event that is over has no one to tell.
  const takenOff = base ? base.people.filter((p) => !invited.includes(p)) : [];
  const asksToTell = !tracked && takenOff.length > 0 && ((!!base?.seriesId && scope !== 'this') || !isPastEvent({ date: endDate, allDay, end: win[1] }, { date: today, hour: nowHour ?? 0 }));
  const primary = tracked ? (base ? 'Set up tournament' : 'Create tournament') : !base ? 'Add event' : asksToTell ? 'Save' : moved ? 'Move event' : 'Save changes';
  const invalidTitle = !tracked && !title.trim();
  // An end past the day's last minute can't be sent as a time of day (F4). An overnight event left as it was keeps its
  // stored end and sends none (keepEnd), and one moved to another day already asks for a new end (needsEnd).
  const pastDayEnd = !tracked && !allDay && !multiTimed && !keepEnd && !needsEnd && win[1] > DAY_END;
  const invalidTime = !tracked && ((!allDay && !multiTimed && win[1] <= win[0]) || needsEnd || pastDayEnd);
  const timeError = (touched && invalidTime) || pastDayEnd;
  const minutes = Math.round((win[1] - win[0]) * 60);
  const whenLabel = multiTimed
    ? `${dowOf(date)}, ${monthName(date).slice(0, 3)} ${dayNum(date)} ${fmtHour(win[0], true, clock)} – ${dowOf(endDate)}, ${monthName(endDate).slice(0, 3)} ${dayNum(endDate)} ${fmtHour(win[1], true, clock)}`
    : `${dowOf(date)}, ${monthName(date).slice(0, 3)} ${dayNum(date)}${endDate !== date ? ` – ${dowOf(endDate)}, ${monthName(endDate).slice(0, 3)} ${dayNum(endDate)}` : ''} · ${allDay ? 'All day' : noEnd ? fmtHour(win[0], true, clock) : rangeLabel({ allDay: false, start: win[0], end: win[1] }, clock)}`;

  // One request id per opening of the editor and set of contents: the same form with the same contents sends the
  // same id, whether the toast's Retry replays it or Publish is pressed again, so a reply that was lost after the
  // server stored the event cannot publish it a second time (and invite and notify everyone twice). Changing the
  // contents is a different event and gets a new id, and so does opening the editor again.
  const attempt = useRef<{ seed: EditorSeed | null; sig: string; id: string } | null>(null);
  const requestIdFor = (payload: unknown) => {
    const sig = JSON.stringify(payload);
    const last = attempt.current;
    if (last && (last.seed === seed || seed?.resend) && last.sig === sig) return last.id;
    const id = newRequestId();
    attempt.current = { seed, sig, id };
    return id;
  };

  /** The write itself: one event, a repeating series, or an edit of either (with the scope a series asks for). */
  const send = async (tell: boolean) => {
    if (tracked && teamId) {
      const payload = toCreatePayload(tourState, timezone, { teamId, requestId: '', fromEventId: base?.id ?? null, description: notes, requiresRsvp: rsvp, attendeeIds: invited });
      const { requestId: _unused, ...signature } = payload;
      return createTournamentFromCalendar({ ...payload, requestId: requestIdFor(signature) });
    }
    const startTime = allDay ? undefined : toHHMM(win[0]);
    const endTime = allDay ? undefined : toHHMM(win[1]);
    const tz = offsetMinutesFor(date, startTime ?? '12:00', timezone) ?? undefined;
    // The server builds the end with the start's offset. A run whose end is on the far side of a clock change (Saturday
    // 31 October in daylight time to Monday 2 November in standard time) has its end's wall-clock time moved by the
    // difference, so the stored instant is the time typed on the end's own day.
    const end = endTime && endDate !== date && tz != null ? shiftWall(endDate, endTime, (offsetMinutesFor(endDate, endTime, timezone) ?? tz) - tz) : { date: endDate, time: endTime };
    if (!base) {
      if (repeat !== 'none') {
        const series = {
          title: title.trim(),
          eventType: type,
          startDate: date,
          startTime,
          endTime,
          allDay,
          location: loc.trim() || undefined,
          description: notes.trim() || undefined,
          recurrenceRule: serializeRecurrenceRule(repeatRule(repeat, date, until, moreDays)),
          attendeeIds: invited.length ? invited : undefined,
          requiresRsvp: rsvp,
          timezoneOffset: tz,
          // Each occurrence takes the zone's offset on its own date, so a series across a clock change keeps its time (CAL-05).
          timeZone: timezone,
        };
        return createRecurringEvent({ ...series, requestId: requestIdFor(series) });
      }
      const single = {
        title: title.trim(),
        eventType: type as never,
        startDate: date,
        endDate: end.date !== date ? end.date : undefined,
        startTime,
        endTime: noEnd ? undefined : end.time,
        allDay,
        location: loc.trim() || undefined,
        description: notes.trim() || undefined,
        attendeeIds: invited.length ? invited : undefined,
        requiresRsvp: rsvp,
        timezoneOffset: tz,
      };
      return createGolfEvent({ ...single, requestId: requestIdFor(single) });
    }
    const add = invited.filter((p) => !base.people.includes(p));
    const tellRemoved = tell && takenOff.length > 0 ? { tellRemoved: true } : {};
    if (series && scope !== 'this') {
      return editRecurringEvent({
        eventId: base.id,
        originalStartDate: base.startIso,
        scope,
        timezoneOffset: tz,
        timeZone: timezone,
        expectedUpdatedAt: base.version ?? undefined,
        // Notes and place are sent even when emptied, so clearing them clears the series (undefined is "leave as is").
        // Notes and place apply literally to every event in scope, so they go only when the coach changed them (an
        // emptied field goes as '', which clears it); untouched, each event keeps its own.
        updates: {
          // The title too: sent always, it put a renamed occurrence ("Practice (makeup)") back to the series' name on an
          // unrelated time or place change (audit 2026-10-31).
          ...(title.trim() !== (base.title ?? '').trim() ? { title: title.trim() } : {}),
          ...(notes.trim() !== (base.notes ?? '').trim() ? { description: notes.trim() } : {}),
          ...(loc.trim() !== (base.location ?? '').trim() ? { location: loc.trim() } : {}),
          // Like notes and place, sent only when the coach changed it, so each event keeps its own otherwise.
          ...(rsvp !== base.rsvpRequired ? { requiresRsvp: rsvp } : {}),
          ...(type !== valuesOf(base).type ? { eventType: type } : {}),
          // Who was added or taken off here, on every date in scope; each date keeps the rest of its own list.
          ...(add.length ? { addAttendeeIds: add } : {}),
          ...(takenOff.length ? { removeAttendeeIds: takenOff, ...tellRemoved } : {}),
          startDate: date,
          ...(keepEnd || runKept || noEnd ? {} : { endDate: end.date, endTime: end.time }),
          startTime,
        },
      });
    }
    return updateGolfEvent(base.id, {
      title: title.trim(),
      eventType: type as never,
      startDate: date,
      ...(keepEnd || runKept || noEnd ? {} : { endDate: end.date, endTime: end.time }),
      startTime,
      allDay,
      location: loc.trim(),
      description: notes.trim(),
      addAttendeeIds: add.length ? add : undefined,
      removeAttendeeIds: takenOff.length ? takenOff : undefined,
      ...tellRemoved,
      requiresRsvp: rsvp,
      timezoneOffset: tz,
      // Only over the version this form shows: a newer change is never overwritten unseen (calendar-04).
      expectedUpdatedAt: base.version ?? undefined,
    } as never);
  };

  // What follows a landed save (the editor closes, the panel clears, the page re-reads or moves to the event's
  // day) is part of the action, not of the button that started it, so the toast's Retry finishes the job too.
  // The event is saved but the server could not write its invitations: "players notified" would be false, so the
  // toast says what happened instead (the editor closes, the event is on the calendar).
  const noteIn = (res: unknown, key: 'invitationsError' | 'tellError'): string | null => {
    const note = (res as { data?: Record<string, unknown> | null } | null | undefined)?.data?.[key];
    return typeof note === 'string' && note ? note : null;
  };
  const invitationsNote = (res: unknown) => noteIn(res, 'invitationsError');
  // The same for a player taken off who should have heard (CAL-C44).
  const tellNote = (res: unknown) => noteIn(res, 'tellError');
  const isStale = (res: unknown) => (res as { code?: unknown } | null | undefined)?.code === 'stale';
  const refusedStale = useRef(false);
  const [telling, setTelling] = useState(false);
  // The coach's choice is an argument, so the toast's Retry sends the same one.
  const reopened = useRef(false);
  const tourAnswered = useRef(false);
  const unsaved = useRef<{ strip: (f: ChSaveFailure) => void; here: () => boolean } | null>(null);
  /** Why a tournament was refused, when its form has closed by then: the notice above the fields has nobody to read it. */
  const refusedWhy = useRef<string | null>(null);
  // The opening on the page now, and whether anything is typed in it: an answer can come after the next form has opened.
  const seedNow = useRef(seed);
  const dirtyNow = useRef(false);
  useLayoutEffect(() => {
    seedNow.current = seed;
  }, [seed]);
  const stillMine = () => seedNow.current === null || seedNow.current === seed;
  /** The kept draft goes with the event it was for, unless another form has written its own over it. */
  const dropDraft = () => {
    if (stillMine() || !dirtyNow.current) forgetDraft();
  };
  const save = usePopupSave<[boolean], unknown>(
    'calendar.saveEvent',
    async (tell) => {
      // A new one-off event goes on the calendar at once; a series, a run of days, an edit or a tournament waits.
      const draft: ChCalEvent | null =
        provisional && !base && !tracked && repeat === 'none' && extraDays === 0
          ? { id: `provisional:${Date.now()}`, type, title: title.trim(), date, start: allDay ? null : win[0], end: allDay ? null : win[1], allDay, location: loc.trim() || null, notes: notes.trim() || null, recurring: null, people: invited, rsvp: {}, rsvpRequired: rsvp, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: false, cancelled: false, seriesId: null, startIso: `${date}T${allDay ? '00:00' : toHHMM(win[0])}:00`, span: null }
          : null;
      const undo = draft ? provisional!.add(draft, seed) : null;
      let res: Awaited<ReturnType<typeof send>> | undefined;
      refusedStale.current = false;
      tourAnswered.current = false;
      refusedWhy.current = null;
      reopened.current = false;
      try {
        res = await send(tell);
        // The form says this one itself (the notice above its fields), so the failure toast stays quiet.
        refusedStale.current = !tracked && isStale(res);
      } finally {
        if (undo && draft && !normalise<unknown>(res).success) {
          undo();
          // With another event open by now, that form stays as it is; the notice's Try again sends this one as typed.
          if (stillMine()) {
            reopened.current = true;
            provisional!.reopen(draft);
          }
        }
      }
      if (tracked) {
        tourAnswered.current = true;
        const r = res as { success: boolean; error?: string; code?: TournamentRefusal; data?: { tournamentId: string; version: number; replayed: boolean; rounds: { roundNumber: number; eventId: string }[]; tiebreakFailed?: boolean; lockFailed?: boolean } };
        if (r.success && r.data) {
          dropDraft();
          setTourNote(null);
          const name = title.trim();
          const id = r.data.tournamentId;
          haptic('success');
          const saved = tournamentSavedToast(name, id);
          toast({ title: saved.title, code: saved.code, ...(notSaved(r.data) ? { body: notSaved(r.data) } : {}), action: { label: saved.action, run: () => router.push(saved.href) } });
          onTournamentSaved?.({ tournamentId: id, version: r.data.version, name, rounds: r.data.rounds, state: tourState, invited, rsvp, notes: notes.trim() || null, fromEventId: base?.id ?? null });
          onSaved(tourState.firstDay, seed);
        } else {
          const refusal = r.code ?? 'failed';
          const n = refusalNotice(refusal, { save: 'create', name: title.trim() });
          refusedWhy.current = null;
          if (!unsaved.current?.here()) {
            refusedWhy.current = refusal === 'failed' ? 'Nothing was saved. Try again.' : n.text;
            return res;
          }
          haptic('error');
          // A refusal that has a place to go (fix the days, open it, reload) is the notice above the fields; a plain
          // failure is the strip above the buttons, as every other save's is.
          if (refusal === 'failed') {
            setTourNote(null);
            unsaved.current.strip({ title: 'Couldn’t set up the tournament', body: 'Nothing was saved. What you entered is still here. Try again.', code: n.code });
          } else {
            setTourNote({ ...n, refusal });
            requestAnimationFrame(() => document.getElementById('ch-tfx-save-error')?.focus());
          }
        }
        return res;
      }
      if (seed && isStale(res)) {
        // Read the event as it is now; the effect below brings it into the form.
        setBehind({ seed, events, changes: null, gone: false });
        router.refresh();
        return res;
      }
      if (normalise<unknown>(res).success) {
        dropDraft();
        onSaved(date, seed);
        const note = invitationsNote(res);
        const untold = tellNote(res);
        if (note || untold) {
          // The invitations failed: a failed action is `error` in the haptic map, not `warning`.
          haptic('error');
          toast({
            tone: 'error',
            title: `${!base ? 'Added' : 'Saved'} · ${title.trim()} · ${note ? 'invitations didn’t go out' : 'not everyone was told'}`,
            body: [note && `${note} Open the event and invite them again.`, untold].filter(Boolean).join(' '),
          });
        }
      }
      return res;
    },
    (tell) => ({
      // Only an event that asks for replies notifies anyone (owner, 2026-10-08).
      done: !base ? `Added · ${title.trim()}${invited.length && rsvp ? ' · players notified' : ''}` : `${moved ? 'Moved' : 'Saved'} · ${title.trim()}${tell && takenOff.length ? ` · ${plural(takenOff.length, 'player')} told` : ''}`,
      failed: !base ? `Couldn’t add ${title.trim() || 'the event'}` : `Couldn’t save ${title.trim() || 'the event'}`,
      hint: 'Your changes are still in the editor. Try again.',
      code: 'CH-6001',
    }),
    // A refine function changes which text a failure shows (its hint wins over the server's reason), so a failure
    // keeps the same order it had without one: the server's reason, then this hint. Only a save that landed without
    // its invitations is refined: it is quiet here because the action above already said so.
    // A tournament's outcome is drawn by the section (its toast with Open, or its inline notice), so it is quiet here.
    {
      open,
      reopened,
      away: 'Nothing was saved. Try again.',
      refine: (result, c, here) =>
        tracked && !result.success && refusedWhy.current
          ? { ...c, failed: 'Couldn’t set up the tournament', hint: refusedWhy.current }
          : // The connection dropped before Tournaments answered: nothing above has said so.
        tracked && !result.success && !tourAnswered.current
          ? { ...c, failed: 'Couldn’t set up the tournament', hint: 'What you entered is still here. Try again.' }
          : // Refused as out of date after the editor closed: the notice above its fields has nobody to read it.
            refusedStale.current && !here
            ? { ...c, hint: 'It changed while you were editing. Open it again to see the change.', retry: false }
            : tracked || refusedStale.current ? { ...c, quiet: true } : result.success && (invitationsNote(result) || tellNote(result)) ? { ...c, quiet: true } : c,
    },
  );

  useEffect(() => {
    unsaved.current = { strip: save.setFailure, here: save.here };
  });

  /** Puts an event's own values in the form, as opening it would. */
  const fill = (v: ReturnType<typeof valuesOf>) => {
    setTitle(v.title);
    setType(v.type);
    setDate(v.date);
    setWin(v.win);
    setAllDay(v.allDay);
    setExtraDays(v.extra);
    setLoc(v.loc);
    setNotes(v.notes);
    setInvited(v.invited);
    setRsvp(v.rsvp);
  };
  const waitingOnNewer = behind && behind.seed === seed && !behind.changes && !behind.gone ? behind : null;
  // The page has re-read since the refused save. What the coach left alone follows the newer event; what they typed
  // stays, and the notice says what the newer one holds. The next save is then of the version they have been shown.
  useEffect(() => {
    if (!waitingOnNewer || !seed || !base || events === waitingOnNewer.events) return;
    const now = events.find((x) => x.id === base.id);
    if (!now) {
      setBehind({ ...waitingOnNewer, gone: true });
      return;
    }
    if (now.version === base.version) return;
    const was = valuesOf(base);
    const next = valuesOf(now);
    const mine = { title, type, date, win, allDay, extra: extraDays, loc, notes, invited, rsvp };
    const when = (v: typeof was) => [v.date, v.win, v.allDay, v.extra];
    const keptWhen = !same(when(mine), when(was));
    fill({
      ...(keptWhen ? { date, win, allDay, extra: extraDays } : { date: next.date, win: next.win, allDay: next.allDay, extra: next.extra }),
      title: title === was.title ? next.title : title,
      type: type === was.type ? next.type : type,
      loc: loc === was.loc ? next.loc : loc,
      notes: notes === was.notes ? next.notes : notes,
      rsvp: rsvp === was.rsvp ? next.rsvp : rsvp,
      // The coach's own adds and removals, over the newer list.
      invited: [...next.invited.filter((p) => invited.includes(p) || !was.invited.includes(p)), ...invited.filter((p) => !was.invited.includes(p) && !next.invited.includes(p))],
    });
    setBaseline(snapshot({ ...next, repeat: 'none', moreDays: [] }));
    setCaught({ seed, event: now });
    const said = (label: string, value: string, kept: boolean) => `${label}: ${value}${kept ? ' (yours is kept if you save)' : ''}`;
    const quote = (v: string) => (v.trim() ? v.trim() : 'removed');
    const nowWhen = `${dowOf(next.date)}, ${monthName(next.date).slice(0, 3)} ${dayNum(next.date)} · ${next.allDay ? 'All day' : `${fmtHour(next.win[0], false, clock)} – ${fmtHour(next.win[1], true, clock)}`}`;
    const changes = [
      ...(next.title !== was.title ? [said('Title', quote(next.title), title !== was.title)] : []),
      ...(next.type !== was.type ? [said('Type', TYPE_LABEL[next.type], type !== was.type)] : []),
      ...(!same(when(next), when(was)) ? [said('When', nowWhen, keptWhen)] : []),
      ...(next.loc !== was.loc ? [said('Place', quote(next.loc), loc !== was.loc)] : []),
      ...(next.notes !== was.notes ? [said('Notes', quote(next.notes), notes !== was.notes)] : []),
      ...(!same([...next.invited].sort(), [...was.invited].sort()) ? [`Invited: ${plural(next.invited.length, 'player')}`] : []),
      ...(next.rsvp !== was.rsvp ? [`Replies: ${next.rsvp ? 'asked for' : 'not asked for'}`] : []),
    ];
    setBehind(changes.length || resent.current === seed ? { ...waitingOnNewer, changes } : null);
  }, [events]); // eslint-disable-line react-hooks/exhaustive-deps -- runs when the page has re-read, with the form as it is then
  // Nothing in the newer version differs from what the form showed (this coach's own move, just saved): nothing to ask,
  // so the save goes again, once per opening.
  const resend = !!caught && caught.seed === seed && !behind && resent.current !== seed;
  useEffect(() => {
    if (!resend) return;
    resent.current = seed;
    void save.run(telling);
  }, [resend]); // eslint-disable-line react-hooks/exhaustive-deps -- once, on the render that holds the newer version

  const submit = async (tell = false) => {
    setTouched(true);
    setTelling(tell);
    if (tracked) {
      // Every error shows at once; focus goes to the first (4.1.10).
      const first = tourErrors.name ? 'ch-ed-title' : tourErrors.days ? 'ch-tfx-days' : tourErrors.course ? 'ch-tfx-course' : tourErrors.rounds ? 'ch-tfx-days' : tourErrors.counting ? 'ch-tfx-counting' : tourErrors.resultsUrl ? 'ch-tfx-results' : null;
      if (first) {
        // A save the form refuses is silent: the inline errors and the focus say it (Article XX).
        document.getElementById(first)?.focus();
        return;
      }
      if (!teamId) return;
      chTrail(`calendar tournament ${base ? 'convert' : 'create'} submit`);
      await save.run(tell);
      return;
    }
    if (invalidTitle || invalidTime) {
      // CH-6702: a form with a problem refuses the save, silently: the inline error and the focus say it (Article XX).
      if (invalidTitle) document.getElementById('ch-ed-title')?.focus();
      return;
    }
    chTrail(`calendar ${base ? 'edit' : 'create'} submit`);
    await save.run(tell);
  };

  const allOn = invited.length === people.length;
  const tourDirty = tracked && JSON.stringify(tour) !== tourBaseline;
  const current = snapshot({ title, type, date, win, allDay, repeat, moreDays, loc, notes, invited, rsvp, extra: extraDays });
  const dirty = open && (current !== baseline || tourDirty);
  useLayoutEffect(() => {
    dirtyNow.current = dirty;
  }, [dirty]);

  // KB-4: a plain New event keeps what is typed on this device (lib/use-local-draft.ts), one draft per coach and team,
  // and offers it back on the next New event. Never for an edit, a Duplicate, a moved block, a reopened publish or a
  // seeded plan, so a draft can't shadow a saved event or someone's invite list. Publishing, Start fresh and Discard
  // forget it; it notifies and invites no one.
  const draftable = open && !base && !seed?.copyOf && !seed?.proposal && !seed?.resend && !seed?.invite && !seed?.track && !!teamId;
  const { found: draftFound, keptAt: draftKeptAt, keep: keepDraft, clear: forgetDraft, dismiss: dismissDraft } = useLocalDraft<EventDraft>('calendar.new-event', teamId ?? '', draftable);
  // The opening this editor has seeded for: until the seeding has run, `baseline` is the last opening's.
  const [seededFor, setSeededFor] = useState<EditorSeed | null>(null);
  useEffect(() => setSeededFor(seed), [seed]);
  const offering = !!draftFound && current === baseline;
  useEffect(() => {
    if (!draftable || seededFor !== seed) return;
    if (current === baseline) {
      // Typed and then put back as it opened: nothing to keep. A draft still on offer is left alone.
      if (!draftFound && draftKeptAt != null) forgetDraft();
      return;
    }
    // Typing while a draft is offered answers it: this event is the draft now.
    if (draftFound) dismissDraft();
    keepDraft({ title, type, date, win, allDay, repeat, moreDays, loc, notes, invited, rsvp, until, extraDays });
    // `current` stands for the values it is made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, until, extraDays, baseline, draftable, seededFor, seed]);
  const restoreDraft = () => {
    if (!draftFound) return;
    const d = draftFound.value;
    dismissDraft();
    setTitle(d.title);
    setType(d.type);
    setDate(d.date);
    setWin(d.win);
    setAllDay(d.allDay);
    setRepeat(d.repeat);
    setMoreDays(d.moreDays ?? []);
    setUntil(d.until);
    setLoc(d.loc);
    setNotes(d.notes);
    // Invitees the Calendar no longer lists (a player who left) are dropped, as a Duplicate drops them.
    setInvited(d.invited.filter((id) => people.some((p) => p.id === id)));
    setRsvp(d.rsvp);
    setExtraDays(d.extraDays);
  };
  // Closing with edits asks first; closing untouched just closes.
  const requestClose = () => {
    // CH-6842: a tournament on its way can't be closed under it; Escape says so instead.
    if (save.pending && tracked) {
      setSaid('Still creating the tournament.');
      return;
    }
    if (dirty && !save.pending) setDiscarding(true);
    else onClose();
  };
  return (
    <>
      <Modal
        open={open}
        onClose={requestClose}
        width={1040}
        // Owner, 6 Dec 2026 (iPhone screenshot): on the phone the editor takes the whole page, and its text and keys are
        // sized to read. This replaces CB-2's half-height sheet (3 Dec), whose lift to full height on the first tap in a
        // field made it jump; `ch-ed-sheet` is the phone's full-height frame (calendar.css).
        head="large"
        className="ch-ed-form ch-ed-sheet"
        title={base ? 'Edit event' : 'New event'}
        // A-14: a new event starts on its title, so the coach can type at once. An edit keeps the heading first, and the
        // phone does too, so the sheet doesn't rise with the keyboard over it (as onboarding's autoFocus={!phone}).
        initialFocus={!base && !phone ? '#ch-ed-title' : undefined}
        description={
          // Only an event that asks for replies notifies anyone (owner, 2026-10-08).
          rsvp ? (base ? 'Changes notify everyone invited.' : 'Invited players get a notification and can accept.') : 'Invited players see it on their calendar.'
        }
        footer={
          <>
            <SaveFailed failure={save.failure} />
            <span className="ch-in__quiet ch-ed__note" style={{ marginRight: 'auto' }}>
              {asksToTell ? `${plural(takenOff.length, 'player')} ${takenOff.length === 1 ? 'comes' : 'come'} off. Save and tell lets ${takenOff.length === 1 ? 'them' : 'them all'} know.` : invited.length ? (rsvp ? 'Attendees will be notified' : 'No notification sent') : 'No one invited yet'}
            </span>
            <Button data-ctl="CTL-P006-070" variant="ghost" onClick={requestClose}>
              Cancel
            </Button>
            {asksToTell && (
              <Button data-ctl="CTL-P006-196" className="ch-ed__tell" busy={save.pending && telling} disabled={save.pending} onClick={() => void submit(true)}>
                {save.pending && telling ? 'Saving…' : 'Save and tell'}
              </Button>
            )}
            <Button data-ctl="CTL-P006-071" variant="primary" busy={save.pending && !telling} disabled={save.pending && telling} onClick={() => void submit()}>
              {save.pending && !telling ? (tracked ? (base ? 'Setting up…' : 'Creating…') : base ? 'Saving…' : 'Adding…') : primary}
            </Button>
            <Settle on={`${asksToTell} ${tracked}`} of=".ch-btn" />

    </>
      }
    >
      <form
        className="ch-ed"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="ch-ed__col">
          {offering && draftFound && (
            <DraftOffer
              title="Pick up your draft?"
              body={`${draftFound.value.title.trim() || 'An event with no title yet'}, ${dowOf(draftFound.value.date)}, ${monthName(draftFound.value.date).slice(0, 3)} ${dayNum(draftFound.value.date)}. Kept on this device at ${formatClock(draftFound.savedAt)}; nothing has been sent to anyone.`}
              useLabel="Use draft"
              freshLabel="Start fresh"
              onUse={restoreDraft}
              onFresh={forgetDraft}
            />
          )}
          {waitingOnNewer && <p className="ch-in__quiet" role="status">This event changed since you opened it. Checking what’s new…</p>}
          {behind && behind.seed === seed && (behind.gone || behind.changes) && (
            <InlineNotice
              code="CH-6026"
              title="This event changed while you were editing it."
              body={
                behind.gone ? (
                  'It’s no longer on these days, so nothing was saved. Copy what you need, then find it on its new day.'
                ) : (
                  <>
                    {behind.changes!.map((c) => (
                      <span key={c} className="ch-ed__newer">{c}</span>
                    ))}
                    <span className="ch-ed__newer">What you typed is still here. Save again to keep it.</span>
                    <Button
                      data-ctl="CTL-P006-183"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        fill(valuesOf(base!));
                        setBehind(null);
                        resent.current = seed;
                      }}
                    >
                      Use the latest
                    </Button>
                  </>
                )
              }
            />
          )}
          <div>
            {/* Return publishes from any one-line field (the hidden submit below), as it did before keyboards: the key reads Done. */}
            <Input
              kind="text"
              enterKeyHint="done"
              id="ch-ed-title"
              className="ch-ed__title"
              placeholder={tracked ? 'Pinehurst Invitational' : 'Event title'}
              aria-label={tracked ? 'Tournament name' : 'Event title'}
              value={title}
              aria-invalid={touched && (invalidTitle || (tracked && !!tourErrors.name))}
              aria-describedby={touched && (invalidTitle || (tracked && !!tourErrors.name)) ? 'ch-ed-title-err' : undefined}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={tracked ? 120 : 200}
            />
            {touched && invalidTitle && (
              <p id="ch-ed-title-err" className="ch-field__help is-error" data-ch-code="CH-6101">
                Give the event a title.
              </p>
            )}
            {touched && tracked && tourErrors.name && (
              <p id="ch-ed-title-err" className="ch-field__help is-error" data-ch-code={tourErrors.name.code}>
                {tourErrors.name.text}
              </p>
            )}
            {tracked && title.length >= 100 && <p className="ch-field__help ch-num">{`${title.length} of 120`}</p>}
          </div>
          <div className="ch-ed__types">
            <span className="ch-ed__lbl">Type</span>
            <Segmented<ChCalType>
              size={phone ? 'lg' : 'sm'}
              label="Event type"
              value={type}
              onChange={setType}
              options={EDIT_TYPES.map((t) => ({
                value: t,
                label: (
                  <>
                    <Icon icon={TYPE_ICON[t]} size={13} />
                    {TYPE_LABEL[t]}
                  </>
                ),
              }))}
            />
          </div>
          {tourOn && (
            <TournamentSection
              ref={section}
              track={tracked}
              onTrack={(on) => {
                setTrackPref(on);
                // Several days set up together are named without the "· R1" this one's entry carries, or each round's title
                // would repeat it; turned back off, the entry has its own title again.
                const own = seed?.event?.title;
                if (own && tour.rounds.filter((r) => r.eventId).length > 1) setTitle((t) => (on ? titleStem(t) : t === titleStem(own) ? own : t));
                setSaid(on ? `Tournament details shown. ${plural(tour.rounds.length, 'round')}.` : 'Tournament details hidden.');
              }}
              legacy={legacyTour}
              block={trackBlock}
              state={tourState}
              onChange={(next) => setTour(next)}
              errors={tourErrors}
              showErrors={touched}
              timezone={timezone}
              courseWrites={courseWrites}
              announce={setSaid}
              orphan={orphanRound ? { round: Number(orphanRound) } : null}
              disabled={save.pending}
            />
          )}
          {tracked && tourNote && (
            <TournamentSaveNotice
              code={tourNote.code}
              text={tourNote.text}
              onReload={tourNote.refusal === 'stale' ? () => router.refresh() : undefined}
            />
          )}
          {!tracked && (
          <div>
            <span className="ch-ed__lbl">When</span>
            <div className="ch-ed-grp">
            {/* The week it lands in and what each day already holds: a day here is the Date field's. Only a week that was read. */}
            {week && <WeekLoad days={week} chosen={date} onPick={(d) => (haptic('select'), setDate(d))} label="Days of that week" />}
            <div className="ch-ed__row">
              <DateField label="Date" row value={date} onChange={(v) => v && setDate(v)} />
              {/* A new start keeps the event's length, but never past the day's last minute (F4); an overnight event's end is
                  its own (see `overnight`) and is left as it was. */}
              <TimeField label="Start time" disabled={allDay} value={toHHMM(win[0])} onChange={(v) => v && setWin([fromHHMM(v), multiTimed ? win[1] : overnight ? fromHHMM(v) + (win[1] - win[0]) : Math.min(fromHHMM(v) + (win[1] - win[0]), DAY_END)])} />
              <TimeField label="End time" disabled={allDay} min={!multiTimed && !needsEnd ? toHHMM(Math.min(win[0] + 0.25, DAY_END)) : undefined} value={toHHMM(win[1])} aria-invalid={timeError} onChange={(v) => {
                if (!v) return;
                setWin([win[0], multiTimed ? fromHHMM(v) : Math.min(fromHHMM(v), DAY_END)]);
                setEndPicked(true);
              }} />
            </div>
            {/* The clash line sits right under the time it checks ("Jonah is busy at this time"). */}
            <div className={`ch-verify is-${verify.tone}`} role="status">
              <span className="ch-verify__ic">
                <Icon icon={verify.tone === 'warn' ? TriangleAlert : verify.tone === 'ok' ? Check : Info} size={14} />
              </span>
              <span>{verify.text}</span>
            </div>
            {blockedAt.length > 0 && (
              <div className="ch-verify is-warn" role="status">
                <span className="ch-verify__ic">
                  <Icon icon={TriangleAlert} size={14} />
                </span>
                <span>
                  This overlaps your blocked time{blockedAt[0]?.title ? `, ${blockedAt[0].title}` : ''}
                  {blockedAt.length > 1 ? `, and ${blockedAt.length - 1} more` : ''}.
                </span>
              </div>
            )}
            {!allDay && (
              <p className={'ch-field__help' + (timeError ? ' is-error' : '')} data-ch-code={timeError ? 'CH-6102' : undefined}>
                {needsEnd ? 'This event ran past midnight. Pick an end time for the new day.' : pastDayEnd ? restyleClock('Ends after midnight. Pick an end time by 11:59 PM.', clock) : invalidTime ? 'End has to be after the start.' : multiTimed ? `Ends ${dowOf(endDate)}, ${monthName(endDate).slice(0, 3)} ${dayNum(endDate)}` : noEnd ? 'No end time yet. Pick one if you know it.' : `${minutes} min`}
              </p>
            )}
            {allDay && (type === 'practice' || type === 'qualifier' || type === 'meeting') && (
              <p className="ch-field__help ch-ed-grp__hint">With no times, this adds nothing to practice hours unless you set a standard there.</p>
            )}
            {/* CAL-C50: a trip from Friday to Sunday is one event. A date of a series, and a new series, stay one day. */}
            {allDay && !series && repeat === 'none' && (
              <div className="ch-field ch-ed__ends">
                <span className="ch-field__label">Ends</span>
                <DateField label="Ends" value={endDate} min={date} onChange={(v) => v >= date && setExtraDays(daysBetween(date, v))} />
              </div>
            )}
            <div className="ch-ed__opts">
              <label className="ch-switch">
                {/* A series edit carries no All day (editRecurringEvent has none): flipping it there would move every time to midnight. */}
                <input data-ctl="CTL-P006-072" type="checkbox" checked={allDay} disabled={series && scope !== 'this'} onChange={(e) => (haptic('select'), setAllDay(e.target.checked))} />
                <span className="ch-switch__t" aria-hidden="true" />
                All day
              </label>
              {!base && (
                <Segmented<Repeat>
                  size={phone ? 'lg' : 'md'}
                  label="Repeat"
                  value={repeat}
                  onChange={(r) => {
                    setRepeat(r);
                    // A series is one day at a time, so an end date picked before goes with it.
                    if (r !== 'none') setExtraDays(0);
                  }}
                  options={[
                    { value: 'none', label: 'Once' },
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'weekdays', label: 'Weekdays' },
                  ]}
                />
              )}
              {!base && repeat === 'weekly' && (
                <div className="ch-pills ch-ed__days" role="group" aria-label="Repeats on">
                  {WEEKDAYS.map((name, d) => {
                    const own = d === weekdayOf(date);
                    const on = own || moreDays.includes(d);
                    return (
                      <button
                        key={name}
                        type="button"
                        data-ctl="CTL-P006-187"
                        className="ch-pill ch-pill--solid"
                        aria-label={own ? `${name}, the first date’s day` : name}
                        aria-pressed={on}
                        aria-disabled={own || undefined}
                        onClick={() => {
                          if (own) return;
                          haptic('select');
                          setMoreDays(on ? moreDays.filter((x) => x !== d) : [...moreDays, d]);
                        }}
                      >
                        {name.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              )}
              {!base && repeat !== 'none' && (
                <div className="ch-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <span className="ch-field__label">Until</span>
                  <DateField label="Until" value={until} min={date} onChange={(v) => v && setUntil(v)} />
                </div>
              )}
            </div>
            </div>
            {series && (
              <div>
                <span className="ch-ed__lbl">Apply to</span>
                <Segmented<Scope>
                  label="Apply changes to"
                  value={scope}
                  onChange={(s) => {
                    setScope(s);
                    if (s !== 'this' && base) setAllDay(base.allDay);
                  }}
                  options={[
                    { value: 'this', label: 'This event' },
                    { value: 'thisAndFuture', label: 'This and following' },
                    { value: 'all', label: 'All upcoming' },
                  ]}
                />
                {scope !== 'this' && <p className="ch-field__help">Changes go on every date you pick here. Players you add or take off change on each of them. Dates already played stay as they were{scope === 'thisAndFuture' && base && (base.date < today || (base.date === today && (base.start ?? 0) <= (nowHour ?? 0))) ? ', except that a new title, type, time, place or note also goes on this one. Its players and attendance don’t change' : ''}. All day changes one event at a time.</p>}
              </div>
            )}
          </div>
          )}
          {!tracked && (
            <label className="ch-field">
              <span className="ch-field__label">Location</span>
              <Input kind="text" enterKeyHint="done" className="ch-input" placeholder="Practice green, Finley GC" value={loc} onChange={(e) => setLoc(e.target.value)} maxLength={500} />
            </label>
          )}
          <label className="ch-field">
            <span className="ch-field__label">Notes (optional)</span>
            <Textarea kind="notes" className="ch-textarea" rows={3} placeholder="What to bring, what you’ll work on" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} />
          </label>
          <DraftKept at={draftable ? draftKeptAt : null}>Draft kept · not sent to anyone until you add it</DraftKept>
          {/* What a choice above opens or closes: a day, an end, a scope, the tournament's fields, a missing title, a longer line. */}
          <Settle on={[tourOn, tracked, allDay, repeat, scope, offering, touched && invalidTitle, rsvp, !!week].join()} within="form" of=".ch-ed__col, .ch-ed__col > *, .ch-ed-grp > *, .ch-ed__opts > *" frame />
        </div>

        <div className="ch-ed__col">
          <div>
            <div className="ch-in__sechead" style={{ marginBottom: 6 }}>
              <span className="ch-ed__lbl" style={{ margin: 0 }}>
                {peopleError && !people.length ? 'Invite' : `Invite · ${listedCount(invited, people)} of ${people.length}`}
              </span>
              <Button data-ctl="CTL-P006-073" size="sm" variant="ghost" onClick={() => setInvited(allOn ? [] : people.map((p) => p.id))}>
                {allOn ? 'Clear' : 'Select all'}
              </Button>
            </div>
            {people.length ? (
              <div className="ch-ed__inv">
                {people.map((p) => (
                  <label key={p.id}>
                    <input data-ctl="CTL-P006-074"
                      type="checkbox"
                      checked={invited.includes(p.id)}
                      onChange={() => {
                        haptic('select');
                        setInvited((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]));
                      }}
                    />
                    <Avatar name={p.name} size={22} />
                    <span>
                      {p.name}
                      {checked && playerWord(checks, p.id, dates.length) ? <small>{playerWord(checks, p.id, dates.length)}</small> : p.availability && p.availability !== 'available' ? <small>{AVAILABILITY_WORD[p.availability]}</small> : null}
                    </span>
                  </label>
                ))}
              </div>
            ) : peopleError ? (
              <p className="ch-in__quiet" data-ch-code="CH-6213">
                The roster didn’t load, so no one can be invited yet. Close this, try again, then invite players.
              </p>
            ) : (
              <p className="ch-in__quiet">No active players on the roster yet.</p>
            )}
          </div>
          <div className="ch-ed-grp ch-ed-grp--ask">
            <label className="ch-switch">
              <input data-ctl="CTL-P006-075" type="checkbox" checked={rsvp} onChange={(e) => (haptic('select'), setRsvp(e.target.checked))} aria-describedby="ch-ed-rsvp-help" />
              <span className="ch-switch__t" aria-hidden="true" />
              Ask players to accept
            </label>
            <p id="ch-ed-rsvp-help" className="ch-field__help">
              {rsvp ? 'Invited players are notified and tap Accept.' : 'Off: nothing to accept and no notification. It still shows on their calendars.'}
            </p>
          </div>
          {/* Always here on a desk, the same height: the block coming and going moved the whole dialog under the pointer. */}
          {!tracked && (
            <div className={'ch-cal-ftb' + (allDay || multiTimed || !invited.length ? ' is-idle' : '')}>
              <div className="ch-in__sechead" style={{ marginBottom: 8 }}>
                <span className="ch-ed__lbl" style={{ margin: 0 }}>
                  {allDay || multiTimed || !invited.length ? 'Find a time' : `Find a time · ${dowOf(date)} ${dayNum(date)}`}
                </span>
                {!allDay && !multiTimed && invited.length > 0 && <span>Drag the band, or use the arrow keys</span>}
              </div>
              {allDay || multiTimed || !invited.length ? (
                <p className="ch-cal-ftb__idle">{allDay ? 'An all-day event has no time to find.' : multiTimed ? 'An event over several days has no time to find.' : 'Invite players to compare their schedules here.'}</p>
              ) : (
                <>
                  <FindTime rows={invited} events={events} date={date} win={win} setWin={setWin} ignoreId={base?.id} people={byId} />
                  {(!range || (date >= range.from && date <= range.to)) && win[1] > win[0] && (
                    <OpenTimes events={events} terms={classTerms ?? null} invited={invited} date={date} ignoreId={base?.id} after={date === today ? (nowHour ?? 0) : 0} win={win} setWin={(w) => (setWin(w), setEndPicked(true))} />
                  )}
                </>
              )}
            </div>
          )}
          {tracked ? (
            <p className="ch-tfx__receipt" role="note">
              {receiptSentence({ state: tourState, convert: !!base, rsvp })}
            </p>
          ) : (
          <>
          <dl className="ch-rcpt">
            <dt>What</dt>
            <dd>
              {title.trim() || '—'} · {TYPE_LABEL[type]}
            </dd>
            <dt>When</dt>
            <dd className="ch-num">
              {whenLabel}
              {moved && base && <span className="ch-rcpt__was"> · was {fmtHour(base.start!, false, clock)} – {fmtHour(base.end!, true, clock)}</span>}
            </dd>
            <dt>Where</dt>
            <dd>{loc.trim() || '—'}</dd>
            <dt>Who</dt>
            <dd>{allOn && people.length ? `Whole team · ${people.length} players` : invited.length ? invited.map((p) => byId.get(p)?.name.split(' ')[0]).join(', ') : '—'}</dd>
            <dt>Accept</dt>
            <dd>{rsvp ? 'Asked' : 'Not asked'}</dd>
            <dt>Repeats</dt>
            {/* An occurrence of a series still repeats when it is edited on its own; only the series' first row carries the
                rule, so the others read "Does not repeat" (calendar audit F23). */}
            <dd>{base ? (series ? `${base.recurring ?? 'Repeats'}${scope === 'this' ? ' (editing this event)' : ''}` : (base.recurring ?? 'Does not repeat')) : repeat === 'none' ? 'Does not repeat' : repeat === 'weekly' ? `Weekly on ${listDays(weeklyDays(date, moreDays))} until ${monthName(until).slice(0, 3)} ${dayNum(until)}` : `Every weekday until ${monthName(until).slice(0, 3)} ${dayNum(until)}`}</dd>
          </dl>
          </>
          )}
        </div>
        <button data-ctl="CTL-P006-076" type="submit" hidden />
        {/* CH-6840 to CH-6842: the section's polite lines (opened, rounds changed or reordered, Escape while creating). */}
        <span className="ch-sr-only" role="status" aria-live="polite" data-ch-code="CH-6841">
          {said}
        </span>
      </form>
    </Modal>
    <Modal
      code="CH-6503"
      open={open && discarding}
      onClose={() => setDiscarding(false)}
      width={420}
      head="large"
      className="ch-ed-form ch-ed-ask"
      title={base ? 'Discard your changes?' : 'Discard this event?'}
      description={`${base ? 'Your edits are lost, and the event stays as it was.' : 'What you entered is lost, and nothing is added to the calendar.'}${tourDirty ? ' The tournament details you entered are lost too.' : ''}`}
      footer={
        <>
          <Button data-ctl="CTL-P006-077" variant="ghost" onClick={() => setDiscarding(false)}>
            Keep editing
          </Button>
          <Button data-ctl="CTL-P006-078"
            variant="danger"
            onClick={() => {
              // A deliberate discard: the kept draft goes too, as the question said (KB-4). Its warning plays on this confirm.
              haptic('warning');
              forgetDraft();
              setDiscarding(false);
              onClose();
            }}
          >
            Discard
          </Button>
        </>
      }
    />
    </>
  );
}

export function CancelEvent({ event, onClose, onDone }: { event: ChCalEvent | null; onClose: () => void; onDone: (e: ChCalEvent) => void }) {
  const [scope, setScope] = useState<Scope>('this');
  useEffect(() => setScope('this'), [event]);
  // A series delete takes the practices' plans with it, and the server refuses it when one of them holds players' scores (PRAC-C11).
  const gone = !!event?.seriesId && scope !== 'this';
  const plansGo = event?.type === 'practice' ? ' Plans on those practices are deleted too. Practices with players’ scores can’t be.' : '';
  // The close and the re-read that follow a landed cancel are part of the action, so the toast's Retry does them too.
  const cancel = usePopupSave(
    'calendar.cancelEvent',
    async () => {
      if (!event) return { success: false, error: 'No event' };
      const res = event.seriesId && scope !== 'this' ? await deleteRecurringEvent(event.id, event.startIso, scope) : await deleteGolfEvent(event.id);
      if (normalise(res).success) onDone(event);
      return res;
    },
    () => ({ done: `Cancelled · ${event?.title ?? 'event'}${event?.rsvpRequired ? ' · attendees notified' : ''}`, failed: `Couldn’t cancel ${event?.title ?? 'the event'}`, hint: 'It’s still on the calendar. Try again.', code: 'CH-6002', destructive: true }),
    { open: event != null },
  );
  return (
    <Modal
      code="CH-6501"
      open={event != null}
      onClose={onClose}
      width={420}
      head="large"
      className="ch-ed-form ch-ed-ask"
      title={`Cancel ${event?.title ?? 'event'}?`}
      description={
        // One event is a soft cancel. The series scopes go through deleteRecurringEvent, which deletes the rows still to come, so
        // the copy must not promise what only the soft cancel does (61101).
        // Only an event that asks for replies notifies anyone of its cancellation (owner, 2026-10-08).
        gone
          ? event?.rsvpRequired
            ? 'Upcoming dates leave the calendar with their replies, and everyone invited is notified.'
            : 'Upcoming dates leave the calendar, and no one is notified.'
          : event?.rsvpRequired
            ? 'It stays on the calendar marked cancelled, with its replies and attendance, and everyone invited is notified.'
            : 'It stays on the calendar marked cancelled, with its attendance, and no one is notified.'
      }
      footer={
        <>
          <SaveFailed failure={cancel.failure} />
          <Button data-ctl="CTL-P006-079" variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button data-ctl="CTL-P006-080"
            variant={gone ? 'danger' : 'primary'}
            busy={cancel.pending}
            onClick={() => void cancel.run()}
          >
            {cancel.pending ? 'Cancelling…' : gone ? 'Cancel events' : 'Cancel event'}
          </Button>
        </>
      }
    >
      {event?.seriesId && (
        <Segmented<Scope>
          label="Cancel which events"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'this', label: 'This event' },
            { value: 'thisAndFuture', label: 'This and following' },
            { value: 'all', label: 'All upcoming' },
          ]}
        />
      )}
      {!gone && event?.rsvpRequired && event.people.length > 0 && !event.cancelled && (
        <Share figure={`${rsvpCounts(event).accepted} of ${event.people.length}`} word="have accepted" parts={[{ n: rsvpCounts(event).accepted, kind: 'yes' }, { n: event.people.length - rsvpCounts(event).accepted, kind: 'open' }]} />
      )}
      {gone && <p className="ch-ed-askmore">{`Dates already played stay, with their attendance.${plansGo}`}</p>}
      <Settle on={String(gone)} of=".ch-ed-askmore, .ch-pw-share" frame />
    </Modal>
  );
}

/** What a delete would take with a practice: its plan, and any drill scores players put in it. Null for an event that has none to read. */
function usePracticeOnEvent(event: ChCalEvent | null, preview?: boolean) {
  const id = event && !preview && (event.type === 'practice' || event.plan) ? event.id : null;
  const [answer, setAnswer] = useState<{ id: string; res: PracticeOnEventResult } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setAnswer(null);
    if (!id) return;
    const failed = (err: unknown) => {
      chReport(err, { surface: 'calendar.delete', severity: 'low' });
      setAnswer({ id, res: { success: false, error: 'Couldn’t check this practice for a plan or scores. Try again.' } });
    };
    readPracticeOnEvent(id)
      .then((res) => {
        if (live) setAnswer({ id, res });
      })
      .catch((err) => {
        if (live) failed(err);
      });
    return () => {
      live = false;
    };
  }, [id, attempt]);
  // An answer for another event, still held for the render before the effect clears it, is not this one's.
  const res = answer && answer.id === id ? answer.res : null;
  return { reading: id != null && res == null, res: id ? res : null, retry: () => setAttempt((n) => n + 1) };
}

/**
 * Delete permanently (a cancelled event's menu, coach), as Fairway's EventActionsMenu offers it: `deleteGolfEventPermanently`,
 * which the server allows only for a cancelled event (or one with no attendance rows), and which erases its replies and
 * attendance. A trip linked to the event outlives it, so the question names it (HUB-C03). A practice's plan goes with it, and one
 * with players' scores can't be deleted, so both are read before Delete is offered (PRAC-C11). Asked first (CH-6506); the warning haptic plays when the confirmed delete lands (Article XX), as Cancel event's does.
 */
export function DeleteEvent({ event, onClose, onDone, preview }: { event: ChCalEvent | null; onClose: () => void; onDone: (e: ChCalEvent) => void; preview?: boolean }) {
  const trip = useLinkedTrip(event?.id ?? null, preview);
  const tripName = trip?.event_name || trip?.destination;
  const practice = usePracticeOnEvent(event, preview);
  const unread = practice.res && !practice.res.success ? practice.res.error : null;
  const scores = practice.res?.success ? practice.res.scores : 0;
  const planGoes = practice.res?.success && practice.res.plans > 0;
  // The close and the re-read that follow a landed delete are part of the action, so the toast's Retry does them too.
  const remove = usePopupSave(
    'calendar.deleteEvent',
    async () => {
      if (!event) return { success: false, error: 'No event' };
      const res = await deleteGolfEventPermanently(event.id);
      if (normalise(res).success) onDone(event);
      return res;
    },
    () => ({ done: `Deleted · ${event?.title ?? 'event'}`, failed: `Couldn’t delete ${event?.title ?? 'the event'}`, hint: 'It’s still on the calendar, marked cancelled. Try again.', code: 'CH-6017', destructive: true }),
    { open: event != null },
  );
  return (
    <Modal
      code="CH-6506"
      open={event != null}
      onClose={onClose}
      width={420}
      head="large"
      className="ch-ed-form ch-ed-ask"
      title={scores > 0 ? `Keep ${event?.title ?? 'this event'}?` : `Delete ${event?.title ?? 'this event'} permanently?`}
      description={
        unread
          ? unread
          : scores > 0
            ? `Its plan has ${plural(scores, 'drill score')} from players, so this practice can’t be deleted. It stays cancelled on the calendar.`
            : `Every reply and attendance record for it${planGoes ? ', and its practice plan,' : ''} is erased, and this can’t be undone.`
      }
      footer={
        <>
          <SaveFailed failure={remove.failure} />
          <Button data-ctl="CTL-P006-081" variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          {unread ? (
            <Button data-ctl="CTL-P006-184" onClick={practice.retry}>
              Try again
            </Button>
          ) : scores > 0 ? null : (
            <Button data-ctl="CTL-P006-082" variant="danger" busy={remove.pending} disabled={practice.reading} onClick={() => void remove.run()}>
              {remove.pending ? 'Deleting…' : practice.reading ? 'Checking…' : 'Delete permanently'}
            </Button>
          )}
        </>
      }
    >
      {trip && !unread && !scores && <p className="ch-ed-askmore">{`The trip${tripName ? ` “${tripName}”` : ''} stays on Travel without its calendar event. Check who’s on it.`}</p>}
    </Modal>
  );
}

type Feed = { id: string; name: string; type: 'team' | 'personal'; url: string };
type FeedKind = Feed['type'];

const FEED_NAME: Record<FeedKind, string> = { team: 'Team schedule', personal: 'My schedule' };

/** What the person is asked before a link is replaced or removed: either one ends the link they may have already shared. */
const FEED_ASK = {
  new: {
    title: (name: string) => `Make a new ${name} link?`,
    body: 'The current link stops working right away. Anyone who added it to a calendar app stops getting updates until they add the new link.',
    go: 'Make a new link',
    code: 'CH-6504',
  },
  remove: {
    title: (name: string) => `Remove the ${name} link?`,
    body: 'The link stops working right away, so calendar apps that use it stop getting updates. You can create a new link any time.',
    go: 'Remove link',
    code: 'CH-6505',
  },
} as const;

export function SubscribeSheet({ open, onClose, role }: { open: boolean; onClose: () => void; role: 'coach' | 'player' }) {
  const toast = useToast();
  const [feeds, setFeeds] = useState<Feed[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The link being asked about, and what would happen to it (New link, Remove): nothing is sent until it is confirmed.
  const [asking, setAsking] = useState<{ type: FeedKind; kind: keyof typeof FEED_ASK } | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) setAsking(null);
  }, [open]);
  useEffect(() => {
    if (!asking) return;
    // Focus starts on Keep link, so Enter never confirms by accident.
    askRef.current?.querySelector('button')?.focus();
  }, [asking]);
  // The question takes the place of the keys that asked it: answered, the keyboard goes back to the one that asked, or to
  // the row's own key while its link changes.
  const list = useRef<HTMLDivElement>(null);
  const answered = (type: FeedKind, kind: keyof typeof FEED_ASK, went: boolean) => {
    flushSync(() => setAsking(null));
    list.current?.querySelector<HTMLElement>(`[data-feed="${type}"] ${went ? '[data-feed-key]' : `[data-ask="${kind}"]`}`)?.focus();
  };
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    getCalendarFeeds()
      .then((r) => {
        if (!live) return;
        if (!r.success) {
          chReport(new Error(r.error || 'feeds read failed'), { surface: 'calendar.subscribe', severity: 'low' });
          setFailed(true);
          return;
        }
        setFeeds((r.data ?? []) as Feed[]);
        // The peeks' Add to Calendar reads the links again after a change here.
        forgetLiveFeed();
      })
      .catch((err) => {
        if (!live) return;
        chReport(err, { surface: 'calendar.subscribe' });
        setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [open, attempt]);

  // Reading the links again (so the new one shows in place of Create link) is part of the action, so the toast's Retry does it too.
  const create = useAction(
    'calendar.createFeed',
    async (type: FeedKind) => {
      const res = await createCalendarFeed(type);
      if (normalise(res).success) setAttempt((a) => a + 1);
      return res;
    },
    (type) => ({
      done: type === 'team' ? 'Team schedule link ready' : 'Your schedule link ready',
      failed: "Couldn’t create the calendar link",
      code: 'CH-6003',
    }),
  );

  // The server deletes the old link before it makes the new one, so a failure can leave either state: the links are
  // read again, and there is no Retry (it would ask to replace a link that may be gone); the row shows what exists.
  const regenerate = useAction(
    'calendar.regenerateFeed',
    async (type: FeedKind) => {
      let res: Awaited<ReturnType<typeof regenerateCalendarFeed>>;
      try {
        res = await regenerateCalendarFeed(type);
      } catch (err) {
        setAttempt((a) => a + 1);
        throw err;
      }
      const landed = normalise(res);
      if (landed.success && landed.data) {
        const next = landed.data as Feed;
        setFeeds((cur) => cur && cur.map((f) => (f.type === type ? next : f)));
      } else {
        setAttempt((a) => a + 1);
      }
      return res;
    },
    (type) => ({ done: `New ${FEED_NAME[type]} link ready`, failed: `Couldn’t make a new ${FEED_NAME[type]} link`, hint: 'The links below show which one works now.', retry: false, code: 'CH-6013', destructive: true }),
  );

  const remove = useAction(
    'calendar.removeFeed',
    async (type: FeedKind) => {
      const res = await deleteCalendarFeed(type);
      if (normalise(res).success) {
        setFeeds((cur) => cur && cur.filter((f) => f.type !== type));
        forgetLiveFeed();
      }
      return res;
    },
    (type) => ({ done: `${FEED_NAME[type]} link removed`, failed: `Couldn’t remove the ${FEED_NAME[type]} link`, hint: 'The link is unchanged. Try again.', code: 'CH-6014', destructive: true }),
  );
  const busy = create.pending || regenerate.pending || remove.pending;

  const confirm = (type: FeedKind, kind: keyof typeof FEED_ASK) => {
    answered(type, kind, true);
    void (kind === 'new' ? regenerate : remove).run(type);
  };

  const copy = async (f: Feed) => {
    try {
      await navigator.clipboard.writeText(webcalUrl(f.url));
      toast({ title: `Link copied · ${f.type === 'team' ? 'Team schedule' : 'My schedule'}` });
    } catch (err) {
      chReport(err, { surface: 'calendar.subscribe', severity: 'low' });
      haptic('error');
      toast({ tone: 'error', title: "Couldn’t copy the link", body: 'Your browser blocked the clipboard. Select the link and copy it.', code: 'CH-6004' });
    }
  };

  // NA-5 (owner pick, 3 Dec 2026): where Apple's Calendar answers a webcal link (Safari on an iPhone, an iPad, a Mac; not
  // the app yet, add-to-calendar.ts),
  // Subscribe opens its own Subscribe prompt and Copy link steps down beside New link. Opening it is the feedback, so no
  // haptic. Elsewhere Copy link stays the row's action.
  const subscribes = opensWebcal();

  // The team link is a coach's: createCalendarFeed refuses it for a player, so a player is never offered it (60804).
  const rows: Array<{ type: 'team' | 'personal'; name: string; desc: string }> = [
    ...(role === 'coach' ? [{ type: 'team' as const, name: 'Team schedule', desc: 'Every team event. Classes are never included.' }] : []),
    { type: 'personal', name: 'My schedule', desc: role === 'coach' ? 'Events you run and your busy time' : 'Events you’re invited to and your classes' },
  ];
  return (
    <Modal open={open} onClose={onClose} width={560} head="large" className="ch-ed-form" title="Subscribe in your calendar app" description="One-way: a change in Helm usually shows within a few hours, and Google can take up to a day. For changes on the day, check here. Edits made there don’t come back." footer={<Button data-ctl="CTL-P006-083" variant="primary" onClick={onClose}>Done</Button>}>
      {failed ? (
        <InlineNotice code="CH-6206" title="Your calendar links didn’t load." body="Try again." onRetry={() => setAttempt((a) => a + 1)} />
      ) : !feeds ? (
        <div style={{ display: 'grid', gap: 12 }} aria-busy="true" data-ch-code="CH-6402">
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : (
        <div ref={list}>
          {rows.map((r) => {
            const f = feeds.find((x) => x.type === r.type);
            const ask = f && asking?.type === r.type ? FEED_ASK[asking.kind] : null;
            return (
              <div key={r.type} className="ch-feed" data-feed={r.type}>
                <Seat icon={r.type === 'team' ? Users : UserRound} />
                <div className="ch-feed__t" style={{ minWidth: 0 }}>
                  <b>{r.name}</b>
                  <span>{r.desc}</span>
                  {f && <code>{webcalUrl(f.url)}</code>}
                </div>
                {f && subscribes ? (
                  <Button data-ctl="CTL-P006-160" data={{ 'data-feed-key': '' }} size="sm" leftIcon={CalendarPlus} onClick={() => openInCalendar(webcalUrl(f.url))}>
                    Subscribe
                  </Button>
                ) : f ? (
                  <Button data-ctl="CTL-P006-084" data={{ 'data-feed-key': '' }} size="sm" leftIcon={Copy} onClick={() => void copy(f)}>
                    Copy link
                  </Button>
                ) : (
                  <Button data-ctl="CTL-P006-085"
                    data={{ 'data-feed-key': '' }}
                    size="sm"
                    disabled={busy}
                    accessibleWhenDisabled
                    onClick={() => void create.run(r.type)}
                  >
                    Create link
                  </Button>
                )}
                {f && asking && ask ? (
                  <div key="ask" ref={askRef} className="ch-feed__ask" role="group" aria-label={ask.title(r.name)} data-ch-code={ask.code}>
                    <b>{ask.title(r.name)}</b>
                    <p>{ask.body}</p>
                    <div className="ch-feed__acts">
                      <Button data-ctl="CTL-P006-086" size="sm" variant="ghost" onClick={() => answered(r.type, asking.kind, false)}>
                        Keep link
                      </Button>
                      <Button data-ctl="CTL-P006-087" size="sm" variant={asking.kind === 'remove' ? 'danger' : 'primary'} busy={busy} onClick={() => confirm(r.type, asking.kind)}>
                        {ask.go}
                      </Button>
                    </div>
                  </div>
                ) : (
                  f && (
                    <div className="ch-feed__acts">
                      {subscribes && (
                        <Button data-ctl="CTL-P006-161" size="sm" variant="ghost" leftIcon={Copy} onClick={() => void copy(f)}>
                          Copy link
                        </Button>
                      )}
                      <Button data-ctl="CTL-P006-088" data={{ 'data-ask': 'new' }} size="sm" variant="ghost" leftIcon={RotateCw} disabled={busy} onClick={() => setAsking({ type: r.type, kind: 'new' })}>
                        New link
                      </Button>
                      <Button data-ctl="CTL-P006-089" data={{ 'data-ask': 'remove' }} size="sm" variant="ghost" leftIcon={Trash2} disabled={busy} onClick={() => setAsking({ type: r.type, kind: 'remove' })}>
                        Remove
                      </Button>
                    </div>
                  )
                )}
              </div>
            );
          })}
          <Settle on={[asking?.type, asking?.kind, ...feeds.map((f) => f.id)].join()} of=".ch-feed, .ch-feed > *, .ch-feed code" frame />
        </div>
      )}
    </Modal>
  );
}

/** What a create's follow-up update failed to save, in one line (F-04 ties, F-05 the lock time). */
function notSaved(d: { tiebreakFailed?: boolean; lockFailed?: boolean }): string | undefined {
  return [d.tiebreakFailed ? TIEBREAK_NOT_SAVED : '', d.lockFailed ? LOCK_NOT_SAVED : ''].filter(Boolean).join(' ') || undefined;
}
