import type { ChPlayerAsks } from '../../data/player-home';
import type { ChAskItem } from '../../data/player-home';
import { weekdayMonthDay } from '../../lib/dates';
import { plural } from '../../lib/plural';

/** "2 to accept · 1 to acknowledge · 1 task due": only the parts that aren't zero (owner: accept or acknowledge, never "reply"). */
export function asksParts(asks: ChPlayerAsks | null | undefined): string[] {
  if (!asks) return [];
  return [
    asks.rsvps ? `${asks.rsvps} to accept` : null,
    asks.acks ? `${asks.acks} to acknowledge` : null,
    asks.tasksDue ? `${plural(asks.tasksDue, 'task')} due` : null,
  ].filter((p): p is string => !!p);
}

/** "Task · due Fri, Oct 16", "Task · overdue since Thu, Oct 1". `today` is the team's YYYY-MM-DD, when known. */
export function taskLine(due: string, today: string | null): string {
  const day = weekdayMonthDay(due);
  return today && due < today ? `Task · overdue since ${day}` : `Task · due ${day}`;
}

/** The ask to answer first: a task already overdue, then the soonest event to accept, the soonest task due, the newest post. */
export function firstAsk(items: readonly ChAskItem[], today: string | null): ChAskItem | null {
  const kind = (k: ChAskItem['kind']) => items.find((x) => x.kind === k);
  return items.find((x) => x.kind === 'task' && !!today && x.due < today) ?? kind('event') ?? kind('task') ?? kind('ack') ?? null;
}

/** The asks in the page's order; the one its card names (`first`) moves to the top when it would fall past the `shown` rows. */
export function keepInView(items: readonly ChAskItem[], first: ChAskItem | null, shown: number): ChAskItem[] {
  return first && items.indexOf(first) >= shown ? [first, ...items.filter((x) => x !== first)] : [...items];
}

/** What the first ask wants and by when: "To accept · Fri · 8:42 AM", "Task · due Fri, Oct 16", "To acknowledge". */
export function askNote(x: ChAskItem, today: string | null): string {
  if (x.kind === 'event') return `To accept · ${x.when}`;
  return x.kind === 'task' ? taskLine(x.due, today) : 'To acknowledge';
}
