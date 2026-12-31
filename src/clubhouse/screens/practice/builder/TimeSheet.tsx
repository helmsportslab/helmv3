'use client';

import { CalendarDays } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { updateGolfEvent } from '@/app/golf/actions/calendar-events';
import { setPracticePlanTime } from '@/app/golf/actions/practice-schedule';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { offsetMinutesFor } from '@/lib/golf/timezone';
import { formatWith, isoDay } from '../../../lib/dates';
import { haptic } from '../../../lib/haptics';
import { chReport } from '../../../lib/track';
import { localToday } from '../../../ui/date-time';
import { DateField, MonthGrid } from '../../../ui/DateField';
import { Icon } from '../../../ui/Icon';
import { PillGroup } from '../../../ui/Segmented';
import { Switch } from '../../../ui/Switch';
import { TimeField } from '../../../ui/TimeField';
import { PracticeSheet } from '../PracticeSheet';
import { minutesWords } from './call-sheet-model';
import '../../../styles/practice-builder-time.css';

/**
 * Day and time (RD-001, p_time, I-30, D-1): one sheet on the phone, one popover on a desk (TimePopover.tsx), the same draft under both.
 * Day, Starts and Ends, a line saying whether the plan fits, how early players arrive, and the "Move the calendar event too" switch (the
 * phone has it in the sheet, the desk under the fields in Plan details, A_d_loaded). Nothing is written until Save: Save moves the calendar
 * event once (`updateGolfEvent`, then `router.refresh()`) and puts the arrival time into the plan, which then saves through autosave like any
 * edit. Cancel throws the draft away.
 *
 * The switch is on by default, and on is the only way a time changes today: the practice's time is the calendar event's. A plan that keeps a
 * time of its own needs the plan to store one, which it does not yet, so with the switch off a changed time cannot be saved (Save is off and
 * one line says why). The arrival time is the plan's own and saves either way.
 */

/** What the calendar's update takes from this sheet, and what it hands back: the slice of `updateGolfEvent` the builder uses. */
export interface SaveEventInput {
  startDate: string;
  startTime: string;
  endTime?: string;
  timezoneOffset?: number;
}
export type SaveEvent = (eventId: string, input: SaveEventInput) => Promise<{ success: boolean; error?: string }>;

/** The plan-only time write (O-2); `setPracticePlanTime` when omitted. A test hands in its own. */
export type SavePlanTime = (input: { planId: string; date: string; start: string; end: string | null } | { planId: string; clear: true }) => Promise<{ success: boolean; error?: string }>;

export type ArriveMin = PlanBodyV2['arrivalBufferMin'];

/** The practice and the plan, as the sheet and the popover read them. */
export interface TimeDraftConfig {
  /** The calendar event the practice is. Empty: nothing to move (a preview). */
  eventId: string;
  /** The practice's start and end as instants (ChBuilderData.start and .end); `end` is missing when the calendar has none. */
  start: string;
  end?: string | null;
  /** The team's zone: the times are read and written on its wall clock (ChBuilderData.zone). */
  zone: string;
  /** The practice belongs to a series: the calendar line then says only this one moves (ChBuilderData.inSeries). */
  inSeries: boolean;
  /** Minutes the plan on screen takes, for the line that says whether it fits. */
  plannedMin: number;
  /** The plan's stored arrival time; the draft starts from it. */
  arrivalBufferMin: ArriveMin;
  /** Ends is already set to this ("HH:mm" on the zone's clock) as an unsaved change: Extend opens the sheet this way and writes nothing. */
  endPreset?: string;
  /** Save puts the arrival time into the plan. Called once, only on Save, and only when it changed. */
  onArrive: (min: ArriveMin) => void;
  /** The calendar write; `updateGolfEvent` when omitted. A test hands in its own. */
  saveEvent?: SaveEvent;
  /** What follows a move; `router.refresh()` when omitted. */
  refresh?: () => void;
  /** A preview has no calendar: Save only closes it (and still carries the arrival time into the plan). */
  previewing?: boolean;
  /** "Move the calendar event too", held by the page (the desk's switch sits in Plan details, outside the popover). Omitted: the draft keeps its own, on at each opening. */
  moveEvent?: boolean;
  /** O-2: the plan the time belongs to. With the switch Off, Save gives the plan its own time and leaves the event. */
  planId?: string;
  /** O-2: `start`/`end` are the plan's own time. The switch On then clears it after it moves the event, so the plan follows the event again. */
  ownTime?: boolean;
  /** O-2: the database can hold a plan's own time. False (the migration not yet applied): the switch Off holds Save and says why. */
  planTimeReady?: boolean;
  /** The plan-only write; `setPracticePlanTime` when omitted. */
  savePlanTime?: SavePlanTime;
}

