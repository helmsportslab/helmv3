'use client';

import { Check, ChevronDown, TriangleAlert } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { EmptyState } from '../../ui/States';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { useMarkReader } from '../../lib/use-change-marks';
import { useChClock } from '../../lib/use-clock';
import { MarkBadge, MovedAwayRow, agendaSub, useRowMark } from './change-note';
import type { ChMovedAway } from './change-view';
import { durationLabel } from './drag-model';
import { EventSeat } from './event-seat';
import { TYPE_LABEL, addDays, dayNum, dowOf, fmtHour, monthName, playerReplyNeeded, repliesOut, replyLock, rowTimes, rsvpCounts, weekDates, weekStart, type ChCalEvent, type ChCalPerson } from './model';
import { dot } from './month-dnd';
import { roundLabel } from './round-label';
import { byStart, eventTitle, type ChNow } from './views';

const vars = (v: Record<string, number>) => Object.fromEntries(Object.entries(v).map(([k, n]) => [`--ch-ag-${k}`, Math.round(n * 1e4) / 1e4])) as CSSProperties;
const DOW_LONG: Record<string, string> = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
const dayName = (d: string) => DOW_LONG[dowOf(d)] ?? dowOf(d);

/** An event on the schedule itself: not a class, a coach's own busy time, or a cancelled one. */
const scheduled = (e: ChCalEvent) => !e.cancelled && e.type !== 'class' && e.type !== 'busy';
const isComp = (e: ChCalEvent) => e.type === 'tournament' || e.type === 'qualifier';
/** One of each: an event over several days is on the list once a day, and is still one event with one set of replies. */
const oncePer = (list: ChCalEvent[]) => [...new Map(list.map((e) => [e.id, e] as const)).values()];
/** The hours an event is known to run; 0 when it has no set times of its own on the day. */
const hoursOf = (e: ChCalEvent) => (e.allDay || e.noEnd || e.span || e.start == null || e.end == null ? 0 : Math.max(0, e.end - e.start));

/**
 * One week's heading: what is in it, and how the days carry it. The counts are of the days listed under it, so a filter or
 * the folded earlier days never leave it saying more than the List shows; the strip draws the whole week, its past days quiet.
 */
function WeekHead({ week, listed, all, today, title, owed, fromToday, most }: { week: string[]; listed: ChCalEvent[]; all: ChCalEvent[]; today: string; title: string; owed: string | null; fromToday: boolean; most: number }) {
  const on = oncePer(listed.filter(scheduled));
  const every = all.filter(scheduled);
  const hours = on.reduce((t, e) => t + hoursOf(e), 0);
  const load = week.map((d) => {
    const day = every.filter((e) => e.date === d);
    const comp = day.filter(isComp);
    // A competition with no hours of its own (all day, or over several) fills its day.
    return { date: d, hours: comp.some((e) => !hoursOf(e)) ? most : day.reduce((t, e) => t + hoursOf(e), 0), any: day.length > 0, comp: comp.length > 0 };
  });
  return (
    <>
      <div className="ch-ag__wk-t">
        <h3>{title}</h3>
        <p className="ch-num">
          <span>{`${on.length ? plural(on.length, 'event') : 'No team events'}${fromToday ? ' from today' : ''}`}</span>
          {hours > 0 && <span>{durationLabel(hours)}</span>}
          {owed && <b>{owed}</b>}
        </p>
      </div>
      <span className="ch-ag__load" aria-hidden="true">
        {load.map((l) => (
          <span key={l.date} className={(l.comp ? 'is-comp' : '') + (l.date < today ? ' is-past' : '')}>
            <i className={l.any ? undefined : 'is-none'} style={vars({ v: l.any ? Math.max(0.14, l.hours / most) : 0 })} />
            <small className={l.date === today ? 'ch-br-chosen' : undefined}>{dowOf(l.date).slice(0, 1)}</small>
          </span>
        ))}
      </span>
    </>
  );
}

