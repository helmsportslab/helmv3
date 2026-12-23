/** What decides an open event's place in a list: its days and how it reads on the team's day. */
interface OpenEvent {
  status: string;
  show: string;
  startDate: string;
  endDate: string;
}

/**
 * The events that are not completed, in two groups (TRN-C36). `coming`: still has a day to play, the ones being played
 * now or today first, then by start. `toClose`: every day has passed and nobody closed it, newest first. A forgotten
 * event used to sort first by its old date, and stood as the next event for as long as it stayed open.
 */
export function openEvents<T extends OpenEvent>(events: readonly T[], today: string): { coming: T[]; toClose: T[] } {
  const open = events.filter((e) => e.status !== 'complete');
  const onNow = (e: T) => (e.show === 'live' || e.show === 'today' ? 0 : 1);
  return {
    coming: open.filter((e) => e.endDate >= today).sort((a, b) => onNow(a) - onNow(b) || a.startDate.localeCompare(b.startDate)),
    toClose: open.filter((e) => e.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate)),
  };
}
