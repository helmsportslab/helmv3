'use client';

import { CalendarDays, CalendarPlus, Clock, MessageSquare, Navigation } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { useChClock } from '../../lib/use-clock';
import { restyleClock } from '../../lib/clock-format';
import { PeekTarget, type PeekAction, type PeekLift } from '../../ui/Peek';
import { draggable } from './drag-model';
import { rebuiltHref } from '../../shell/nav';
import { messagesPrefillHref } from '../messages/prefill';
import { dayNum, dowOf, fmtHour, monthName, rangeLabel, TYPE_LABEL, type ChCalEvent, type ChCalPerson } from './model';
import { TYPE_ICON } from './type-icon';
import { EventLiveRow } from './live-events';
import { useRowMark } from './change-note';
import { addToCalendarInApp, addsInApp, eventIcsHref, offersAddToCalendar, openInCalendar, useLiveFeed } from './add-to-calendar';
import { useToast } from '../../ui/Toast';

/**
 * P006-C3: an event peeks where it is listed: a hold on the phone's agenda row, a rest of the pointer on a week block.
 * The card says what, when, where and, when the event asks for replies, who has answered; the actions open it, and for
 * the coach, Nudge the people who haven't replied (Messages, prefilled; the coach presses Send) and, off site, Directions (a plain maps link).
 */
const OFF_SITE = new Set(['qualifier', 'tournament', 'travel']);

/** The way there in Maps, for an event off campus: "Practice green" is not a place a maps app can find. */
export const directionsHref = (type: ChCalEvent['type'], place: string | null | undefined): string | null =>
  place && OFF_SITE.has(type) ? `https://maps.apple.com/?q=${encodeURIComponent(place)}` : null;

/**
 * The players a coach can nudge on an event: those still to reply on an event that asks for replies (one that doesn't has
 * no one to nudge, owner 2026-10-08), and only those still on the team: a player who has left reads "Former member" and
 * isn't nudged (CAL-7).
 */
export function nudgeTargets(e: Pick<ChCalEvent, 'rsvpRequired' | 'people' | 'rsvp'>, people: Map<string, ChCalPerson>): string[] {
  return e.rsvpRequired ? e.people.filter((p) => (e.rsvp[p] ?? 'pending') === 'pending' && people.has(p)) : [];
}

/**
 * Nudge: a message to the players still to reply (Messages, prefilled; the coach presses Send, so nothing is sent from
 * the Calendar). One source for the peek's action and the Responses panel's (CAL-7). Null with no one to nudge, or where
 * Messages isn't built for the coach.
 */
export function nudgeLink(e: ChCalEvent, waiting: string[], people: Map<string, ChCalPerson>): { href: string; label: string } | null {
  if (!waiting.length) return null;
  // The nudge is a message to the players, so its time is written in the app's own voice (12 hours), not this device's clock.
  const when = e.allDay ? `${dowOf(e.date)}, ${monthName(e.date)} ${dayNum(e.date)}` : `${dowOf(e.date)}, ${monthName(e.date)} ${dayNum(e.date)} at ${fmtHour(e.start!)}`;
  const href = messagesPrefillHref({ players: waiting, draft: `Can you accept ${e.title} (${when})? It’s on the event in Calendar.`, title: e.title });
  const nudge = href ? rebuiltHref(href) : null;
  if (!nudge) return null;
  const first = waiting.length === 1 ? (people.get(waiting[0]!)?.name.split(' ')[0] ?? 'them') : null;
  return { href: nudge, label: first ? `Nudge ${first}` : `Nudge ${waiting.length}` };
}

/**
 * `addToCalendar`: offer NA-6's Add to Calendar (offersAddToCalendar decides; it needs the person's live-feed reading).
 * True opens the event's calendar file (the web); a function is the app's own way (iOS's New Event sheet).
 */
