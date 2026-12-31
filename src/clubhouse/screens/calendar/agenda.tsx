'use client';

import { ChevronDown, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { EmptyState } from '../../ui/States';
import { haptic } from '../../lib/haptics';
import { pluralWord } from '../../lib/plural';
import { useMarkReader } from '../../lib/use-change-marks';
import { useChClock } from '../../lib/use-clock';
import { MarkBadge, MovedAwayRow, agendaSub, useRowMark } from './change-note';
import type { ChMovedAway } from './change-view';
import { TYPE_LABEL, addDays, dayNum, dowOf, fmtHour, monthName, playerReplyNeeded, repliesOut, rowTimes, type ChCalEvent, type ChCalPerson } from './model';
import { dot } from './month-dnd';
import { roundLabel } from './round-label';
import { byStart, eventTitle, type ChNow } from './views';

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
  const [last, setLast] = useState({ early, days: list.join(), cut: false });
  if (last.days !== list.join() || last.early !== early) setLast({ early, days: list.join(), cut: last.early === early || !list.length });
  const tomorrow = addDays(now.date, 1);
  const label = (d: string) => (d === now.date ? 'Today' : d === tomorrow ? 'Tomorrow' : `${dowOf(d)} ${dayNum(d)}`);
  const inDays = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${now.date}T12:00:00Z`)) / 86400000);

  return (
    <div className="ch-ag">
      {allPast && nothingAhead}
      {past.length > 0 && (
        <div className="ch-ag__earlier">
          <Button data-ctl="CTL-P006-158" size="sm" variant="ghost" leftIcon={ChevronDown} aria={{ expanded: early }} onClick={() => setEarly(!early)}>
            {early ? 'Hide earlier days' : `Show ${past.length} earlier ${pluralWord(past.length, 'day')}`}
          </Button>
        </div>
      )}
      {/* Only earlier days, folded (F22): the control alone left the page blank under it (iPhone pass, 12 Dec 2026). */}
      {list.length === 0 && <EmptyState compact shape="week" title="No events coming up" body="New events show here as they’re scheduled." />}
      <ListPresence cut={last.cut}>
        {list.map((d) => {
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
                className={'ch-ag__row' + (selId === e.id ? ' is-sel' : '') + (e.type === 'class' || e.type === 'busy' ? ' is-class' : '') + (e.cancelled ? ' is-cancelled' : '')}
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
                <span className={`ch-ag__dot ch-dot-${e.type}`} aria-hidden="true" />
                <span style={{ minWidth: 0 }}>
                  <span className="ch-ag__a" data-ch-sheet-title={e.id}>{dot(e.type === 'class' && e.owner && e.owner !== viewerId && people.get(e.owner) ? `${people.get(e.owner)!.name} · ${e.title}` : e.type === 'busy' ? e.title : eventTitle(e, people, viewerId))}</span>
                  <span className="ch-ag__b">
                    {mk && !mk.change.partial && e.type !== 'busy' ? (
                      agendaSub(e.busyOnly ? null : e.location, mk.change, TYPE_LABEL[e.type], clock)
                    ) : (
                      dot(`${e.prospect ? 'Prospect · only coaches see it' : e.type === 'busy' ? 'Your busy time · only you see it' : TYPE_LABEL[e.type]}${e.location && !e.busyOnly ? ` · ${e.location}` : ''}`)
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
                ) : out ? (
                  <span className={'ch-ag__out ch-num' + (d === now.date ? ' is-due' : '')}>
                    {/* Owner, 2026-12-03: accept, not RSVP. "4 not accepted", no going, maybe or can't breakdown. */}
                    {out} not accepted
                  </span>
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
          const sub = d === now.date || d === tomorrow ? `${dowOf(d)}, ${monthName(d)} ${dayNum(d)}` : n > 0 && n < 7 ? `In ${n} days` : `${monthName(d)} ${dayNum(d)}`;
          return (
            <PresenceRow as="section" key={d} className={'ch-ag__day' + (d === now.date ? ' is-today' : '')} aria-label={label(d)}>
              <div className={'ch-ag__when' + (d === now.date ? ' is-today' : '')}>
                <b>{label(d)}</b>
                <span>{sub}</span>
              </div>
              <div className="ch-ag__list ch-cal-surface">{rows}</div>
            </PresenceRow>
          );
        })}
      </ListPresence>
    </div>
  );
}
