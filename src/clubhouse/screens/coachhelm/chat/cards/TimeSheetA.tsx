'use client';

import { useState } from 'react';
import { clockIn } from '@/lib/coachhelm/v3/chat/quick-chat-week';
import { Button } from '../../../../ui/Button';
import { DateField } from '../../../../ui/DateField';
import { FormSheet } from '../../../../ui/FormSheet';
import { TimeField } from '../../../../ui/TimeField';
import { useDayWeek } from '../parts/DraftVisual';
import { useChClock } from '../../../../lib/use-clock';
import { clashOf, clockWords, hmOf, keepLength, lengthWords, minutesOf, rangeWords, type DaySlot } from './time-sheet';

/**
 * Option A's time sheet (BUILD step 9, docs/clubhouse/coachhelm-ask/TASKS.md "Changing the time"): the new time against the rest of the day
 * before anything is saved. A strip of the day, Date, Starts and Ends (the field's own list on a phone), Length. Moving the start keeps
 * the length. A time that runs into something on that day is hatched and named, with one tap to end where that thing starts, or to keep it.
 * Done sends the changed fields to the card the way the card's own form does; the card re-plans and nothing is saved until Add.
 */
export interface TimeSheetValues {
  date: string;
  start: string;
  end: string;
}
export interface TimeSheetProps {
  open: boolean;
  onClose: () => void;
  /** What the card says now. */
  initial: TimeSheetValues;
  /** The event's own name, for "would end at 6". */
  name: string;
  busy: boolean;
  error: string | null;
  onDone: (patch: Partial<TimeSheetValues>) => void;
}

const LOW = 12 * 60;
const HIGH = 20 * 60;

