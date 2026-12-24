import type { ChHubAnnouncement, ChHubLedgerRow, ChHubRsvp, ChHubTask, ChHubTrip, ChRsvp, ChTeamHub } from '../../data/hub';
import { plural } from '../../lib/plural';

/**
 * The rules behind Team Hub's Home cards and Tasks board (the player's queue, Waiting on's order, the task figures, where a
 * trip stays).
 * Pure: everything is read from what the page already loaded, so the server render and the client agree, and a unit test
 * can pin the rules. Figures that are zero drop out; a figure whose read failed is left out, never shown as zero.
 */

export interface StripInput {
  role: ChTeamHub['role'];
  rsvps: ChHubRsvp[];
  /** The player's replies this visit, over what loaded. */
  replies: ReadonlyMap<string, ChRsvp>;
  announcements: ChHubAnnouncement[];
  isAcked: (a: ChHubAnnouncement) => boolean;
  tasks: ChHubTask[];
  isDone: (t: ChHubTask) => boolean;
}

// ── Home's cards ────────────────────────────────────────────────────────────

/** What a player owes, as one list: the replies, posts and tasks the page loaded as open, soonest and latest first. */
export type QueueItem = { kind: 'reply'; key: string; r: ChHubRsvp } | { kind: 'post'; key: string; a: ChHubAnnouncement } | { kind: 'task'; key: string; t: ChHubTask };

/**
 * The player's queue is decided from what loaded, not from this visit's answers, so a row stays where it is once it is
 * answered (it shows the answer) instead of jumping out from under the pointer; `left` counts what is still open now.
 * Late tasks lead the tasks, then the soonest due.
 */
export function queueOf(
  i: Pick<StripInput, 'rsvps' | 'replies' | 'announcements' | 'isAcked' | 'tasks' | 'isDone'> & {
    loadedAcked: (a: ChHubAnnouncement) => boolean;
    /** The post Home's post card already shows with its Got it: counted here, never drawn as a second row. */
    shownPost?: string | null;
  },
): { items: QueueItem[]; left: number; postAbove: boolean } {
  const replies: QueueItem[] = i.rsvps.filter((r) => (r.mine ?? 'pending') === 'pending').map((r) => ({ kind: 'reply', key: `r:${r.eventId}`, r }));
  const posts: QueueItem[] = i.announcements.filter((a) => a.needAck && !i.loadedAcked(a) && a.id !== i.shownPost).map((a) => ({ kind: 'post', key: `a:${a.id}`, a }));
  const rank = (t: ChHubTask) => (t.status === 'overdue' ? 0 : 1);
  const tasks: QueueItem[] = i.tasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
    .map((t) => ({ kind: 'task', key: `t:${t.id}`, t }));
  const items = [...replies, ...posts, ...tasks];
  const open = (q: QueueItem) =>
    q.kind === 'reply' ? (i.replies.get(q.r.eventId) ?? q.r.mine ?? 'pending') === 'pending' : q.kind === 'post' ? !i.isAcked(q.a) : !i.isDone(q.t);
  // Still waiting on its card: it is one of the things left to do, so the queue never says nothing is asked over it.
  const shown = i.shownPost ? i.announcements.find((a) => a.id === i.shownPost) : undefined;
  const postAbove = !!shown && shown.needAck && !i.isAcked(shown);
  return { items, left: items.filter(open).length + (postAbove ? 1 : 0), postAbove };
}

export type LedgerKey = 'owed' | 'name' | 'replies' | 'posts' | 'tasks' | 'late' | 'rounds';

/** Everything a player owes; a list that didn't load counts nothing (its cell says so). */
export const owedBy = (r: ChHubLedgerRow) => (r.replies?.length ?? 0) + (r.posts?.length ?? 0) + (r.tasks?.length ?? 0);
export const lateBy = (r: ChHubLedgerRow) => r.tasks?.filter((t) => t.late).length ?? 0;

/**
 * Waiting on's order. The default puts whoever owes the most first (late tasks break a tie); a column sorts by its own
 * figure, most first, and a second press turns it round. A column that didn't load sorts last either way. Rounds sort
 * fewest first by default: the player who hasn't played is the one to ask about.
 */
