import { describe, expect, it } from 'vitest';
import type { NotificationDetail, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { headlineFor, previewFor, rowWords, senderFor, sourceWords, wordsFor } from '../bell-preview';
import { dueWords, lengthWords, rowFacts, rowSeat, spanWords, timeWords, toParFigure, waitingWords } from '../bell-detail';

const EVENT: Extract<NotificationDetail, { t: 'event' }> = {
  t: 'event',
  title: 'Range work',
  startsAt: '2026-10-16T01:30:00Z',
  endsAt: '2026-10-16T03:00:00Z',
  allDay: false,
  firstDay: '2026-10-15',
  lastDay: '2026-10-15',
  zone: 'America/New_York',
  place: 'North range',
  cancelled: false,
  note: null,
  replies: null,
  own: null,
};

describe('a bell ticket’s words', () => {
  it('tells the day and the time in the team’s zone', () => {
    expect(timeWords(EVENT, '12').replace(/\s/g, ' ')).toBe('9:30 PM to 11:00 PM');
    expect(timeWords({ ...EVENT, endsAt: '2026-10-17T03:00:00Z' }, '12')).toMatch(/^From /);
    expect(timeWords({ ...EVENT, allDay: true }, '12')).toBe('All day');
    expect(timeWords({ ...EVENT, allDay: true, lastDay: '2026-10-17' }, '12')).toBe('3 days, to Sat, Oct 17');
    expect(lengthWords('2026-10-15', null)).toBeNull();
  });

  it('a list row says what decides whether to open it', () => {
    const at = (d: NotificationDetail, seated = false) => {
      const f = rowFacts(d, '12', seated);
      return f && { ...f, when: f.when?.replace(/\s/g, ' ') ?? null };
    };
    const TASK = { t: 'task', title: 'Send your schedule', dueOn: '2026-10-12', inDays: -2, late: true, done: null, of: null, own: 'open' } as const;
    const replies = { going: 3, waiting: 2, invited: 6, faces: [] };
    expect(at(EVENT)).toMatchObject({ said: null, when: 'Thu, Oct 15, 9:30 PM to 11:00 PM', place: 'North range', share: null, chip: null });
    expect(at({ ...EVENT, allDay: true, endsAt: null })?.when).toBe('Thu, Oct 15, all day');
    expect(at({ ...EVENT, allDay: true, lastDay: '2026-10-17' }, true)?.when).toBe('Thu to Sat, Oct 17');
    expect(at({ ...EVENT, endsAt: '2026-10-17T20:00:00Z', lastDay: '2026-10-17' }, true)?.when).toBe('Thu, 9:30 PM to Sat, Oct 17');
    expect(at({ t: 'round', course: 'Pine', day: '2026-10-12', score: 38, toPar: 2, holes: 9, gained: [] }, true)?.when).toBe('Mon, Oct 12, 9 holes');
    expect(at({ ...EVENT, replies })).toMatchObject({ share: { n: 3, of: 6, did: 'going' }, chip: null });
    expect(at({ ...EVENT, cancelled: true, replies })).toMatchObject({ share: null, chip: { text: 'Cancelled' } });
    expect(at({ ...EVENT, own: 'pending' })?.chip).toEqual({ text: 'Needs your answer', ask: true });
    expect(at(TASK)).toMatchObject({ when: '2 days past due (Mon, Oct 12)', late: true, chip: { text: 'Still to do', ask: true } });
    expect(at({ ...TASK, dueOn: null, own: null })).toBeNull();
    expect(at({ t: 'post', acknowledged: 2, of: 5, own: null })?.share).toEqual({ n: 2, of: 5, did: 'acknowledged' });
    expect(at({ t: 'joiner', gradYear: 2028, handicap: 2.1, from: 'Cary, NC' })).toMatchObject({ pairs: [['Class of', '2028'], ['Handicap', '2.1']], place: 'Cary, NC' });
    expect(at({ t: 'joiner', gradYear: null, handicap: null, from: null })).toBeNull();
    expect(at({ t: 'dates', what: 'tournament', firstDay: '2026-10-12', lastDay: '2026-10-14', place: 'Tar Heel', facts: [] })).toMatchObject({ when: 'Oct 12 to Oct 14', place: 'Tar Heel' });
    const gained: Array<[string, number]> = [['Off the tee', 0.6], ['Approach', -0.8], ['Around the green', 0.2], ['Putting', 0.4]];
    expect(at({ t: 'round', course: 'Pine', day: '2026-10-12', score: 72, toPar: 0, holes: 18, gained })).toMatchObject({ pairs: [['Score', '72 (E)']], when: 'Mon, Oct 12', place: 'Pine', gained: [['Off the tee', 0.6], ['Approach', -0.8]] });
  });

  it('what a row’s seat shows is not drawn again beside it, and is still said aloud', () => {
    const round: NotificationDetail = { t: 'round', course: 'Pine', day: '2026-10-12', score: 72, toPar: 3, holes: 18, gained: [] };
    expect(rowSeat(EVENT)).toEqual({ figure: '15', word: 'Oct', wordFirst: true, off: false });
    expect(rowSeat({ ...EVENT, cancelled: true })?.off).toBe(true);
    expect(rowSeat(round)).toMatchObject({ figure: '72', word: '+3' });
    expect(rowSeat({ t: 'post', acknowledged: 2, of: 5, own: null })).toBeNull();
    expect(rowFacts(EVENT, '12', true)).toMatchObject({ said: 'Oct 15' });
    expect(rowFacts(EVENT, '12', true)?.when).toMatch(/^Thu, 9:30/);
    expect(rowFacts(round, '12', true)).toMatchObject({ said: '72 (+3)', pairs: [] });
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

  it('a row under a person’s name says what they did, as the reply’s writer puts it', () => {
    const item = {
      category: 'events',
      title: 'Range work: 4 going, 1 not going',
      body: 'Pat Sample changed to going. Not going: Ada Quill. 3 have not answered.',
      person: { id: 'p', name: 'Pat Sample' },
      detail: { ...EVENT, note: 'Pat Sample changed to going. Not going: Ada Quill.' },
    } as unknown as UnifiedNotificationItem;
    expect(rowWords(item, senderFor(item, 'Events'), '12')).toMatchObject({ lead: 'Pat Sample', news: 'Changed to going · Range work: 4 going, 1 not going', more: 'Not going: Ada Quill.' });
    const join = { category: 'pipeline', title: 'New Player Joined', body: 'Ada Quill has joined Duke. Class of 2027.', person: { id: 'a', name: 'Ada Quill' }, detail: { t: 'joiner', gradYear: 2027, handicap: null, from: null } } as unknown as UnifiedNotificationItem;
    expect(rowWords(join, senderFor(join, 'Team updates'), '12')).toEqual({ lead: 'Ada Quill', news: 'New Player Joined', more: null });
  });

  it('a kind’s row leads with the news, and a poll still says it is one, in its chat', () => {
    const task = { category: 'tasks', title: 'Task finished', body: 'All done', detail: undefined } as unknown as UnifiedNotificationItem;
    expect(rowWords(task, senderFor(task, 'Tasks'), '12')).toEqual({ lead: 'Task finished', news: null, more: 'All done' });
    const poll = { category: 'messages', title: 'Poll from Coach Reed', body: 'Which van?', chat: 'Team chat', person: { id: 'c', name: 'Coach Reed' } } as unknown as UnifiedNotificationItem;
    expect(rowWords(poll, senderFor(poll, 'Messages'), '12').news).toBe('Poll: Which van?');
    expect([sourceWords(poll, 'Messages'), sourceWords({ ...poll, title: 'Message from Coach Reed' }, 'Messages'), sourceWords(task, 'Tasks')]).toEqual(['Poll in Team chat', 'Team chat', 'Tasks']);
  });

  it('a round’s card says the course and score once', () => {
    const r = { category: 'rounds', title: 'Ada Quill posted a round', body: 'Pine, 72', detail: { t: 'round', course: 'Pine', day: '2026-10-12', score: 72, toPar: 0, holes: 18, gained: [] } } as unknown as UnifiedNotificationItem;
    expect(wordsFor(r, previewFor(r))).toBeNull();
    expect(wordsFor({ ...r, body: 'Pine, 72. Best round of the season.' }, previewFor(r))).toBe('Pine, 72. Best round of the season.');
  });
});
