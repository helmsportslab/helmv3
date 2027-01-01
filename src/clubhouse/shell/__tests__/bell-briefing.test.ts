import { describe, expect, it } from 'vitest';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import {
  KIND_WORDS,
  agoLong,
  briefingKicker,
  buildFocusQueue,
  buttonWordFor,
  cardSwipeCommit,
  focusCounter,
  focusReducer,
  focusSegments,
  focusSummary,
  keepUntilTomorrow,
  liveKept,
  moreAfter,
  parseKept,
  pruneKept,
  kindCounts,
} from '../bell-briefing';

const NOW = Date.parse('2026-12-12T15:00:00.000Z');
const at = (mins: number) => new Date(NOW - mins * 60000).toISOString();
const item = (id: string, category: UnifiedNotificationItem['category'], mins: number, read = false, url: string | null = '/golf/dashboard'): UnifiedNotificationItem => ({
  id,
  source: 'notifications',
  category,
  title: id,
  body: null,
  action_url: url,
  created_at: at(mins),
  read_at: read ? at(mins - 1) : null,
});

describe('words per kind (SPEC 4)', () => {
  it('takes the Settings names, Team updates included', () => {
    expect(KIND_WORDS.pipeline.label).toBe('Team updates');
    expect(KIND_WORDS.events.label).toBe('Events & reminders');
    expect(KIND_WORDS.coachhelm.label).toBe('CoachHelm AI');
  });
  it('gives the button word only when the item opens somewhere', () => {
    expect(buttonWordFor(item('a', 'messages', 1, false, '/golf/dashboard/messages?conversation=c1'))).toBe('Reply');
    expect(buttonWordFor(item('a', 'pipeline', 1, false, '/golf/dashboard/roster?tab=requests'))).toBe('Review');
    expect(buttonWordFor(item('a', 'messages', 1, false, null))).toBeNull();
  });
  it.each([
    ['events', '/golf/dashboard/calendar?event=e1', 'Open event'],
    ['events', '/golf/dashboard/calendar', 'Open calendar'],
    ['events', '/golf/dashboard/team-hub?tab=travel&trip=t1', 'Open trip'],
    ['events', '/golf/dashboard/team-hub?tab=travel', 'Open travel'],
    ['events', '/golf/dashboard/tournaments/t1', 'See lineup'],
    ['events', '/golf/dashboard/qualifiers/q1', 'Open qualifier'],
    ['events', '/golf/dashboard/practice/plan/p1', 'Open plan'],
    ['pipeline', '/golf/dashboard/settings#set-staff', 'Open settings'],
    ['pipeline', '/golf/dashboard/settings', 'Open settings'],
    ['pipeline', '/golf/dashboard/roster?newPlayer=p1', 'Review'],
    ['pipeline', '/golf/dashboard/roster', 'Open roster'],
    ['pipeline', '/golf/dashboard/messages', 'Open messages'],
    ['pipeline', '/golf/dashboard', 'Go to Home'],
    ['messages', '/golf/dashboard/messages?conversation=c1', 'Reply'],
    ['announcements', '/golf/dashboard/team-hub?tab=ann&post=a1', 'Read it'],
    ['tasks', '/golf/dashboard/tasks?task=t1', 'Open task'],
    ['coachhelm', '/golf/dashboard/coachhelm?view=standing', 'Open'],
  ] as const)('a %s row to %s says %s', (kind, url, word) => {
    expect(buttonWordFor(item('a', kind, 1, false, url))).toBe(word);
  });
});

describe('briefing', () => {
  it('counts kinds in the spec order, each in its own words', () => {
    const words = (l: Parameters<typeof kindCounts>[0]) => kindCounts(l).map((c) => c.words);
    const list = [item('a', 'pipeline', 1), item('b', 'messages', 2), item('c', 'coachhelm', 3), item('d', 'messages', 4), item('e', 'events', 5)];
    expect(words(list)).toEqual(['2 messages', '1 event update', '1 CoachHelm update', '1 team update']);
    expect(words([item('a', 'messages', 1), item('b', 'messages', 2), item('c', 'messages', 3)])).toEqual(['3 messages']);
    expect(words([])).toEqual([]);
  });
  it('says how long ago the newest arrived', () => {
    expect(briefingKicker([item('a', 'messages', 40), item('b', 'messages', 9)], NOW)).toBe('Newest 9 min ago');
    expect(agoLong(at(0), NOW)).toBe('just now');
    expect(agoLong(at(120), NOW)).toBe('2 hr ago');
    expect(agoLong(at(60 * 24), NOW)).toBe('1 day ago');
    expect(agoLong(at(60 * 72), NOW)).toBe('3 days ago');
  });
});