/* ------------------------------------------------------------------ pure parts */

/** The wall clock of an instant in a zone as "HH:mm" (24-hour), the form the calendar's update takes. Copied from Builder's `zonedClock`. */
export const zonedClock = (iso: string, zone: string): string => formatWith(new Date(iso), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone });
/** The calendar day of an instant in a zone as "yyyy-mm-dd". Copied from Builder's `zonedDate`. */
export const zonedDate = (iso: string, zone: string): string => isoDay(iso, zone);

const minutesOf = (hhmm: string): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** "5:00 PM" from "17:00", with a no-break space so AM and PM never wrap alone. */
export function clockWords(hhmm: string): string {
  const t = minutesOf(hhmm);
  if (t === null) return '';
  const h = Math.floor(t / 60);
  return `${h % 12 || 12}:${String(t % 60).padStart(2, '0')}\u00a0${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Whether the plan fits the window the draft makes: "Your plan takes 3 h, so 5:00 PM fits." or "Your plan takes 3 h 20 min, 20 min past 5:00 PM."
 * Null with no end (the bar says what is planned) and while Ends is not after Starts (the sheet says that instead).
 */
export function fitsLine(plannedMin: number, start: string, end: string): string | null {
  const s = minutesOf(start);
  const e = minutesOf(end);
  if (s === null || e === null || e <= s) return null;
  const takes = `Your plan takes ${minutesWords(plannedMin)}`;
  const over = plannedMin - (e - s);
  return over > 0 ? `${takes}, ${minutesWords(over)} past ${clockWords(end)}.` : `${takes}, so ${clockWords(end)} fits.`;
}

/** The line for a practice in a series: only this one moves. Null for a practice on its own. */
export const calendarLine = (inSeries: boolean): string | null => (inSeries ? 'Only this practice moves, not the rest of the series.' : null);

/** The switch row (A_d_loaded): its name and the line under it. */
export const MOVE_EVENT_LABEL = 'Move the calendar event too';
export const MOVE_EVENT_SUB = 'Players see the new time on their calendar.';
/** With the switch off: why a new time can't be saved (the plan has no time of its own to keep yet). */
export const MOVE_EVENT_OFF = 'For now the time can only change with the calendar event. Turn this on to save a new time.';
/** Off, once a plan can hold its own time (O-2): the calendar keeps its time and the plan takes the new one. */
export const MOVE_EVENT_OFF_PLAN = 'The calendar event keeps its time. Players see the new time on the plan, and get an alert if it’s published.';

export const ENDS_AFTER_START = 'Ends must be after it starts.';
export const MOVE_FAILED = 'Couldn’t move the practice. Try again.';

/** The chips for Players arrive early: On time and 5 to 20 min, plus the stored 25 or 30 when the plan has one (it is then the chosen chip). */
export const arriveChips = (stored: number): ArriveMin[] => [0, 5, 10, 15, 20, ...(stored === 25 || stored === 30 ? [stored] : [])] as ArriveMin[];
const arriveLabel = (n: number): string => (n === 0 ? 'On time' : `${n}\u00a0min`);

/* ------------------------------------------------------------------ the draft */

export interface TimeDraft {
  date: string;
  start: string;
  end: string;
  arrive: ArriveMin;
  setDate: (v: string) => void;
  setStart: (v: string) => void;
  setEnd: (v: string) => void;
  setArrive: (v: ArriveMin) => void;
  /** Ends is set and is not after Starts. */
  endsBeforeStart: boolean;
  /** Save can run: there is a start and Ends is not before it. */
  valid: boolean;
  /** The day, start or end differs from the calendar's: the event is written on Save. */
  moved: boolean;
  /** The coach changed the day, start or end since this opened (an end that Extend set is not their change). */
  edited: boolean;
  /** "Move the calendar event too": on by default. */
  moveEvent: boolean;
  setMoveEvent: (v: boolean) => void;
  /** The time changed with the switch off: Save is off, and MOVE_EVENT_OFF says why. */
  heldByCalendar: boolean;
  /** O-2: the switch Off saves the plan's own time (the database holds it and there is a plan). */
  planTime: boolean;
  fits: string | null;
  calendarLine: string | null;
  chips: ArriveMin[];
  busy: boolean;
  /** The calendar's own message (or ours) under Save; the sheet stays open. */
  error: string | null;
  /** Writes the draft. Resolves true once it is saved and the sheet or popover has been told to close. */
  save: () => Promise<boolean>;
}

/**
 * The draft behind both rooms. It starts over each time `open` turns on, from the practice as the calendar has it (or Extend's preset Ends),
 * and Save is the only thing that writes. A calendar write that fails leaves everything as it was, the arrival time included.
 */
export function useTimeDraft(cfg: TimeDraftConfig, open: boolean, onDone: () => void): TimeDraft {
  const router = useRouter();
  const was = {
    date: zonedDate(cfg.start, cfg.zone),
    start: zonedClock(cfg.start, cfg.zone),
    end: cfg.end ? zonedClock(cfg.end, cfg.zone) : '',
  };
  const fresh = () => ({ date: was.date, start: was.start, end: cfg.endPreset ?? was.end, arrive: cfg.arrivalBufferMin });
  const [draft, setDraft] = useState(fresh);
  const [ownMove, setOwnMove] = useState(true);
  const moveEvent = cfg.moveEvent ?? ownMove;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  // Each opening starts from the plan as it is now, so a Cancelled change never comes back.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setDraft(fresh());
      setOwnMove(true);
      setError(null);
    }
  }

  const s = minutesOf(draft.start);
  const e = minutesOf(draft.end);
  const endsBeforeStart = s !== null && e !== null && e <= s;
  const moved = draft.date !== was.date || draft.start !== was.start || draft.end !== was.end;
  const edited = draft.date !== was.date || draft.start !== was.start || draft.end !== (cfg.endPreset ?? was.end);
  // Off saves the plan's own time; only a database without it (or a plan with no id) still holds Save.
  const planTime = !!(cfg.planTimeReady && cfg.planId);
  const heldByCalendar = moved && !moveEvent && !planTime;
  const valid = draft.start !== '' && !endsBeforeStart && !heldByCalendar;

  const save = async (): Promise<boolean> => {
    if (running.current || !valid) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const ownWrite = cfg.savePlanTime ?? setPracticePlanTime;
      const planWrite = async (input: Parameters<SavePlanTime>[0]): Promise<boolean> => {
        const res = await ownWrite(input).catch((err: unknown) => {
          chReport(err, { surface: 'practice.builder', action: 'practice.planTime', severity: 'high' });
          return null;
        });
        if (res?.success) return true;
        haptic('error');
        setError(res?.error || MOVE_FAILED);
        return false;
      };
      // Off: the plan takes its own time and the calendar event stays.
      if (moved && !cfg.previewing && !moveEvent && cfg.planId) {
        if (!(await planWrite({ planId: cfg.planId, date: draft.date, start: draft.start, end: draft.end || null }))) return false;
        haptic('success');
      } else if (moved && !cfg.previewing && cfg.eventId) {
        const write = cfg.saveEvent ?? updateGolfEvent;
        // The offset is the zone's at the chosen day and time, so a move across a clock change still lands on the right hour (as Builder's movePractice).
        const res = await write(cfg.eventId, { startDate: draft.date, startTime: draft.start, endTime: draft.end || undefined, timezoneOffset: offsetMinutesFor(draft.date, draft.start, cfg.zone) ?? undefined }).catch((err: unknown) => {
          chReport(err, { surface: 'practice.builder', action: 'practice.moveTime', severity: 'high' });
          return null;
        });
        if (!res?.success) {
          haptic('error');
          setError(res?.error || MOVE_FAILED);
          return false;
        }
        // On, for a plan that had its own time: it follows the moved event again. A failed clear says so; the event has moved.
        if (cfg.ownTime && cfg.planId && !(await planWrite({ planId: cfg.planId, clear: true }))) {
          (cfg.refresh ?? (() => router.refresh()))();
          return false;
        }
        haptic('success');
      }
      if (draft.arrive !== cfg.arrivalBufferMin) cfg.onArrive(draft.arrive);
      if (moved && !cfg.previewing && (cfg.eventId || cfg.planId)) (cfg.refresh ?? (() => router.refresh()))();
      onDone();
      return true;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return {
    ...draft,
    setDate: (date) => setDraft((d) => ({ ...d, date })),
    setStart: (start) => setDraft((d) => ({ ...d, start })),
    setEnd: (end) => setDraft((d) => ({ ...d, end })),
    setArrive: (arrive) => setDraft((d) => ({ ...d, arrive })),
    endsBeforeStart,
    valid,
    moved,
    edited,
    moveEvent,
    setMoveEvent: setOwnMove,
    heldByCalendar,
    planTime,
    fits: fitsLine(cfg.plannedMin, draft.start, draft.end),
    calendarLine: calendarLine(cfg.inSeries),
    chips: arriveChips(cfg.arrivalBufferMin),
    busy,
    error,
    save,
  };
}

/* ------------------------------------------------------------------ the body */

/** Which parts of the draft a room shows: the sheet has Day, time and arrive; the time popover no Day; the date popover only the month. */
export interface TimeParts {
  day?: boolean;
  /** The month itself, in place of the Day row: the date popover. */
  grid?: boolean;
  time?: boolean;
  arrive?: boolean;
  /** The "Move the calendar event too" row (the phone sheet; the desk shows it in Plan details). */
  move?: boolean;
}

/** One row of the grouped card: its name, and the field on the right. The field's own label names it for assistive tech. */
function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="ch-prb-time-row">
      <span className="ch-prb-time-row__k" aria-hidden="true">
        {name}
      </span>
      <div className="ch-prb-time-row__v">{children}</div>
    </div>
  );
}

/** What the draft says under its rows: the fits line (or why Save is off), Players arrive early, the calendar sentence, and a failed save in red. */
export function TimeDraftBody({ draft, parts = { day: true, time: true, arrive: true, move: true }, idPrefix = 'ch-prb-time' }: { draft: TimeDraft; parts?: TimeParts; idPrefix?: string }) {
  const fieldHelp = `${idPrefix}-help`;
  return (
    <div className="ch-prb-time">
      {parts.grid && <MonthGrid value={draft.date} today={localToday()} weekStart={0} phone={false} grab onPick={draft.setDate} />}
      {(parts.day || parts.time) && (
        <div className="ch-prb-time-rows">
          {parts.day && (
            <Row name="Day">
              <DateField label="Day" value={draft.date} onChange={draft.setDate} />
            </Row>
          )}
          {parts.time && (
            <>
              <Row name="Starts">
                <TimeField label="Starts" value={draft.start} onChange={draft.setStart} />
              </Row>
              <Row name="Ends">
                <TimeField label="Ends" value={draft.end} placeholder="Add an end time" onChange={draft.setEnd} aria-invalid={draft.endsBeforeStart || undefined} aria-describedby={draft.endsBeforeStart ? fieldHelp : undefined} />
              </Row>
            </>
          )}
        </div>
      )}
      {parts.time && draft.endsBeforeStart && (
        <p id={fieldHelp} className="ch-prb-time-line is-error" role="alert">
          {ENDS_AFTER_START}
        </p>
      )}
      {parts.time && draft.fits && (
        <p className="ch-prb-time-line" role="status">
          {draft.fits}
        </p>
      )}
      {parts.arrive && (
        <div className="ch-prb-time-arrive">
          <span className="ch-prb-time-arrive__k" aria-hidden="true">
            Players arrive early
          </span>
          <PillGroup<string>
            solid
            label="Players arrive early"
            value={String(draft.arrive)}
            options={draft.chips.map((n) => ({ value: String(n), label: arriveLabel(n) }))}
            onChange={(v) => draft.setArrive(Number(v) as ArriveMin)}
          />
        </div>
      )}
      {parts.move ? (
        <MoveEventRow on={draft.moveEvent} onChange={draft.setMoveEvent} seriesLine={draft.calendarLine} planTime={draft.planTime} />
      ) : (
        draft.calendarLine && (
          <p className="ch-prb-time-cal">
            <Icon icon={CalendarDays} size={16} />
            <span>{draft.calendarLine}</span>
          </p>
        )
      )}
      {draft.error && (
        <p className="ch-prb-time-line is-error" role="alert">
          {draft.error}
        </p>
      )}
    </div>
  );
}

/**
 * "Move the calendar event too" (A_d_loaded, A_p_edit's sheets): a grouped row with its name, "Players see the new time on their calendar."
 * and the switch. Off, one plain line under it says a new time can't be saved yet; a practice in a series adds that only it moves.
 */
export function MoveEventRow({ on, onChange, seriesLine, desk = false, planTime = false }: { on: boolean; onChange: (next: boolean) => void; seriesLine?: string | null; desk?: boolean; planTime?: boolean }) {
  return (
    <div className="ch-prb-time-move-wrap">
      <div className={'ch-prb-time-move' + (desk ? ' is-desk' : '')} data-ch="move-calendar-event">
        <div className="ch-prb-time-move__txt">
          <p className="ch-prb-time-move__name">{MOVE_EVENT_LABEL}</p>
          <p className="ch-prb-time-move__sub">{MOVE_EVENT_SUB}</p>
        </div>
        {/* The row names the switch in words already, so its own label is for assistive tech alone. */}
        <Switch checked={on} hideLabel label={MOVE_EVENT_LABEL} onChange={onChange} />
      </div>
      {!on && (
        <p className="ch-prb-time-line" role="status">
          {planTime ? MOVE_EVENT_OFF_PLAN : MOVE_EVENT_OFF}
        </p>
      )}
      {seriesLine && <p className="ch-prb-time-line">{seriesLine}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ the phone sheet */

export interface TimeSheetProps extends TimeDraftConfig {
  open: boolean;
  /** Cancel, a swipe down, Esc, the dim, and a saved Save all end here. */
  onClose: () => void;
}

/**
 * The phone's Day and time sheet (and the inspector's twin when a desk shows it as a modal): Cancel, "Day and time", Save. Save is the one
 * button on both; it is off while Ends is not after Starts.
 */
export function TimeSheet({ open, onClose, ...cfg }: TimeSheetProps) {
  const draft = useTimeDraft(cfg, open, onClose);
  return (
    <PracticeSheet open={open} onClose={onClose} title="Day and time" actionLabel="Save" onAction={() => void draft.save()} actionDisabled={!draft.valid} busy={draft.busy} dirty={draft.edited || draft.arrive !== cfg.arrivalBufferMin}>
      <TimeDraftBody draft={draft} />
    </PracticeSheet>
  );
}
