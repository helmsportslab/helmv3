import type { ChPlayerAsks } from '../../data/player-home';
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