export function ledgerSorted(rows: ChHubLedgerRow[], key: LedgerKey, flipped = false): ChHubLedgerRow[] {
  const byName = (a: ChHubLedgerRow, b: ChHubLedgerRow) => a.name.localeCompare(b.name);
  if (key === 'name') return [...rows].sort((a, b) => (flipped ? -1 : 1) * byName(a, b));
  const value = (r: ChHubLedgerRow): number | null =>
    key === 'owed' ? owedBy(r) : key === 'rounds' ? (r.rounds ? r.rounds.n : null) : key === 'late' ? (r.tasks ? lateBy(r) : null) : (r[key]?.length ?? null);
  // Most first, except rounds (fewest first); flipped turns either round.
  const sign = (key === 'rounds' ? 1 : -1) * (flipped ? -1 : 1);
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va == null || vb == null) return va == null && vb == null ? byName(a, b) : va == null ? 1 : -1;
    return sign * (va - vb) || lateBy(b) - lateBy(a) || byName(a, b);
  });
}

/**
 * The Tasks board's figures, from the per-task completion the coach's read already carries. Two units, never mixed in one
 * line: tasks (open, overdue, complete: what the strip and the tab's badge count) and assignments, one task for one player
 * (done and left: how far the team has got through them).
 */
export interface TaskFigures {
  /** Tasks not yet done by everyone they were set for. */
  open: number;
  /** Open tasks past their due day. */
  overdue: number;
  /** Tasks every assignee has done. */
  complete: number;
  /** Assignments done. */
  done: number;
  /** Assignments still to do. */
  left: number;
  /** Overdue tasks no player has finished. */
  untouched: number;
}

/** The board's line about late work, in tasks; null when nothing overdue is untouched. */
export function untouchedLine(f: Pick<TaskFigures, 'overdue' | 'untouched'>): string | null {
  if (f.untouched === 0) return null;
  if (f.overdue === 1) return 'The overdue task hasn’t been done by anyone.';
  if (f.untouched === f.overdue) return `None of the ${f.overdue} overdue tasks have been done by anyone.`;
  return `${f.untouched} of ${f.overdue} overdue tasks ${f.untouched === 1 ? 'hasn’t' : 'haven’t'} been done by anyone.`;
}

/** Everyone the task was given to has left the team. */
export function noOneLeft(t: Pick<ChHubTask, 'done'>): boolean {
  return t.done != null && t.done[1] === 0;
}

export function taskFigures(rows: ChHubTask[], isDone: (t: ChHubTask) => boolean): TaskFigures | null {
  if (rows.some((t) => t.done == null)) return null;
  // A task nobody is left to do can't be done or late: it is in no total, and it no longer hides the others'.
  const known = rows.filter((t) => !noOneLeft(t));
  if (!known.length) return null;
  const done = known.reduce((n, t) => n + t.done![0], 0);
  const total = known.reduce((n, t) => n + t.done![1], 0);
  const open = known.filter((t) => !isDone(t));
  const late = open.filter((t) => t.status === 'overdue');
  return { open: open.length, overdue: late.length, complete: known.length - open.length, done, left: Math.max(0, total - done), untouched: late.filter((t) => t.done![0] === 0).length };
}

/**
 * Where a trip stays (prod audit 2026-11-15, N13P-40): the hotel when one is set, else what its dates say. A Friday to Sunday trip
 * with no hotel read "Stay: Same day"; it is "2 nights, hotel not set". "Same day" only for a trip back the day it leaves (or with no
 * return day saved, which the calendar and Home read as the same day).
 */
export function tripStay(t: Pick<ChHubTrip, 'hotel' | 'departDate' | 'returnDate'>): string {
  if (t.hotel) return t.hotel;
  if (!t.departDate) return 'Hotel not set';
  const nights = t.returnDate && t.returnDate > t.departDate ? Math.round((Date.parse(`${t.returnDate}T12:00:00Z`) - Date.parse(`${t.departDate}T12:00:00Z`)) / 86_400_000) : 0;
  return nights > 0 ? `${plural(nights, 'night')}, hotel not set` : 'Same day';
}
