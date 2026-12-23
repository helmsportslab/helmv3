import type { ChHomeEvent } from '../../data/home';
import { firstName } from '../../lib/names';
import { rebuiltHref } from '../../shell/nav';
import { messagesPrefillHref } from '../messages/prefill';

const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' });

/** The nudge's draft: what it's about and when, in the coach's voice. The coach reads it and presses Send. */
export function nudgeDraft(e: Pick<ChHomeEvent, 'date' | 'allDay' | 'startLabel' | 'title'>, today: string | null): string {
  const day = e.date === today ? 'today' : WEEKDAY.format(new Date(`${e.date}T12:00:00Z`));
  const at = e.allDay ? day : `${day} at ${e.startLabel}`;
  return `Can you let me know if you’re coming to ${e.title} (${at})? You can accept it on the event in Calendar.`;
}

type Waiting = ReadonlyArray<{ id: string; name: string; label?: string }>;

/** How Home says a player who hasn't answered: the loader's label tells two with one first name apart ("Sam M.", HOME-12). */
export const waitingName = (p: Waiting[number]): string => p.label ?? firstName(p.name);

/**
 * The one Nudge on Home (Up next, the Next row, Waiting on you): Messages prefilled with `nudgeDraft` for the players who haven't
 * answered. It never sends. Null with nobody to nudge, or while Messages isn't open to a coach.
 */
export function nudgeLink(e: Parameters<typeof nudgeDraft>[0], awaiting: Waiting, today: string | null): { href: string; label: string; aria: string } | null {
  if (!awaiting.length) return null;
  const href = rebuiltHref(messagesPrefillHref({ players: awaiting.map((p) => p.id), draft: nudgeDraft(e, today), title: e.title }) ?? '', 'coach');
  if (!href) return null;
  const first = waitingName(awaiting[0]!);
  return awaiting.length === 1
    ? { href, label: `Nudge ${first}`, aria: `Nudge ${first} about ${e.title}` }
    : { href, label: `Nudge ${awaiting.length}`, aria: `Nudge ${awaiting.length} players about ${e.title}` };
}
