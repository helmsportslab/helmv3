import { describe, expect, it } from 'vitest';
import type { ChHubAnnouncement, ChHubLedgerRow, ChHubRsvp, ChHubTask, ChRsvp } from '../../../data/hub';
import { ledgerSorted, owedBy, queueOf, taskFigures, tripStay, untouchedLine } from '../hub-summary';

const rsvp = (over: Partial<ChHubRsvp> = {}): ChHubRsvp => ({
  eventId: 'e1',
  title: 'Team dinner',
  date: '2026-10-16',
  weekday: 'Thu',
  day: 16,
  meta: '7:30 PM · Carolina Inn',
  mandatory: false,
  mine: 'pending',
  counts: null,
  ...over,
});
const task = (over: Partial<ChHubTask> = {}): ChHubTask => ({ id: 't1', title: 'Waiver', category: null, description: null, dueDate: '2026-10-17', due: 'Fri, Oct 17', status: 'pending', done: null, ...over });
const ann = (over: Partial<ChHubAnnouncement> = {}): ChHubAnnouncement =>
  ({ id: 'a1', title: 'Pairings', needAck: true, acked: false, ackCount: 5, recipients: 6, ...over }) as ChHubAnnouncement;
const row = (over: Partial<ChHubLedgerRow> = {}): ChHubLedgerRow => ({ id: 'p', name: 'Pat', replies: [], posts: [], tasks: [], rounds: { n: 5, recent: true }, ...over });

describe('queueOf', () => {
  const base = { rsvps: [], replies: new Map<string, ChRsvp>(), announcements: [], isAcked: (a: ChHubAnnouncement) => a.acked, loadedAcked: (a: ChHubAnnouncement) => a.acked, tasks: [], isDone: (t: ChHubTask) => t.status === 'completed' };
  it('lists the replies owed, the posts to acknowledge and the open tasks, late tasks first then the soonest due', () => {
    const q = queueOf({
      ...base,
      rsvps: [rsvp(), rsvp({ eventId: 'e2', mine: 'accepted' })],
      announcements: [ann(), ann({ id: 'a2', needAck: false }), ann({ id: 'a3', acked: true })],
      tasks: [task({ id: 'soon', dueDate: '2026-10-15' }), task({ id: 'late', status: 'overdue', dueDate: '2026-10-20' }), task({ id: 'done', status: 'completed' }), task({ id: 'none', dueDate: null })],
    });
    expect(q.items.map((x) => x.key)).toEqual(['r:e1', 'a:a1', 't:late', 't:soon', 't:none']);
    expect(q.left).toBe(5);
  });

  it('an answer given this visit keeps its row and leaves the count', () => {
    const q = queueOf({ ...base, rsvps: [rsvp()], replies: new Map<string, ChRsvp>([['e1', 'accepted']]), announcements: [ann()], isAcked: () => true, tasks: [task()], isDone: () => true });
    expect(q.items).toHaveLength(3);
    expect(q.left).toBe(0);
  });

  it('the post its own card asks about has no row, and still counts until it is acknowledged', () => {
    const waiting = queueOf({ ...base, announcements: [ann()], shownPost: 'a1' });
    expect(waiting).toEqual({ items: [], left: 1, postAbove: true });
    const done = queueOf({ ...base, announcements: [ann()], shownPost: 'a1', isAcked: () => true });
    expect(done).toEqual({ items: [], left: 0, postAbove: false });
    expect(queueOf({ ...base, announcements: [ann({ needAck: false })], shownPost: 'a1' }).left).toBe(0);
  });
});

