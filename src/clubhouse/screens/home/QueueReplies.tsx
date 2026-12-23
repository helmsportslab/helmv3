'use client';

import { MessageSquare } from 'lucide-react';
import Link from 'next/link';
import type { ChQueueEvent } from '../../data/home-queue';
import { chTrail } from '../../lib/track';
import { useChClockText } from '../../lib/use-clock';
import { rebuiltHref } from '../../shell/nav';
import { Button } from '../../ui/Button';
import { CALENDAR, dayWord } from './event-links';
import { nudgeLink, waitingName } from './nudge-draft';

/** Names on a row before the rest become "and 3 more". */
const NAMED = 3;

/** "Eli, Sam M. and Jo", "Eli, Sam M., Jo and 3 more". */
export function whoWaits(awaiting: NonNullable<ChQueueEvent['awaiting']>): string {
  const names = awaiting.map(waitingName);
  const more = names.length - NAMED;
  if (more > 0) return `${names.slice(0, NAMED).join(', ')} and ${more} more`;
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "Today, 3:30 PM", "Tomorrow, 3:30 PM", "Fri", by the team's day. */
function when(e: ChQueueEvent, today: string | null, clockText: (s: string) => string): string {
  const day = dayWord(e.date, today ? new Date(`${today}T12:00:00Z`) : null, 'UTC') ?? 'Today';
  return e.allDay || !e.startLabel ? day : `${day}, ${clockText(e.startLabel)}`;
}

/**
 * Waiting on you's rows for events not everyone has accepted (home-50): what and when, who hasn't answered, and the same Nudge Up
 * next has, so the coach acts where they see it. The words open the event; the Nudge opens Messages prefilled and never sends.
 */
export function QueueReplies({ events, today }: { events: ChQueueEvent[]; today: string | null }) {
  const t = useChClockText();
  return (
    <>
      {events.map((e) => {
        const awaiting = e.awaiting ?? [];
        const title = e.title?.trim() || 'Event';
        const href = rebuiltHref(`${CALENDAR}?date=${e.date}&event=${e.id}`, 'coach');
        const nudge = nudgeLink({ date: e.date, allDay: !!e.allDay, startLabel: e.startLabel ?? '', title }, awaiting, today);
        const words = (
          <>
            <span className="ch-h-qsheet__n ch-num">{e.missing}</span>
            <span className="ch-h-qsheet__t">
              {title}
              <small className="ch-h-qsheet__who">{when(e, today, t)}</small>
              <small className="ch-h-qsheet__who">Not accepted: {whoWaits(awaiting)}</small>
            </span>
          </>
        );
        return (
          <li key={e.id} className="ch-h-qsheet__ask">
            {href ? (
              <Link data-ctl="CTL-P002-111" prefetch={false} href={href} className="ch-h-qsheet__row" onClick={() => chTrail('home open waiting event')}>
                {words}
              </Link>
            ) : (
              <span className="ch-h-qsheet__row">{words}</span>
            )}
            {nudge && (
              <Button data-ctl="CTL-P002-112" size="md" href={nudge.href} leftIcon={MessageSquare} aria={{ label: nudge.aria }} onNavigate={() => chTrail('home nudge from waiting')}>
                {nudge.label}
              </Button>
            )}
          </li>
        );
      })}
    </>
  );
}
