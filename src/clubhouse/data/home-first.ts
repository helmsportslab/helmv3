import type { ChHomeEvent, ChHomeWeek } from './home';

/**
 * What Home can draw from its first reads (HOME-C2): who and what day it is, what's up next and this week. It is ready while the
 * rounds, their holes and strokes gained are still being read, so the page shows it at once and the other cards fill in after.
 */
export interface ChHomeFirst {
  greeting: string;
  todayLabel: string;
  clock: { tz: string; day: string };
  week: ChHomeWeek['week'];
  /** The next team event from now; with nothing left this week, `after` is the first one past it. */
  next: ChHomeEvent | null;
  after: ChHomeEvent | null;
  afterError: boolean;
  weekNote: ChHomeWeek['weekNote'];
  /** Whom "Message" opens: the team chat for a coach, the coach's user id for a player. */
  messageTo: string | null;
}

/** A loader's early answer: null when this Home's top can't be known until everything is (a player's first week, whose greeting is a welcome). */
export type OnHomeFirst = (first: Promise<ChHomeFirst | null>) => void;

/**
 * Runs a Home loader and hands back both answers. `first` settles as soon as its own reads have, never after `full`. A `full` that fails
 * before `first` was offered fails `first` too, so a caller waiting on it always hears; and neither is an unhandled rejection.
 */
export function startHome<T>(load: (onFirst: OnHomeFirst) => Promise<T>): { first: Promise<ChHomeFirst | null>; full: Promise<T> } {
  let offer!: OnHomeFirst;
  let fail!: (reason: unknown) => void;
  const first = new Promise<ChHomeFirst | null>((resolve, reject) => {
    offer = resolve;
    fail = reject;
  });
  const full = load(offer);
  first.catch(() => {});
  full.catch(fail);
  return { first, full };
}