/** How a coach's invites stand: the share who accepted as a bar, and the faces of who hasn't answered. */
function Replies({ e, out, people, due }: { e: ChCalEvent; out: number; people: Map<string, ChCalPerson>; due: boolean }) {
  const c = rsvpCounts(e);
  const waiting = e.people.filter((p) => (e.rsvp[p] ?? 'pending') === 'pending');
  const faces = waiting.map((id) => people.get(id)).filter((p): p is ChCalPerson => !!p).slice(0, 3);
  return (
    <span className="ch-ag__rsvp">
      {out > 0 && faces.length > 0 && (
        <span className="ch-ag__faces" aria-hidden="true">
          {faces.map((p) => (
            <Avatar key={p.id} name={p.name} id={p.id} size="sm" />
          ))}
        </span>
      )}
      <span className="ch-ag__rsvp-t">
        <span className={'ch-ag__out ch-num' + (out === 0 ? ' is-all' : due ? ' is-due' : '')}>
          {/* Owner, 2026-12-03: accept, not RSVP. "4 not accepted", no going, maybe or can't breakdown. */}
          {out === 0 && <Icon icon={Check} size={13} />}
          {out === 0 ? 'All accepted' : `${out} not accepted`}
        </span>
        {out > 0 && (
          <span className="ch-ag__of ch-num">
            <i className="ch-ag__meter" aria-hidden="true" style={vars({ v: e.people.length ? c.accepted / e.people.length : 0 })} />
            <span>
              {`${c.accepted} of ${e.people.length}`}
              <span className="ch-sr-only"> accepted</span>
            </span>
          </span>
        )}
      </span>
    </span>
  );
}