export function eventPeekActions(e: ChCalEvent, coach: boolean, people: Map<string, ChCalPerson>, onOpen: () => void, onAdjust?: () => void, addToCalendar: boolean | (() => void) = false): PeekAction[] {
  const nudge = coach ? nudgeLink(e, nudgeTargets(e, people), people) : null;
  const way = directionsHref(e.type, e.location);
  return [
    { label: 'Open', icon: CalendarDays, onSelect: onOpen },
    // P-4 4.7.6: resize and fine moves on touch, where grips are no finger targets.
    ...(onAdjust && draggable(e, coach) === 'timed' && !e.span ? [{ label: 'Adjust time', icon: Clock, onSelect: onAdjust }] : []),
    ...(nudge ? [{ label: nudge.label, icon: MessageSquare, href: nudge.href }] : []),
    ...(way ? [{ label: 'Directions', icon: Navigation, href: way }] : []),
    // NA-6: iOS's own event preview, with Add (a full navigation to the event's calendar file, not a page); in the app,
    // iOS's New Event sheet, filled in.
    ...(addToCalendar
      ? [{ label: 'Add to Calendar', icon: CalendarPlus, onSelect: typeof addToCalendar === 'function' ? addToCalendar : () => openInCalendar(eventIcsHref(e.id)) }]
      : []),
  ];
}

export function EventPeekCard({ e, coach, people }: { e: ChCalEvent; coach: boolean; people: Map<string, ChCalPerson> }) {
  const clock = useChClock();
  const counts = { accepted: 0, maybe: 0, declined: 0, pending: 0 };
  for (const p of e.people) counts[(e.rsvp[p] ?? 'pending') as keyof typeof counts] += 1;
  const waiting = e.people.filter((p) => (e.rsvp[p] ?? 'pending') === 'pending').map((p) => people.get(p)?.name.split(' ')[0]).filter(Boolean);
  const mark = useRowMark()(e);
  return (
    <div className="ch-evpeek">
      <span className="ch-evpeek__k">
        <Icon icon={TYPE_ICON[e.type]} size={13} />
        {TYPE_LABEL[e.type]}
      </span>
      <b className="ch-evpeek__t">{e.title}</b>
      <span className="ch-evpeek__m ch-num">
        {dowOf(e.date)}, {monthName(e.date)} {dayNum(e.date)} · {rangeLabel(e, clock)}
      </span>
      {e.location && <span className="ch-evpeek__m">{e.location}</span>}
      {coach && <EventLiveRow e={e} />}
      {/* P-14: what changed, in one quiet line (the strike is static here; nothing animates in a peek). */}
      {mark && (
        <span className="ch-evpeek__chg">
          {restyleClock(mark.change.panelLine1, clock)}
          {mark.change.byLabel && mark.change.byLabel !== 'you' ? ` · ${mark.change.byLabel}` : ''}
        </span>
      )}
      {coach && e.people.length > 0 && !e.rsvpRequired && (
        // No replies asked for: the card says who is on it, never a reply count.
        <span className="ch-evpeek__r ch-num">
          <b>{e.people.length}</b> invited
        </span>
      )}
      {coach && e.people.length > 0 && e.rsvpRequired && (
        <span className="ch-evpeek__r ch-num">
          {/* Owner, 2026-12-03: accepted or not, no going / maybe / can't breakdown. */}
          <b>{counts.accepted}</b> of {e.people.length} accepted
          {waiting.length ? ` · not accepted: ${waiting.slice(0, 3).join(', ')}${waiting.length > 3 ? ` and ${waiting.length - 3} more` : ''}` : ''}
        </span>
      )}
    </div>
  );
}

/** Wraps an event's row or block so it peeks; the row keeps its own tap. Classes and busy time don't peek. */
export function EventPeek({
  e,
  coach,
  people,
  onOpen,
  onAdjust,
  lift,
  disabled = false,
  children,
}: {
  e: ChCalEvent;
  coach: boolean;
  people: Map<string, ChCalPerson>;
  onOpen: () => void;
  /** P-4: the peek's "Adjust time" (a coach's movable timed event). */
  onAdjust?: () => void;
  /** P-4: the hold picks the event up (a coach's movable event). */
  lift?: PeekLift;
  disabled?: boolean;
  children: ReactNode;
}) {
  const live = useLiveFeed();
  const toast = useToast();
  if (e.type === 'class' || e.type === 'busy') return <>{children}</>;
  const offered = offersAddToCalendar(e, live);
  const add =
    offered && addsInApp()
      ? () => void addToCalendarInApp(e.id, () => toast({ tone: 'error', title: 'Couldn’t open Add to Calendar', body: 'Nothing was added. Try again.' }))
      : offered;
  return (
    <PeekTarget label={e.title} disabled={disabled} lift={lift} pressIn="lift-only" card={() => <EventPeekCard e={e} coach={coach} people={people} />} actions={eventPeekActions(e, coach, people, onOpen, onAdjust, add)}>
      {children}
    </PeekTarget>
  );
}
