import { describe, expect, it } from 'vitest';
import { notificationPreviewData, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { headlineFor, hueFor, initialsOf, metaLine, previewFor, senderFor, sparkPath } from '../bell-preview';

const item = (category: UnifiedNotificationItem['category'], preview?: UnifiedNotificationItem['preview']): Pick<UnifiedNotificationItem, 'category' | 'preview' | 'title' | 'body'> => ({ category, preview, title: 'T', body: 'B' });

describe('the data contract read (DATA-CONTRACT.md)', () => {
  it('keeps only the contract keys of a row’s data', () => {
    expect(notificationPreviewData({ coachhelm_category: 'x', player_id: 'p', insight_id: 'i', excerpt: 'Hi', sender_name: 'Ava', grad_year: 2028 })).toEqual({ excerpt: 'Hi', sender_name: 'Ava', grad_year: 2028 });
    expect(notificationPreviewData({ coachhelm_category: 'x' })).toBeUndefined();
    expect(notificationPreviewData(null)).toBeUndefined();
    expect(notificationPreviewData([1, 2])).toBeUndefined();
    expect(notificationPreviewData({ preview: 'not an object', excerpt: 3 })).toEqual({ excerpt: 3 });
  });
});

describe('previewFor', () => {
  it('falls back to plain whenever a key is missing', () => {
    expect(previewFor(item('messages', { excerpt: 'Hi' }))).toEqual({ t: 'plain' });
    expect(previewFor(item('events', { event_title: 'Qualifier', location: 'Pinehurst' }))).toEqual({ t: 'plain' });
    expect(previewFor(item('events', { starts_at: 'not a date', event_title: 'Q', location: 'P' }))).toEqual({ t: 'plain' });
    expect(previewFor(item('coachhelm', { preview: { t: 'stat', label: 'x' } }))).toEqual({ t: 'plain' });
    expect(previewFor(item('tasks'))).toEqual({ t: 'plain' });
  });
  it('builds each kind’s module from its keys', () => {
    expect(previewFor(item('messages', { excerpt: 'Hi', thread_name: 'Varsity' }))).toEqual({ t: 'message', quote: 'Hi', context: 'Varsity' });
    const ev = previewFor(item('events', { starts_at: '2026-12-16T20:30:00Z', event_title: 'Course prep', location: 'Lonnie Poole', previous_time_label: 'Thu 2:00 PM', time_label: 'Fri 1:00 PM' }));
    expect(ev).toMatchObject({ t: 'event', title: 'Course prep', change: { from: 'Thu 2:00 PM', to: 'Fri 1:00 PM' } });
    expect(previewFor(item('pipeline', { grad_year: 2028, handicap: 0, scoring_avg: 74.1, school: 'Green Hope' }))).toEqual({ t: 'join', gradYear: 2028, handicap: 0, scoringAvg: 74.1, school: 'Green Hope' });
    expect(previewFor(item('tasks', { due_label: 'Thu', status_label: 'Not started', overdue_risk: true }))).toEqual({ t: 'form', due: 'Thu', status: 'Not started', warn: true });
    expect(previewFor(item('announcements', { acknowledged: 9, recipients: 6 }))).toEqual({ t: 'ack', acknowledged: 6, of: 6 });
    expect(previewFor(item('profile_views', { viewed_what: 'Recruiting profile', count_label: '2 views' }))).toEqual({ t: 'view', what: 'Recruiting profile', count: '2 views' });
    const stat = previewFor(item('coachhelm', { preview: { t: 'stat', label: 'Proximity', from: '18 ft', to: '24 ft', delta: '+6 ft', worse: true, series: [1, 'x', 3], span: 'Last 7' } }));
    expect(stat).toEqual({ t: 'stat', label: 'Proximity', from: '18 ft', to: '24 ft', delta: '+6 ft', worse: true, series: [1, 3], span: 'Last 7' });
  });
  it('gives one meta line per kind, and none for plain', () => {
    expect(metaLine({ t: 'join', gradYear: 2028, handicap: 4.2, scoringAvg: 74.1, school: 'x' })).toBe('Class of 2028 · 4.2 handicap · 74.1 avg');
    expect(metaLine({ t: 'form', due: 'Thu', status: 's', warn: false })).toBe('Due Thu');
    expect(metaLine({ t: 'plain' })).toBeNull();
  });
});

describe('sender and avatar', () => {
  it('is a person with initials and a stable hue, or the kind as a system sender', () => {
    const s = senderFor(item('messages', { sender_id: 'u-1', sender_name: 'Ava Lindqvist' }), 'Messages');
    expect(s).toEqual({ kind: 'person', name: 'Ava Lindqvist', initials: 'AL', hue: hueFor('u-1') });
    expect(senderFor(item('coachhelm'), 'CoachHelm AI')).toEqual({ kind: 'system', name: 'CoachHelm AI' });
    expect(senderFor(item('tasks', { source_label: 'Travel forms' }), 'Tasks')).toEqual({ kind: 'system', name: 'Travel forms' });
    expect(initialsOf('  coach  bennett smith')).toBe('CB');
    expect(hueFor('u-1')).toBe(hueFor('u-1'));
  });
  it('leads a message card with its excerpt', () => {
    expect(headlineFor({ title: 'Ava in Varsity', body: null }, { t: 'message', quote: 'Hi', context: 'V' })).toBe('Hi');
    expect(headlineFor({ title: 'Qualifier', body: null }, { t: 'plain' })).toBe('Qualifier');
  });
  it('draws a sparkline only for two or more points', () => {
    expect(sparkPath([1])).toBe('');
    expect(sparkPath([1, 2]).startsWith('M0.0 ')).toBe(true);
  });
});