export function AgendaView({
  events,
  people,
  now,
  selId,
  flagged,
  onSelect,
  viewerId,
  movedAway,
  onOpenAt,
  nothingAhead,
  clashOf,
  countReplies = false,
}: {
  events: ChCalEvent[];
  people: Map<string, ChCalPerson>;
  now: ChNow;
  selId: string | null;
  flagged: Set<string>;
  onSelect: (id: string) => void;
  /** CAL-6: a coach's rows say how many replies are still out (off for a player, and when the replies read failed). */
  countReplies?: boolean;
  /** The signed-in player: their own class is titled without their name. */
  viewerId?: string | null;
  /** P-14: events that left a day for another; each is a quiet row on the day it left. */
  movedAway?: ChMovedAway[];
  /** Opens an event on a given day (a moved-away row opens it on its new day); absent, a plain select. */
  onOpenAt?: (id: string, date: string) => void;
  /** #2854: the card drawn when every day in the range is past (CH-6301), so the list never opens on a lone button. */
  nothingAhead?: ReactNode;
  /** What each flagged event overlaps ("Overlaps 1:1 with Jonah", model.ts overlapLines): it takes a line under the row. */
  clashOf?: Map<string, string>;
}) {
  const clock = useChClock();
  const rowMark = useRowMark();
  const read = useMarkReader();
  const away = (movedAway ?? []).filter((m) => !read(m.changeId).got);
  const days = [...new Set([...events.map((e) => e.date), ...away.map((m) => m.fromDate)])].sort();
  const past = days.filter((d) => d < now.date);
  // #2854: with nothing on or after today the earlier days open on their own under the card, in date order as every agenda
  // reads, instead of the list being one "Show N earlier days" button.
  const allPast = past.length > 0 && past.length === days.length;
  const [early, setEarly] = useState(allPast);
  const list = early ? days : days.filter((d) => d >= now.date);
  // Showing or hiding the earlier days moves them in and out in place. Any other change to the days (a filter, a fresh
  // read) swaps them at once, and so does hiding them when they were all there was, since the empty card takes their place. Kept as state so a render in the middle of the move doesn't cut it short.
  // Earlier days open above today: the page rests on the latest of them with today under it, and the older ones are up from there.
  const frame = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (!early || !opened.current) return;
    opened.current = false;
    frame.current?.querySelector('[data-ag-latest]')?.scrollIntoView?.({ block: 'start' });
  }, [early]);
  const [last, setLast] = useState({ early, days: list.join(), cut: false });
  if (last.days !== list.join() || last.early !== early) setLast({ early, days: list.join(), cut: last.early === early || !list.length });
  const tomorrow = addDays(now.date, 1);
  const label = (d: string) => (d === now.date ? 'Today' : d === tomorrow ? 'Tomorrow' : `${dowOf(d)} ${dayNum(d)}`);
  const thisWeek = weekStart(now.date);
  const weekTitle = (w: string) => {
    const end = addDays(w, 6);
    if (w === thisWeek) return 'This week';
    if (w === addDays(thisWeek, 7)) return 'Next week';
    if (w === addDays(thisWeek, -7)) return 'Last week';
    return `${monthName(w)} ${dayNum(w)} to ${monthName(end) === monthName(w) ? '' : `${monthName(end)} `}${dayNum(end)}`;
  };
  // What comes next: the first event still to start, today or after, on the day it starts.
  const next = events
    .filter((e) => (e.date > now.date || (e.date === now.date && (e.start ?? 0) > now.hour)) && !e.allDay && !e.cancelled && e.start != null && (!e.span || e.span.from === e.date) && (e.type !== 'class' || e.owner === viewerId))
    .sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b))[0];
  // One scale for every week's strip, so a full week looks fuller than a light one.
  const most = Math.max(4, ...[...new Set(events.map((e) => e.date))].map((d) => events.reduce((t, e) => t + (e.date === d && scheduled(e) ? hoursOf(e) : 0), 0)));
  const inDays = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${now.date}T12:00:00Z`)) / 86400000);

  return (
    <div className="ch-ag" ref={frame}>
      {allPast && nothingAhead}
      {past.length > 0 && (
        <div className="ch-ag__earlier">
          <Button data-ctl="CTL-P006-158" size="sm" variant="ghost" leftIcon={ChevronDown} aria={{ expanded: early }} onClick={() => ((opened.current = !early), setEarly(!early))}>
            {early ? 'Hide earlier days' : `Show ${past.length} earlier ${pluralWord(past.length, 'day')}`}
          </Button>
        </div>
      )}
      {/* Only earlier days, folded (F22): the control alone left the page blank under it (iPhone pass, 12 Dec 2026). */}
      {list.length === 0 && <div className="ch-br-empty"><EmptyState compact shape="week" title="No events coming up" body="New events show here as they’re scheduled." /></div>}
      <ListPresence cut={last.cut}>
        {list.flatMap((d, at) => {
          const week = weekStart(d);
          const opens = at === 0 || weekStart(list[at - 1]!) !== week;
          const evs = events.filter((e) => e.date === d).sort(byStart);
          const rows: React.ReactNode[] = [];
          // The day's rows in time order, with the rows of events that left this day among them (P-14).
          type Entry = { at: number; e?: ChCalEvent; g?: ChMovedAway };
          const entries: Entry[] = [
            ...evs.map((e): Entry => ({ at: e.allDay ? -1 : (e.start ?? 0), e })),
            ...away.filter((m) => m.fromDate === d).map((g): Entry => ({ at: g.fromStart ?? -1, g })),
          ].sort((x, y) => x.at - y.at);
          let prev: ChCalEvent | undefined;
          entries.forEach(({ e, g }) => {
            if (g) {
              rows.push(<MovedAwayRow key={`away-${g.id}`} g={g} variant="agenda" onOpen={() => (haptic('select'), onOpenAt ? onOpenAt(g.id, g.toDate) : onSelect(g.id))} />);
              return;
            }
            if (!e) return;
            const mk = rowMark(e);
            // A player's reply still owed: marked as the phone's Day row marks it (Calendar tab scout, 2026-12-03).
            const reply = playerReplyNeeded(e, viewerId ?? null, now);
            // CAL-6: the replies a coach is still waiting on, after every other badge.
            const out = countReplies ? repliesOut(e, now) : 0;
            // Everyone in: said too, while an answer could still change.
            const allIn = countReplies && !out && e.rsvpRequired && scheduled(e) && e.people.length > 0 && !replyLock(e, now) && rsvpCounts(e).accepted === e.people.length;
            const isNext = next?.id === e.id && next.date === d;
            // A day ahead or less says how long; further off its own day says it.
            const wait = isNext ? inDays(d) * 24 + e.start! - now.hour : 0;
            const lasts = scheduled(e) ? hoursOf(e) : 0;
            // CAL-10: the same two lines as the phone's Day row, each with its half.
            const times = rowTimes(e, true, clock);
            if (d === now.date && !e.allDay && e.start! > now.hour && (!prev || prev.allDay || prev.start! <= now.hour)) {
              rows.push(
                <div key="now" className="ch-ag__now" role="separator" aria-label={`Now, ${fmtHour(now.hour, true, clock)}`}>
                  <span>Now · {fmtHour(now.hour, true, clock)}</span>
                </div>,
              );
            }
            prev = e;
            rows.push(
              <button data-ctl="CTL-P006-159"
                key={e.id}
                type="button"
                data-print-visible
                className={'ch-ag__row' + (selId === e.id ? ' is-sel' : '') + (e.type === 'class' || e.type === 'busy' ? ' is-class' : '') + (e.cancelled ? ' is-cancelled' : '') + (d === now.date && !e.allDay && e.end != null && e.end <= now.hour ? ' is-over' : '')}
                aria-pressed={selId === e.id}
                onClick={() => {
                  haptic('select');
                  // Its own day: a later day of a run opens as that day, not as the first.
                  if (onOpenAt) onOpenAt(e.id, e.date);
                  else onSelect(e.id);
                }}
              >
                <span className="ch-ag__t">
                  {times.top}
                  {times.end != null && (
                    <span>
                      {times.through && <span aria-hidden="true">– </span>}
                      {times.through && <span className="ch-sr-only">until </span>}
                      {times.end}
                    </span>
                  )}
                </span>
                <span className={'ch-ag__dot is-seat' + (isNext ? ' is-next' : '')} aria-hidden="true">
                  <EventSeat base="ch-ag__seat" type={e.type} cancelled={e.cancelled} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="ch-ag__a" data-ch-sheet-title={e.id}>{dot(e.type === 'class' && e.owner && e.owner !== viewerId && people.get(e.owner) ? `${people.get(e.owner)!.name} · ${e.title}` : e.type === 'busy' ? e.title : eventTitle(e, people, viewerId))}</span>
                  <span className="ch-ag__b">
                    {isNext && <b className="ch-ag__next ch-num">{wait <= 24 ? `In ${durationLabel(wait > 8 ? Math.round(wait) : wait)}` : 'Next'}</b>}
                    {mk && !mk.change.partial && e.type !== 'busy' ? (
                      agendaSub(e.busyOnly ? null : e.location, mk.change, TYPE_LABEL[e.type], clock)
                    ) : (
                      dot(`${e.prospect ? 'Prospect · only coaches see it' : e.type === 'busy' ? 'Your busy time · only you see it' : TYPE_LABEL[e.type]}${lasts ? ` · ${durationLabel(lasts).replaceAll(' ', '\u00a0')}` : ''}${e.location && !e.busyOnly ? ` · ${e.location}` : ''}`)
                    )}
                  </span>
                  {clashOf && flagged.has(e.id) && (
                    <span className="ch-ag__clash">
                      <Icon icon={TriangleAlert} size={13} />
                      {clashOf.get(e.id) ?? 'Overlaps another event'}
                    </span>
                  )}
                </span>
                {reply ? (
                  <Badge tone="warning">Accept</Badge>
                ) : flagged.has(e.id) && !clashOf ? (
                  <Badge tone="warning">
                    <Icon icon={TriangleAlert} size={11} />
                    Overlap
                  </Badge>
                ) : e.cancelled ? (
                  <Badge tone="warning">Cancelled</Badge>
                ) : mk ? (
                  <MarkBadge change={mk.change} />
                ) : out || allIn ? (
                  <Replies e={e} out={out} people={people} due={d === now.date} />
                ) : e.round ? (
                  // P-5 4.9: the title stays whole; the round is a trailing caption.
                  <span className="ch-ag__round ch-num">{roundLabel(e, e.title).caption}</span>
                ) : (
                  <span />
                )}
              </button>,
            );
          });
          const n = inDays(d);
          const on = evs.filter(scheduled);
          const timed = on.filter((e) => hoursOf(e) > 0);
          const from = Math.min(...timed.map((e) => e.start!));
          const to = Math.max(...timed.map((e) => e.end!));
          const sub = Math.abs(n) < 2 ? (n === -1 ? 'Yesterday' : dayName(d)) : n > 0 ? `In ${n} days` : `${-n} days ago`;
          const day = (
            <PresenceRow as="section" key={d} className={'ch-ag__day' + (d === now.date ? ' is-today' : '')} aria-label={label(d)} data-ag-latest={d === past.at(-1) ? '' : undefined}>
              <div className={'ch-ag__when' + (d === now.date ? ' is-today' : '')}>
                {/* The day's leaf: its number leads, and today's is brass. */}
                <span className={'ch-ag__leaf ch-num' + (d === now.date ? ' ch-br-chosen' : '')}>
                  <small>{monthName(d).slice(0, 3)}</small>
                  <strong>{dayNum(d)}</strong>
                </span>
                <span className="ch-ag__name">
                  <b>{d === now.date || d === tomorrow ? label(d) : dayName(d)}</b>
                  <span>{sub}</span>
                </span>
                {/* One event says its own times. */}
                {on.length > 1 && (
                  <span className="ch-ag__sum ch-num">
                    <span>{plural(on.length, 'event')}</span>
                    {timed.length > 0 && <span>{`${fmtHour(from, true, clock)} to ${fmtHour(to, true, clock)}`}</span>}
                  </span>
                )}
              </div>
              <div className="ch-ag__list ch-cal-surface">{rows}</div>
            </PresenceRow>
          );
          if (!opens) return [day];
          const under = events.filter((e) => weekStart(e.date) === week && list.includes(e.date));
          const waits = countReplies ? oncePer(under).reduce((t, e) => t + repliesOut(e, now), 0) : oncePer(under).filter((e) => playerReplyNeeded(e, viewerId ?? null, now)).length;
          return [
            <PresenceRow as="div" key={`week-${week}`} className="ch-ag__wk">
              <WeekHead most={most} week={weekDates(week)} listed={under} all={events} fromToday={week === thisWeek && !early && past.some((p) => weekStart(p) === week)} today={now.date} title={weekTitle(week)} owed={waits ? (countReplies ? `${waits} not accepted` : `${waits} to accept`) : null} />
            </PresenceRow>,
            day,
          ];
        })}
      </ListPresence>
    </div>
  );
}