describe('card swipe (SPEC 3)', () => {
  it('commits past 110px, or past 40px thrown faster than 650 px/s', () => {
    expect(cardSwipeCommit(-120, 0)).toBe('read');
    expect(cardSwipeCommit(120, 0)).toBe('keep');
    expect(cardSwipeCommit(-60, -300)).toBeNull();
    expect(cardSwipeCommit(-45, -700)).toBe('read');
    expect(cardSwipeCommit(45, 700)).toBe('keep');
    expect(cardSwipeCommit(-30, -2000)).toBeNull();
    // A throw back toward the centre doesn't commit a short drag.
    expect(cardSwipeCommit(-60, 900)).toBeNull();
  });
});

describe('the focus run', () => {
  const list = [item('new', 'messages', 5), item('old', 'events', 50), item('mid', 'tasks', 20), item('done', 'messages', 2, true), item('kept', 'coachhelm', 30)];
  it('is the unread items not kept, oldest first', () => {
    const s = buildFocusQueue(list, new Set(['notifications:kept']));
    expect(s.queue).toEqual(['notifications:old', 'notifications:mid', 'notifications:new']);
    expect(focusCounter(s)).toBe('1 of 3');
    expect(moreAfter(s)).toBe('2 more after this');
  });
  it('moves on as cards are read or kept, and ends', () => {
    let s = buildFocusQueue(list, new Set(['notifications:kept']));
    s = focusReducer(s, { type: 'read', key: 'notifications:old' });
    expect(focusCounter(s)).toBe('2 of 3');
    s = focusReducer(s, { type: 'keep', key: 'notifications:mid' });
    expect(focusSegments(s)).toEqual(['read', 'kept', 'current']);
    expect(moreAfter(s)).toBe('Last one');
    s = focusReducer(s, { type: 'opened', key: 'notifications:new' });
    expect(focusCounter(s)).toBe('Done');
    expect(focusSummary(s)).toEqual({ title: 'Done for now', line: '2 marked read · 1 kept until tomorrow' });
  });
  it('puts a failed read back at the end', () => {
    let s = buildFocusQueue(list);
    s = focusReducer(s, { type: 'read', key: 'notifications:old' });
    s = focusReducer(s, { type: 'readFailed', key: 'notifications:old' });
    expect(s.queue[s.queue.length - 1]).toBe('notifications:old');
    expect(s.read).toEqual([]);
  });
  it('says All clear when nothing was kept', () => {
    let s = buildFocusQueue([item('a', 'messages', 1)]);
    s = focusReducer(s, { type: 'read', key: 'notifications:a' });
    expect(focusSummary(s)).toEqual({ title: 'All clear', line: '1 marked read' });
  });
});

describe('Keep until tomorrow', () => {
  it('keeps until 6:00 AM local tomorrow', () => {
    const t = new Date(keepUntilTomorrow(new Date(2026, 11, 12, 21, 30)));
    expect([t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes()]).toEqual([2026, 11, 13, 6, 0]);
  });
  it('drops a keep whose time has come, and one whose item is no longer unread', () => {
    const kept = { 'notifications:a': at(-60), 'notifications:b': at(5), 'notifications:c': at(-60) };
    expect([...liveKept(kept, NOW)]).toEqual(['notifications:a', 'notifications:c']);
    expect(pruneKept(kept, [item('a', 'messages', 1), item('c', 'messages', 1, true)], NOW)).toEqual({ 'notifications:a': at(-60) });
  });
  it('reads a malformed store as nothing kept', () => {
    expect(parseKept(null)).toEqual({});
    expect(parseKept('not json')).toEqual({});
    expect(parseKept('[1,2]')).toEqual({});
    expect(parseKept('{"a":"2026-12-13T11:00:00Z","b":4}')).toEqual({ a: '2026-12-13T11:00:00Z' });
  });
});