export function TimeSheetA({ open, onClose, initial, name, busy, error, onDone }: TimeSheetProps) {
  const [vals, setVals] = useState<TimeSheetValues>(initial);
  const [touched, setTouched] = useState<'start' | 'end' | null>(null);
  const [keptClash, setKeptClash] = useState<string | null>(null);
  const clock = useChClock();
  const week = useDayWeek(vals.date);
  const zone = week?.timeZone ?? 'UTC';
  // The read returns the day's events for the card's own date; another date has not been read, so nothing is said about it.
  const slots: DaySlot[] | null = week && vals.date === initial.date ? week.items.map((it) => {
    const a = clockIn(it.start, zone);
    const b = it.end ? clockIn(it.end, zone) : null;
    const from = a.hours * 60 + a.minutes;
    return { title: it.title, from, to: b ? b.hours * 60 + b.minutes : from + 60 };
  }) : null;
  const s = minutesOf(vals.start);
  const e = minutesOf(vals.end);
  const valid = e > s;
  const clash = slots && valid ? clashOf(slots, s, e) : null;
  const clashKey = clash ? `${clash.slot.title}:${vals.start}-${vals.end}` : null;
  const kept = clashKey !== null && keptClash === clashKey;
  const patch: Partial<TimeSheetValues> = Object.fromEntries((Object.keys(vals) as Array<keyof TimeSheetValues>).filter((k) => vals[k] !== initial[k]).map((k) => [k, vals[k]]));
  const changed = Object.keys(patch).length > 0;
  const lo = Math.min(LOW, Math.floor(Math.min(s, e) / 60) * 60);
  const hi = Math.max(HIGH, Math.ceil(Math.max(s, e) / 60) * 60);
  const pct = (m: number) => `${((Math.min(Math.max(m, lo), hi) - lo) / (hi - lo)) * 100}%`;
  const wide = (a: number, b: number) => `${((Math.min(Math.max(b, lo), hi) - Math.min(Math.max(a, lo), hi)) / (hi - lo)) * 100}%`;
  const moveStart = (next: string) => {
    const moved = keepLength(vals.start, vals.end, next);
    setTouched('start');
    setVals((v) => (moved ? { ...v, ...moved } : { ...v, start: next }));
  };
  const endAt = (hm: string) => {
    setTouched('end');
    setVals((v) => ({ ...v, end: hm }));
  };
  const nextAfter = slots && valid && !clash ? [...slots].sort((a, b) => a.from - b.from).find((x) => x.from >= e) : undefined;
  return (
    <FormSheet open={open} onClose={onClose} title="Change the time" actionLabel="Done" onAction={() => changed && valid && onDone(patch)} actionDisabled={!changed || !valid} busy={busy} dirty={changed}>
      <div className="ch-aka-ts">
        <div className="ch-aka-strip" role="img" aria-label={`${name} on the day, ${rangeWords(s, e, clock)}${clash ? `, running into ${clash.slot.title}` : ''}`}>
          <div className="trk">
            {(slots ?? []).filter((x) => x.to > lo && x.from < hi).map((x) => (
              <i key={x.title + x.from} className="is-busy" style={{ left: pct(x.from), width: wide(x.from, x.to) }}>
                <span>{x.title}</span>
              </i>
            ))}
            {valid && <b className={clash && !kept ? 'is-clash' : undefined} style={{ left: pct(s), width: wide(s, e) }} />}
          </div>
          <div className="hrs ch-num" aria-hidden="true">
            {Array.from({ length: (hi - lo) / 120 + 1 }, (_, i) => lo + i * 120).map((m) => (
              <span key={m} style={{ left: pct(m) }} data-edge={m === lo ? 'first' : m === hi ? 'last' : undefined}>
                {clockWords(m, clock).replace(':00', '')}
              </span>
            ))}
          </div>
        </div>
        <div className="ch-aka-ts__rows">
          <div className="row">
            <small aria-hidden="true">Date</small>
            <DateField label="Date" value={vals.date} onChange={(d) => setVals((v) => ({ ...v, date: d }))} disabled={busy} />
          </div>
          <div className="row">
            <small aria-hidden="true">Starts</small>
            <TimeField label="Starts" value={vals.start} onChange={moveStart} disabled={busy} />
          </div>
          <div className="row">
            <small aria-hidden="true">Ends</small>
            <TimeField label="Ends" value={vals.end} onChange={endAt} disabled={busy} />
          </div>
          <p className="ch-aka-ts__len">
            <span>Length</span>
            <b className="ch-num">{valid ? lengthWords(e - s) : '—'}</b>
            {touched && valid && <small>{touched === 'start' ? 'Kept when you move the start' : 'You changed the end'}</small>}
          </p>
        </div>
        {!valid && (
          <p className="ch-aka-ts__note is-warn" role="status">
            The end has to be after the start.
          </p>
        )}
        {clash && !kept && (
          <div className="ch-aka-ts__note is-warn" role="status">
            <p>
              <b>{s >= clash.slot.from ? `Starts while ${clash.slot.title} is on` : `Runs into ${clash.slot.title} at ${clockWords(clash.slot.from, clock)}`}.</b>{' '}
              {`${name} would ${s >= clash.slot.from ? 'run' : 'end'}${s >= clash.slot.from ? ` ${rangeWords(s, e, clock)}` : ` at ${clockWords(e, clock)}`}, so players are booked twice for ${clash.overlap} minutes.`}
            </p>
            <div className="keys">
              {s < clash.slot.from && (
                <Button data-ctl="CTL-P013-323" variant="secondary" size="sm" onClick={() => endAt(hmOf(clash.slot.from))}>
                  {`End at ${clockWords(clash.slot.from, clock)}`}
                </Button>
              )}
              <Button data-ctl="CTL-P013-324" variant="ghost" size="sm" onClick={() => setKeptClash(clashKey)}>
                {`Keep ${rangeWords(s, e, clock)}`}
              </Button>
            </div>
          </div>
        )}
        {valid && !clash && slots && (
          <p className="ch-aka-ts__note is-ok" role="status">
            {nextAfter ? `Fits. Ends before ${nextAfter.title} at ${clockWords(nextAfter.from, clock)}.` : 'Fits. Nothing else is on that day then.'}
          </p>
        )}
        {kept && (
          <p className="ch-aka-ts__note" role="status">
            {`Kept ${rangeWords(s, e, clock)}, running into ${clash?.slot.title}.`}
          </p>
        )}
        {valid && !slots && (
          <p className="ch-aka-ts__note" role="status">
            {vals.date !== initial.date ? 'The rest of that day was not read, so it is not checked for clashes.' : 'The rest of the day could not be read, so it is not checked for clashes.'}
          </p>
        )}
        {error && (
          <p className="ch-aka-ts__note is-warn" role="alert">
            {error} <b>The card has not changed.</b>
          </p>
        )}
      </div>
    </FormSheet>
  );
}
