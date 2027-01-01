'use client';

import { ArrowRight, Bed, Bus, Check, Clock, FileText, GraduationCap, Lock, Paperclip, Pencil, Plane, Repeat, Text, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getItineraryForEvent, type EventItinerary } from '@/app/golf/actions/travel';
import { addCoachBlockedTime, deleteCoachBlockedTime, updateCoachBlockedTime } from '@/app/golf/actions/calendar-blocked-time';
import { attachDocumentToEvent, detachDocumentFromEvent, getEventDocuments } from '@/app/golf/actions/event-documents';
import { getDocuments, getPreviewUrl } from '@/app/golf/actions/documents';
import { parseRecurrenceRule, serializeRecurrenceRule, type RecurrenceRule } from '@/lib/golf/recurrence';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { TimeField } from '../../ui/TimeField';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { SearchField } from '../../ui/SearchField';
import { Segmented } from '../../ui/Segmented';
import { Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { isOffline, normalise, useAction, type ServerResult } from '../../lib/use-action';
import { chReport } from '../../lib/track';
import { openPendingTab } from '../../lib/in-app-browser';
import { newRequestId } from '../../data/recruiting-shape';
import { haptic } from '../../lib/haptics';
import { useChClock } from '../../lib/use-clock';
import { addDays, dayLabel, dayNum, dowOf, fmtHour, hhmmToHour, monthName, rangeLabel, weekDates, type ChCalEvent } from './model';
import type { ChNow } from './views';
import { BackLink } from '../../ui/Section';
import { Input } from '../../ui/Input';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { SaveFailed, usePopupSave } from './save-failed';
import { Settle } from './settle';
import { loadOf } from './panel-model';
import { OtherSteps, Soon, WeekLoad } from './panel-widgets';
import { BrassSeat } from '../../ui/Brass';
import type { ChInsp } from './inspector';

const toHHMM = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const fromHHMM = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return (h ?? 0) + (m ?? 0) / 60;
};

