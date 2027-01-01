import { describe, expect, it } from 'vitest';
import type { NotificationDetail, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { headlineFor, previewFor, wordsFor } from '../bell-preview';
import { dayOfInstant, detailLine, dueWords, spanWords, timeWords, toParFigure, waitingWords } from '../bell-detail';

const EVENT: Extract<NotificationDetail, { t: 'event' }> = {
  t: 'event',
  title: 'Range work',
  startsAt: '2026-10-16T01:30:00Z',
  endsAt: '2026-10-16T03:00:00Z',
  allDay: false,
  zone: 'America/New_York',
  place: 'North range',
  cancelled: false,
  note: null,
  replies: null,
  own: null,
};

describe('a bell ticket’s words', () => {
  it('tells the day and the time in the team’s zone', () => {
    expect(dayOfInstant(EVENT.startsAt, EVENT.zone)).toEqual({ weekday: 'Thu', day: '15', month: 'Oct' });
    expect(timeWords(EVENT, '12').replace(/\s/g, ' ')).toBe('9:30 PM to 11:00 PM');
    expect(timeWords({ ...EVENT, endsAt: '2026-10-17T03:00:00Z' }, '12')).toMatch(/^From /);
    expect(timeWords({ ...EVENT, allDay: true }, '12')).toBe('All day');
  });

  it('a list row says what decides whether to open it', () => {
    const line = (d: NotificationDetail) => detailLine(d, '12')?.replace(/\s/g, ' ');
    expect(line(EVENT)).toBe('Thu, Oct 15, 9:30 PM · North range');
    expect(line({ ...EVENT, replies: { going: 3, waiting: 2, invited: 6, faces: [] } })).toMatch(/3 of 6 going$/);
    expect(line({ ...EVENT, cancelled: true, replies: { going: 3, waiting: 2, invited: 6, faces: [] } })).toMatch(/Cancelled$/);
    expect(line({ ...EVENT, own: 'pending' })).toMatch(/Needs your answer$/);
    expect(line({ t: 'task', title: 'Send your schedule', dueOn: '2026-10-12', inDays: -2, late: true, done: null, of: null, own: 'open' })).toBe('Due Mon, Oct 12 · Past due');
    expect(line({ t: 'post', acknowledged: 2, of: 5, own: null })).toBe('2 of 5 acknowledged');
    expect(line({ t: 'dates', what: 'tournament', firstDay: '2026-10-12', lastDay: '2026-10-14', place: 'Tar Heel', facts: [] })).toBe('Oct 12 to Oct 14 · Tar Heel');
    expect(line({ t: 'round', course: 'Pine', day: '2026-10-12', score: 72, toPar: 0, holes: 18, gained: [] })).toBe('72 (E) · Pine');
  });

  it('a due day is told from today', () => {
    const due = (inDays: number | null, late = false) => dueWords({ t: 'task', title: 'x', dueOn: null, inDays, late, done: null, of: null, own: null });
    expect([due(0), due(1), due(3), due(-1, true), due(-4, true), due(-4)]).toEqual(['Due today', 'Due tomorrow', 'Due in 3 days', '1 day past due', '4 days past due', 'Was due']);
  });

  it('a task’s reminder is headed by the task, and other notices keep their own title', () => {
    const detail = { t: 'task', title: 'Send your schedule', dueOn: '2026-10-12', inDays: 2, late: false, done: 1, of: 4, own: null } as const;
    const item = { category: 'tasks', title: 'Task Reminder', body: 'Reminder: "Send your schedule" is due', detail } as unknown as UnifiedNotificationItem;
    expect([headlineFor(item, previewFor(item)), wordsFor(item, previewFor(item))]).toEqual(['Send your schedule', 'Task reminder']);
    const other = { ...item, title: 'Task finished' };
    expect(headlineFor(other, previewFor(other))).toBe('Task finished');
  });

  it('one day has no span, and nobody left to answer is said', () => {
    expect(spanWords('2026-10-12', '2026-10-12')).toBeNull();
    expect(waitingWords(0)).toBe('Everyone has answered');
    expect(waitingWords(1)).toBe('1 hasn’t answered');
    expect(toParFigure(3)).toBe('+3');
  });
});