describe('ledgerSorted', () => {
  const rows = [
    row({ id: 'a', name: 'Ava', tasks: [{ id: 't', title: 'Form', late: true }] }),
    row({ id: 'j', name: 'Jonah', replies: [{ id: 'r', title: 'Dinner' }], posts: [{ id: 'p', title: 'Pairings' }], rounds: { n: 0, recent: false } }),
    row({ id: 'e', name: 'Eli', tasks: [{ id: 't', title: 'Form', late: false }] }),
    row({ id: 'x', name: 'Xan', replies: null, posts: null, tasks: null, rounds: null }),
  ];
  const ids = (r: ChHubLedgerRow[]) => r.map((x) => x.id).join('');
  it('opens on whoever owes the most, a late task breaking a tie', () => {
    expect(ids(ledgerSorted(rows, 'owed'))).toBe('jaex');
    expect(owedBy(rows[1]!)).toBe(2);
  });
  it('a column sorts most first and turns round on a second press; one that did not load sorts last both ways', () => {
    expect(ids(ledgerSorted(rows, 'replies'))).toBe('jaex');
    expect(ids(ledgerSorted(rows, 'replies', true))).toBe('aejx');
    expect(ids(ledgerSorted(rows, 'name'))).toBe('aejx');
    expect(ids(ledgerSorted(rows, 'name', true))).toBe('xjea');
  });
  it('late sorts by late tasks, most first, and a list that did not load sorts last (W22)', () => {
    expect(ids(ledgerSorted(rows, 'late'))).toBe('aejx');
    expect(ids(ledgerSorted(rows, 'late', true))).toBe('ejax');
  });
  it('rounds sort fewest first, so the player who has not played leads', () => {
    expect(ids(ledgerSorted(rows, 'rounds'))[0]).toBe('j');
    expect(ids(ledgerSorted(rows, 'rounds')).at(-1)).toBe('x');
  });
});

describe('untouchedLine', () => {
  it('says it in tasks, one, all or some of them', () => {
    expect(untouchedLine({ overdue: 2, untouched: 0 })).toBeNull();
    expect(untouchedLine({ overdue: 1, untouched: 1 })).toBe('The overdue task hasn’t been done by anyone.');
    expect(untouchedLine({ overdue: 9, untouched: 9 })).toBe('None of the 9 overdue tasks have been done by anyone.');
    expect(untouchedLine({ overdue: 9, untouched: 4 })).toBe('4 of 9 overdue tasks haven’t been done by anyone.');
    expect(untouchedLine({ overdue: 9, untouched: 1 })).toBe('1 of 9 overdue tasks hasn’t been done by anyone.');
  });
});

describe('taskFigures', () => {
  const done = (t: ChHubTask) => t.status === 'completed';
  it('sums completions across every assignment and counts what is late and untouched', () => {
    const rows = [task({ done: [0, 6], status: 'overdue' }), task({ id: 't2', done: [4, 6] }), task({ id: 't3', done: [3, 5], status: 'overdue' }), task({ id: 't4', done: [6, 6], status: 'completed' })];
    expect(taskFigures(rows, done)).toEqual({ open: 3, overdue: 2, complete: 1, done: 13, left: 10, untouched: 1 });
  });

  it('leaves out a task nobody is left to do, and still totals the others', () => {
    const gone = task({ id: 't9', done: [0, 0] });
    expect(taskFigures([gone, task({ done: [1, 2], status: 'overdue' })], done)).toEqual({ open: 1, overdue: 1, complete: 0, done: 1, left: 1, untouched: 0 });
    expect(taskFigures([gone], done)).toBeNull();
  });

  it('is absent when any task’s completion did not load, or there are no tasks', () => {
    expect(taskFigures([task({ done: [1, 2] }), task({ id: 't2', done: null })], done)).toBeNull();
    expect(taskFigures([], done)).toBeNull();
  });
});

// Prod audit 2026-11-15, P1-21: a Friday to Sunday trip with no hotel said "Stay: Same day".
describe('a trip says where it stays', () => {
  it('the hotel when set; else the nights its dates hold; Same day only for a day trip', () => {
    expect(tripStay({ hotel: 'Carolina Inn', departDate: '2026-11-13', returnDate: '2026-11-15' })).toBe('Carolina Inn');
    expect(tripStay({ hotel: null, departDate: '2026-11-13', returnDate: '2026-11-15' })).toBe('2 nights, hotel not set');
    expect(tripStay({ hotel: null, departDate: '2026-11-13', returnDate: '2026-11-14' })).toBe('1 night, hotel not set');
    expect(tripStay({ hotel: null, departDate: '2026-10-31', returnDate: '2026-11-02' })).toBe('2 nights, hotel not set');
    expect(tripStay({ hotel: null, departDate: '2026-11-13', returnDate: '2026-11-13' })).toBe('Same day');
    expect(tripStay({ hotel: null, departDate: '2026-11-13', returnDate: null })).toBe('Same day');
    expect(tripStay({ hotel: null, departDate: null, returnDate: null })).toBe('Hotel not set');
  });

});