function fileSize(b: number | null) {
  if (!b) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(3, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / 1024 ** i).toFixed(i ? 1 : 0).replace(/\.0$/, '')} ${u[i]}`;
}

/* The coach's own busy time */

export function BusyDetail({ e, now, day, zoneLabel, onBack, onEdit, onDeleted }: { e: ChCalEvent; now: ChNow; /** The coach's day around it. */ day?: ReactNode; zoneLabel: string; onBack: () => void; onEdit?: (e: ChCalEvent) => void; onDeleted: () => void }) {
  const clock = useChClock();
  const [confirm, setConfirm] = useState(false);
  // Closing the question and leaving the block's panel follow a landed remove inside the action, so the toast's Retry does them too.
  const remove = usePopupSave(
    'calendar.deleteBusy',
    async () => {
      const res = await deleteCoachBlockedTime(e.id);
      if (normalise(res).success) {
        setConfirm(false);
        onDeleted();
      }
      return res;
    },
    {
      done: `Removed · ${e.title}`,
      failed: `Couldn’t remove ${e.title}`,
      hint: 'It’s still on your calendar. Try again.',
      code: 'CH-6005',
      destructive: true,
    },
    { open: confirm },
  );
  return (
    <div className="ch-in">
      <BackLink data-ctl="CTL-P006-090" className="ch-in__up is-close" onClick={onBack}>
        Today
      </BackLink>
      <div className="ch-in__plate">
        <div className="ch-in__kick">
          <Badge tone="neutral">
            <Icon icon={Lock} size={11} />
            Your busy time
          </Badge>
        </div>
        <h2 className="ch-in__title" tabIndex={-1}>{e.title}</h2>
        {/* When is read with the name, on the plate, as an event's is (CAL-C65). */}
        <div className="ch-in__when">
          <div className="ch-in__fact">
            <Icon icon={Clock} size={15} />
            <div>
              {dayLabel(e.date, now.date)}
              <br />
              <span className="ch-num">{rangeLabel(e, clock)}</span>
              {!e.allDay && ` · ${zoneLabel}`}
            </div>
          </div>
        </div>
        <Soon e={e} now={now} />
      </div>
      {(e.recurring || e.notes) && <div className="ch-in__facts">
        {e.recurring && (
          <div className="ch-in__fact">
            <Icon icon={Repeat} size={15} />
            <div>{e.recurring}</div>
          </div>
        )}
        {e.notes && (
          <div className="ch-in__fact">
            <Icon icon={Text} size={15} />
            <div>{e.notes}</div>
          </div>
        )}
      </div>}
      {day}
      <div className="ch-in__sec">
        <p className="ch-in__quiet">Only you see this block. It keeps your own schedule honest when you plan practice.</p>
      </div>
      <div className="ch-in__sec ch-in__foot">
        {onEdit && e.busy && (
          <Button data-ctl="CTL-P006-193" variant="primary" leftIcon={Pencil} onClick={() => onEdit(e)}>
            Edit busy time
          </Button>
        )}
        <Button data-ctl="CTL-P006-091" variant="ghost" leftIcon={Trash2} onClick={() => setConfirm(true)}>
          {e.recurring ? 'Remove the series' : 'Remove busy time'}
        </Button>
      </div>
      <Modal
        code="CH-6502"
        open={confirm}
        onClose={() => setConfirm(false)}
        width={420}
        head="large"
        className="ch-ed-form ch-ed-ask"
        title={`Remove ${e.title}?`}
        description={e.recurring ? 'Every repeat comes off your calendar for good, and no one else saw it.' : 'It comes off your calendar for good, and no one else saw it.'}
        footer={
          <>
            <SaveFailed failure={remove.failure} />
            <Button data-ctl="CTL-P006-092" variant="ghost" onClick={() => setConfirm(false)}>
              Keep it
            </Button>
            <Button data-ctl="CTL-P006-093"
              variant="danger"
              busy={remove.pending}
              onClick={() => void remove.run()}
            >
              {remove.pending ? 'Removing…' : e.recurring ? 'Remove the series' : 'Remove busy time'}
            </Button>
          </>
        }
      />
    </div>
  );
}

/**
 * The trip linked to an event (golf_travel_itineraries.event_id), as Fairway's event drawer shows it: "View itinerary"
 * with the destination, to Team Hub's Travel with that trip scrolled to. Read when the event opens, for every viewer (RLS scopes it to the
 * team), with when it leaves, when it is back and the hotel for a coach and the players on the event's list (CAL-C14). Nothing is drawn while it reads, when there is no trip, or when the read fails (reported, never shown as a trip).
 */
export interface TripAway {
  eventId: string;
  from: string;
  to: string;
  leaves: number | null;
  returns: number | null;
}
export function LinkedTrip({ eventId, preview, onAway, leavesSaid = false }: { eventId: string; preview?: boolean; /** The days the trip takes, once read, for the classes under them. */ onAway?: (a: TripAway | null) => void; /** The plate already says when it leaves. */ leavesSaid?: boolean }) {
  const trip = useLinkedTrip(eventId, preview);
  // Before the paint, so the trip's facts and the classes under it land together.
  useLayoutEffect(() => {
    const d = trip?.details;
    onAway?.(d?.leaves && d.returns ? { eventId, from: d.leaves.date, to: d.returns.date, leaves: hhmmToHour(d.leaves.time), returns: hhmmToHour(d.returns.time) } : null);
  }, [trip, eventId, onAway]);
  const clock = useChClock();
  const { leaves, returns, hotel } = trip?.details ?? { leaves: null, returns: null, hotel: null };
  const at = (word: string, w: { date: string; time: string | null }) => {
    const hour = hhmmToHour(w.time);
    return `${word} ${dowOf(w.date)} ${dayNum(w.date)}${hour == null ? '' : `, ${fmtHour(hour, true, clock)}`}`;
  };
  return (
    <>
      {((leaves && !leavesSaid) || returns) && (
        <div className="ch-in__fact">
          <Icon icon={Bus} size={15} />
          <div className="ch-num">
            {leaves && !leavesSaid && <div>{at('Leaves', leaves)}</div>}
            {returns && <div>{at('Back', returns)}</div>}
          </div>
        </div>
      )}
      {hotel && (
        <div className="ch-in__fact">
          <Icon icon={Bed} size={15} />
          <div>{hotel}</div>
        </div>
      )}
      {trip && <TripLink data-ctl="CTL-P006-094" id={trip.id} place={trip.destination || trip.event_name || 'the trip'} />}
      {/* Read after the panel is up: what is under it makes room rather than jumping. */}
      <Settle on={[trip?.id, trip?.details?.leaves?.date, trip?.details?.returns?.date].join()} within=".ch-in" of=".ch-in > *, .ch-in__facts > *" frame />
    </>
  );
}

/** A prospect's dated next step (REC-C3), on a coach's calendar alone. It is written and changed in Recruiting. */
export function ProspectDetail({ e, prospect, now, onBack, events, range, go }: { e: ChCalEvent; prospect: NonNullable<ChCalEvent['prospect']>; now: ChNow; onBack: () => void; events: ChCalEvent[]; range: { from: string; to: string }; go: (i: ChInsp) => void }) {
  return (
    <div className="ch-in">
      <BackLink data-ctl="CTL-P006-188" className="ch-in__up is-close" onClick={onBack}>
        Today
      </BackLink>
      <div className="ch-in__plate">
        <div className="ch-in__kick">
          <Badge tone="neutral">
            <Icon icon={Lock} size={11} />
            Prospect
          </Badge>
        </div>
        <h2 className="ch-in__title" tabIndex={-1}>{prospect.name}</h2>
        <Soon e={e} now={now} />
      </div>
      <div className="ch-in__facts">
        <div className="ch-in__fact">
          <Icon icon={Clock} size={15} />
          <div>
            {dayLabel(e.date, now.date)}
            <br />
            {prospect.step}
          </div>
        </div>
        <div className="ch-in__fact">
          <Icon icon={GraduationCap} size={15} />
          <div>
            <Link data-ctl="CTL-P006-189" className="ch-in__trip" href={`/golf/dashboard/recruiting?prospect=${encodeURIComponent(prospect.id)}`}>
              <b>Open in Recruiting</b>
              <Icon icon={ArrowRight} size={13} />
            </Link>
          </div>
        </div>
      </div>
      <OtherSteps e={e} events={events} range={range} go={go} />
      <p className="ch-in__quiet">Only coaches see this. Change the date or the step in Recruiting.</p>
    </div>
  );
}

/** The trip linked to an event, or null: while it reads, when there is none, and when the read fails (reported). */
export function useLinkedTrip(eventId: string | null, preview?: boolean) {
  const [trip, setTrip] = useState<EventItinerary | null>(null);
  useEffect(() => {
    let live = true;
    setTrip(null);
    if (preview || !eventId) return;
    getItineraryForEvent(eventId)
      .then((res) => {
        if (!live) return;
        if (!res.success) chReport(new Error(res.error || 'linked trip read failed'), { surface: 'calendar.trip', severity: 'low' });
        setTrip(res.success ? (res.data ?? null) : null);
      })
      .catch((err) => {
        if (live) chReport(err, { surface: 'calendar.trip', severity: 'low' });
      });
    return () => {
      live = false;
    };
  }, [eventId, preview]);
  return trip;
}

/** "View itinerary · Pinehurst", to Team Hub's Travel with that trip scrolled to: for an event's linked trip and a trip of its own. */
export function TripLink({ id, place, 'data-ctl': ctl }: { id: string; place: string; 'data-ctl'?: string }) {
  return (
    <div className="ch-in__fact">
      <Icon icon={Plane} size={15} />
      <div>
        {/* Team Hub's Travel with the trip scrolled to: /travel redirects there in Clubhouse, and a layout's redirect
            can't carry `?trip=`. */}
        <Link data-ctl={ctl ?? 'CTL-P006-095'} className="ch-in__trip" href={`/golf/dashboard/team-hub?tab=travel&trip=${encodeURIComponent(id)}`}>
          View itinerary · <b>{place}</b>
          <Icon icon={ArrowRight} size={13} />
        </Link>
      </div>
    </div>
  );
}

type BusyBlock = Parameters<typeof updateCoachBlockedTime>[1];
const dowNum = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const daysApart = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
const weeklyRule = (date: string, until: string) => serializeRecurrenceRule({ frequency: 'weekly', weekdays: [dowNum(date)], until });

/** The rule a stored block repeats by, and whether this sheet can draw it: once a week, on its first day's weekday, until a day. */
function storedRepeat(busy: NonNullable<ChCalEvent['busy']>): { rule: RecurrenceRule | null; own: boolean } {
  let rule: RecurrenceRule | null;
  try {
    rule = parseRecurrenceRule(busy.rule);
  } catch {
    // A rule the parser can't read is left as it is.
    return { rule: null, own: !busy.rule };
  }
  if (!rule) return { rule: null, own: !busy.rule };
  const days = rule.weekdays ?? [];
  const oneDay = days.length === 0 || (days.length === 1 && days[0] === dowNum(busy.from));
  return { rule, own: rule.frequency === 'weekly' && (rule.interval ?? 1) === 1 && !rule.count && !!rule.until && oneDay };
}

/** One string for what the busy-time sheet holds. */
const busySig = (title: string, date: string, win: [number, number], allDay: boolean, repeat: 'none' | 'weekly', until: string) => JSON.stringify([title, date, win, allDay, repeat, until]);

/** Adds the coach's own busy time, and edits one: `block` is the block it opens with (CAL-C52). Only what changed is sent. */
export function BusySheet({ open, onClose, onSaved, today, block = null, events, range }: { /** The calendar's events and the days read, for the week's strip; without them the sheet has none. */ events?: ChCalEvent[]; range?: { from: string; to: string }; open: boolean; onClose: () => void; onSaved: (date: string) => void; today: string; block?: ChCalEvent | null }) {
  const stored = block?.busy ?? null;
  const own = !stored || storedRepeat(stored).own;
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [win, setWin] = useState<[number, number]>([9, 10]);
  const [allDay, setAllDay] = useState(false);
  const [repeat, setRepeat] = useState<'none' | 'weekly'>('none');
  const [until, setUntil] = useState(addDays(today, 56));
  const [touched, setTouched] = useState(false);
  // What the sheet opened with, to tell a change from a look (CH-8509).
  const [opened, setOpened] = useState('');
  useEffect(() => {
    if (!open) return;
    const from = block?.busy?.from ?? today;
    const rule = block?.busy ? storedRepeat(block.busy).rule : null;
    const start: Parameters<typeof busySig> = [block?.title ?? '', from, [block?.start ?? 9, block?.end ?? 10], block?.allDay ?? false, rule ? 'weekly' : 'none', rule?.until ?? addDays(from, 56)];
    setTitle(start[0]);
    setDate(start[1]);
    setWin(start[2]);
    setAllDay(start[3]);
    setRepeat(start[4]);
    setUntil(start[5]);
    setTouched(false);
    setOpened(busySig(...start));
    // The block as it was when the sheet opened: a background re-read never replaces what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, today, block?.id]);
  const week = useMemo(() => {
    const days = weekDates(date);
    return events && range && days[0]! >= range.from && days[6]! <= range.to ? loadOf(events, days, block?.id) : null;
  }, [events, range, date, block?.id]);
  const bad = !title.trim() || (!allDay && win[1] <= win[0]);
  // One request id per set of contents until an add lands: the same block sends the same id, whether the toast's
  // Retry replays it, Add is pressed again, or the sheet was closed and opened again in between, so a reply that was
  // lost after the server stored the block cannot add it a second time. Different contents get a new id, and so does
  // the next add once one has landed. A ref, not state: the toast's Retry runs an earlier render's action.
  const attempt = useRef<{ sig: string; id: string } | null>(null);
  const requestIdFor = (payload: unknown) => {
    const sig = JSON.stringify(payload);
    if (attempt.current?.sig === sig) return attempt.current.id;
    const id = newRequestId();
    attempt.current = { sig, id };
    return id;
  };
  /** What the sheet changed on the stored block, and nothing else. */
  const changes = (): BusyBlock => {
    if (!block || !stored) return {};
    const out: BusyBlock = {};
    if (title.trim() !== block.title) out.title = title.trim();
    if (date !== stored.from) {
      out.startDate = date;
      out.endDate = addDays(date, daysApart(stored.from, stored.to));
    }
    if (allDay !== block.allDay) out.allDay = allDay;
    if (!allDay && win[0] !== block.start) out.startTime = toHHMM(win[0]);
    if (!allDay && win[1] !== block.end) out.endTime = toHHMM(win[1]);
    if (own) {
      const was = storedRepeat(stored).rule;
      if (repeat === 'none' ? was : !was || was.until !== until || date !== stored.from) out.recurrenceRule = repeat === 'none' ? '' : weeklyRule(date, until);
    }
    return out;
  };
  const edit = usePopupSave(
    'calendar.editBusy',
    async () => {
      const res = await updateCoachBlockedTime(block!.id, changes());
      if (normalise(res).success) onSaved(date);
      return res;
    },
    () => ({ done: `Saved · ${title.trim()}`, failed: 'Couldn’t save your busy time', hint: 'Your changes are still here. Try again.', code: 'CH-6006' }),
    { open },
  );
  // Closing the sheet and re-reading (or moving to the block's day) follow a landed add inside the action, so the toast's Retry does them too.
  const save = usePopupSave(
    'calendar.addBusy',
    async () => {
      const block = {
        title: title.trim(),
        startDate: date,
        endDate: date,
        startTime: allDay ? undefined : toHHMM(win[0]),
        endTime: allDay ? undefined : toHHMM(win[1]),
        allDay,
        recurrenceRule: repeat === 'weekly' ? weeklyRule(date, until) : undefined,
      };
      const res = await addCoachBlockedTime({ ...block, requestId: requestIdFor(block) });
      if (normalise(res).success) {
        attempt.current = null;
        onSaved(date);
      }
      return res;
    },
    () => ({ done: `Busy time added · ${title.trim()}`, failed: "Couldn’t add your busy time", hint: 'Your entry is still here. Try again.', code: 'CH-6006' }),
    { open },
  );
  // Cancel, Close, Escape, a drag and a press outside all ask first once something has changed.
  const guard = useDiscardGuard({ open, dirty: busySig(title, date, win, allDay, repeat, until) !== opened, busy: save.pending || edit.pending, onClose });
  return (
    <>
    <Modal
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={save.pending || edit.pending}
      width={560}
      head="large"
      className="ch-ed-form"
      title={block ? 'Edit busy time' : 'Add busy time'}
      description={block?.recurring ? 'This changes every repeat. Only you see it.' : 'Blocks your own calendar. Only you see it.'}
      footer={
        <>
          <SaveFailed failure={save.failure ?? edit.failure} />
          <Button data-ctl="CTL-P006-096" variant="ghost" onClick={guard.requestClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P006-097"
            variant="primary"
            busy={save.pending || edit.pending}
            onClick={() => {
              setTouched(true);
              if (bad) {
                haptic('warning');
                return;
              }
              if (!block) return void save.run();
              if (Object.keys(changes()).length) void edit.run();
              else onClose();
            }}
          >
            {save.pending || edit.pending ? 'Saving…' : block ? 'Save changes' : 'Add busy time'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <label className="ch-field">
          <span className="ch-field__label">What</span>
          <Input kind="text" enterKeyHint="done" className="ch-input" placeholder="Recruiting call" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-invalid={touched && !title.trim()} />
          {touched && !title.trim() && (
            <span className="ch-field__help is-error" data-ch-code="CH-6103">
              Name the block so you know what it was.
            </span>
          )}
        </label>
        <div className="ch-ed-grp">
        {own && week && <WeekLoad days={week} chosen={date} onPick={(d) => (haptic('select'), setDate(d))} label="Days of that week" />}
        <div className="ch-ed__row">
          {own && <DateField label={block?.recurring ? 'First day' : 'Date'} row value={date} onChange={(v) => v && setDate(v)} />}
          <TimeField label="Start time" disabled={allDay} value={toHHMM(win[0])} onChange={(v) => v && setWin([fromHHMM(v), Math.max(fromHHMM(v) + 0.25, win[1])])} />
          <TimeField label="End time" disabled={allDay} min={toHHMM(win[0] + 0.25)} value={toHHMM(win[1])} onChange={(v) => v && setWin([win[0], fromHHMM(v)])} />
        </div>
        {touched && !allDay && win[1] <= win[0] && (
          <p className="ch-field__help is-error" data-ch-code="CH-6104">
            End has to be after the start.
          </p>
        )}
        <div className="ch-ed__opts">
          <label className="ch-switch">
            <input data-ctl="CTL-P006-098" type="checkbox" checked={allDay} onChange={(e) => (haptic('select'), setAllDay(e.target.checked))} />
            <span className="ch-switch__t" aria-hidden="true" />
            All day
          </label>
          {own ? (
            <Segmented<'none' | 'weekly'>
              label="Repeat"
              value={repeat}
              onChange={setRepeat}
              options={[
                { value: 'none', label: 'Once' },
                { value: 'weekly', label: `Weekly on ${dowOf(date)}` },
              ]}
            />
          ) : (
            <span className="ch-field__help">Repeats: {block?.recurring ?? 'on a rule of its own'}</span>
          )}
          {own && repeat === 'weekly' && (
            <div className="ch-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <span className="ch-field__label">Until</span>
              <DateField label="Until" value={until} min={date} onChange={(v) => v && setUntil(v)} />
            </div>
          )}
        </div>
        </div>
        <Settle on={[allDay, repeat, touched && bad, !!week].join()} of=".ch-field, .ch-ed-grp, .ch-ed-grp > *, .ch-ed__opts > *" frame />
      </div>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}

/* Files on an event */

/** No stored address: the documents bucket is private, so a file opens through a short-lived signed link per tap (#1259). */
type EventFile = { id: string; title: string; size: number | null; note: string | null };

export function EventFiles({ eventId, teamId, canEdit, preview }: { eventId: string; teamId: string; canEdit: boolean; preview?: boolean }) {
  const toast = useToast();
  const [files, setFiles] = useState<EventFile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    if (preview) {
      setFiles(eventId === 'e11' ? [{ id: 'd1', title: 'Pairings and tee times', size: 84 * 1024, note: null }, { id: 'd2', title: 'Local rules', size: 212 * 1024, note: null }] : []);
      return;
    }
    getEventDocuments(eventId)
      .then((r) => {
        if (!live) return;
        if (!r.success) {
          chReport(new Error(r.error || 'event files read failed'), { surface: 'calendar.files', severity: 'low' });
          setFailed(true);
          return;
        }
        setFiles((r.data ?? []).map((d) => ({ id: d.document.id, title: d.document.title, size: d.document.file_size, note: d.note })));
      })
      .catch((err) => {
        chReport(err, { surface: 'calendar.files' });
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [eventId, attempt, preview]);

  // Opening a file signs a fresh link, as Team Hub and Fairway's event drawer do (getPreviewUrl): the stored file_url is
  // a public address on a private bucket and 404s. On the web the tab opens inside the tap or Safari blocks it, so it
  // opens first and the signed link fills it in; useAction calls this straight from the tap before its first await, and
  // offline it never gets here, so no blank tab flashes. In the iOS app the file opens in the in-app browser, not
  // Safari.app (openPendingTab).
  const [opening, setOpening] = useState<string | null>(null);
  const open = useAction(
    'calendar.openFile',
    async (f: EventFile): Promise<ServerResult<{ url: string }>> => {
      if (preview) return { success: true };
      // On the web the blank tab is ours until the link lands, its way back to this page already cut.
      const win = openPendingTab();
      setOpening(f.id);
      try {
        const res = await getPreviewUrl(f.id);
        const url = res.data?.url;
        if (!url) {
          win.cancel();
          return { success: false, error: res.noContent ? 'This file has no stored copy to open.' : (res.error ?? undefined) };
        }
        win.land(url);
        return { success: true, data: { url } };
      } catch (err) {
        win.cancel();
        throw err;
      } finally {
        setOpening(null);
      }
    },
    (f) => ({ done: '', failed: `Couldn’t open ${f.title}`, hint: 'The file may have been removed. Try again, or attach it again from Documents.', code: 'CH-6024' }),
  );

  // One removal at a time: the row leaves at once, so a double tap would land on the next file's Remove.
  const [removing, setRemoving] = useState(false);
  const detach = async (f: EventFile) => {
    // Same rule as every save (CH-1903): offline, nothing is sent and nothing changes.
    if (isOffline()) {
      haptic('warning');
      toast({ tone: 'error', title: `Couldn’t remove ${f.title}: you’re offline`, body: 'Reconnect, then try again. Nothing was changed.', code: 'CH-1903' });
      return;
    }
    const prev = files;
    // The row goes with the key that was pressed: the keyboard goes on to Attach, the one key always here (`Settle`).
    setRemoving(true);
    setFiles((s) => (s ?? []).filter((x) => x.id !== f.id));
    try {
      const r = await detachDocumentFromEvent(eventId, f.id);
      if (!r.success) throw new Error(r.error || 'detach failed');
      haptic('success');
      // Undo puts the file back. Like every save it sends nothing offline, and a refusal or a throw says so (CH-6009).
      const undoFailed = (why: string, err: unknown) => {
        chReport(err instanceof Error ? err : new Error(why), { surface: 'calendar.files', action: 'calendar.undoDetach', severity: 'low' });
        haptic('error');
        toast({ tone: 'error', title: `Couldn’t put ${f.title} back`, body: 'Attach it again from Documents.', code: 'CH-6009' });
      };
      toast({
        title: `Removed · ${f.title}`,
        action: {
          label: 'Undo',
          run: () => {
            if (isOffline()) {
              haptic('warning');
              toast({ tone: 'error', title: `Couldn’t put ${f.title} back: you’re offline`, body: 'Reconnect, then attach it again from Documents. Nothing was changed.', code: 'CH-1903' });
              return;
            }
            attachDocumentToEvent(eventId, f.id, f.note ?? undefined)
              .then((x) => {
                if (x.success) setAttempt((a) => a + 1);
                else undoFailed(x.error || 'undo failed', null);
              })
              .catch((err) => undoFailed('undo threw', err));
          },
        },
      });
    } catch (err) {
      setFiles(prev);
      chReport(err, { surface: 'calendar.files', action: 'calendar.detachFile' });
      haptic('error');
      toast({ tone: 'error', title: `Couldn’t remove ${f.title}`, body: 'It’s still attached. Try again.', code: 'CH-6008' });
    } finally {
      setRemoving(false);
    }
  };

  // A player sees Files only when the event has some. Not while they load either: the placeholder then went away for
  // the usual event with none, and the sheet dropped 95px just after it rose (WebKit, 2026-10-15).
  const shown = canEdit || failed || !!files?.length;
  return (
    <>
    {shown && (
    <div className="ch-in__sec">
      <div className="ch-in__sechead">
        <BrassSeat icon={Paperclip} />
        <b>Files</b>
        {canEdit ? (
          <Button data-ctl="CTL-P006-099" size="sm" variant="ghost" leftIcon={Paperclip} onClick={() => setPicking(true)}>
            Attach
          </Button>
        ) : (
          <span className="ch-num">{files?.length ?? ''}</span>
        )}
      </div>
      {failed ? (
        <InlineNotice code="CH-6207" title="Files didn’t load." body="Try again." onRetry={() => setAttempt((a) => a + 1)} />
      ) : !files ? (
        <div aria-busy="true" data-ch-code="CH-6403">
          <Skeleton height={36} />
        </div>
      ) : !files.length ? (
        <p className="ch-in__quiet" data-ch-code="CH-6303">
          No files yet. Attach pairings, local rules or a travel sheet from Documents.
        </p>
      ) : (
        <div>
          {files.map((f) => (
            <div key={f.id} className="ch-in__file">
              <span className="ch-in__file-ic">
                <Icon icon={FileText} size={14} />
              </span>
              <button data-ctl="CTL-P006-100"
                type="button"
                className="ch-in__file-open"
                onClick={() => opening !== f.id && void open.run(f)}
                aria-disabled={opening === f.id || undefined}
                aria-busy={opening === f.id || undefined}
                aria-label={`Open ${f.title}`}
              >
                <b>{f.title}</b>
                <span>{opening === f.id ? 'Opening…' : [fileSize(f.size), f.note].filter(Boolean).join(' · ')}</span>
              </button>
              {canEdit ? (
                <IconButton data-ctl="CTL-P006-101" icon={X} size="sm" label={`Remove ${f.title}`} disabled={removing} onClick={() => void detach(f)} />
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      )}
      {canEdit && (
        <FilePicker
          open={picking}
          teamId={teamId}
          attached={new Set((files ?? []).map((f) => f.id))}
          eventId={eventId}
          preview={preview}
          onClose={() => setPicking(false)}
          onAttached={() => {
            setPicking(false);
            setAttempt((a) => a + 1);
          }}
        />
      )}
    </div>
    )}
    {/* Read after the panel is up, then a file less or more: what is under it makes room. */}
    <Settle on={failed ? 'failed' : files ? `read ${files.map((f) => f.id).join()}` : ''} within=".ch-in" of=".ch-in > *, .ch-in__sec > *, .ch-in__file" out=".ch-in__file" next='[data-ctl="CTL-P006-099"]' frame />
    </>
  );
}

function FilePicker({ open, teamId, eventId, attached, preview, onClose, onAttached }: { open: boolean; teamId: string; eventId: string; attached: Set<string>; preview?: boolean; onClose: () => void; onAttached: () => void }) {
  const [docs, setDocs] = useState<Array<{ id: string; title: string; size: number | null; category: string | null }> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    setPick(null);
    setQ('');
    if (preview) {
      setDocs([
        { id: 'd1', title: 'Pairings and tee times', size: 84 * 1024, category: 'Tournament' },
        { id: 'd3', title: 'Hotel confirmation', size: 61 * 1024, category: 'Travel' },
        { id: 'd4', title: 'Practice plan · October', size: 40 * 1024, category: 'Practice' },
      ]);
      return;
    }
    getDocuments(teamId)
      .then((r) => {
        if (!live) return;
        if (r.error || !r.data) {
          chReport(new Error(r.error || 'documents read failed'), { surface: 'calendar.files', severity: 'low' });
          setFailed(true);
          return;
        }
        setDocs(r.data.map((d) => ({ id: d.id, title: d.title, size: d.file_size, category: d.category })));
      })
      .catch((err) => {
        chReport(err, { surface: 'calendar.files' });
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [open, teamId, preview, attempt]);
  const list = useMemo(() => (docs ?? []).filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase())), [docs, q]);
  // Closing the picker and reading the event's files again follow a landed attach inside the action, so the toast's Retry does them too.
  const attach = usePopupSave(
    'calendar.attachFile',
    async (id: string) => {
      const res = await attachDocumentToEvent(eventId, id);
      if (normalise(res).success) onAttached();
      return res;
    },
    (id) => ({
      done: `Attached · ${docs?.find((d) => d.id === id)?.title ?? 'file'}`,
      failed: "Couldn’t attach the file",
      hint: 'Your choice is still here. Try again.',
      code: 'CH-6007',
    }),
    { open, away: 'Nothing was attached. Try again.' },
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={520}
      head="large"
      className="ch-ed-form"
      title="Attach a file"
      description="From your team’s Documents. Everyone invited can open it."
      footer={
        <>
          <SaveFailed failure={attach.failure} />
          <Button data-ctl="CTL-P006-102" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P006-103"
            variant="primary"
            busy={attach.pending}
            disabled={!pick}
            onClick={() => {
              if (pick) void attach.run(pick);
            }}
          >
            {attach.pending ? 'Attaching…' : 'Attach'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <SearchField value={q} onChange={setQ} placeholder="Find a document" label="Find a document" />
        {failed ? (
          <InlineNotice code="CH-6208" title="Documents didn’t load." body="Try again." onRetry={() => setAttempt((a) => a + 1)} />
        ) : !docs ? (
          <div style={{ display: 'grid', gap: 8 }} aria-busy="true" data-ch-code="CH-6404">
            <Skeleton height={50} />
            <Skeleton height={50} />
            <Skeleton height={50} />
          </div>
        ) : !docs.length ? (
          <p className="ch-in__quiet" data-ch-code="CH-6304">
            Your team has no documents yet. Upload one in Documents, then attach it here.
          </p>
        ) : (
          <div className="ch-cal-pick" role="listbox" aria-label="Documents">
            {list.map((d) => {
              const already = attached.has(d.id);
              return (
                <button data-ctl="CTL-P006-104" key={d.id} type="button" role="option" aria-selected={pick === d.id} disabled={already} className="ch-pp__row" onClick={() => (haptic('select'), setPick(d.id))}>
                  <span className="ch-in__file-ic">
                    <Icon icon={FileText} size={14} />
                  </span>
                  <span className="ch-pp__name">
                    <b>{d.title}</b>
                    <span>{already ? 'Already attached' : [d.category, fileSize(d.size)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="ch-cal-pick__ok">{pick === d.id && <Icon icon={Check} size={18} />}</span>
                </button>
              );
            })}
            {!list.length && <div className="ch-pp__empty">No document matches “{q.trim()}”.</div>}
          </div>
        )}
        <Settle on={failed ? 'failed' : docs ? 'read' : ''} of=".ch-cal-pick, .ch-in__quiet" next="input" frame />
      </div>
    </Modal>
  );
}

export const busyLabel = (e: ChCalEvent) => `${dowOf(e.date)}, ${monthName(e.date).slice(0, 3)} ${dayNum(e.date)}`;
