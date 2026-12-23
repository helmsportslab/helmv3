import { describe, expect, it } from 'vitest';
import type { TimelineItem } from '../../../types/foundations';
import { buildHistory, monthsOf, pickHistory, whatItLedTo } from '../build-history';
import { coachInsights } from '../coach-insights';

const NOW = Date.parse('2026-12-22T17:00:00Z');
const at = (daysAgo: number) => new Date(NOW - daysAgo * 86_400_000).toISOString();
let n = 0;
const item = (source: TimelineItem['source'], daysAgo: number, over: Partial<TimelineItem> = {}): TimelineItem =>
  ({ id: `${source}-${++n}`, source, type: '', occurred_at: at(daysAgo), title: '', body: null, actor_id: null, coach_id: 'a', metadata: {}, ...over });
const email = (daysAgo: number, subject = 'Golf stats', coachId = 'a') => item('contact_log', daysAgo, { type: 'email', coach_id: coachId, metadata: { subject } });
const coach = { id: 'a', phone: null, status: 'contacted' as const };
const texts = (items: TimelineItem[], over: Partial<Parameters<typeof coachInsights>[0]> = {}) => coachInsights({ items, coach, now: NOW, ...over }).map((i) => i.text);

describe('what an email led to', () => {
  it('is the first thing they did after it, within three weeks', () => {
    const [first, second, late] = [email(60), email(20), email(100)];
    const led = whatItLedTo([first!, second!, late!, item('demo_session', 18), item('reply', 17), item('reply', 70)]);
    expect(led.get(second!.id)?.words).toBe('Toured the demo 2 days later');
    expect(led.has(first!.id)).toBe(false);
    expect(led.has(late!.id)).toBe(false);
  });

  it('is opening the demo link only until they go in', () => {
    const mine = email(10);
    const looks = [item('demo_open', 9), item('demo_open', 8)];
    expect(whatItLedTo([mine, ...looks]).get(mine.id)?.words).toBe('Opened the demo link the next day');
    expect(whatItLedTo([mine, ...looks, item('demo_session', 7), item('reply', 6)]).get(mine.id)?.words).toBe('Toured the demo 3 days later');
  });

  it('is never another coach’s answer, or an automatic one', () => {
    const mine = email(10);
    expect(whatItLedTo([mine, item('reply', 9, { coach_id: 'b' }), item('reply', 9, { metadata: { subject: 'Automatic reply: Golf stats' } })]).size).toBe(0);
  });
});

describe('coachInsights', () => {
  it('says when they wrote and nobody answered', () => {
    expect(texts([email(9), item('reply', 5)])[0]).toBe('They wrote 5 days ago, and nothing was sent since.');
  });

  it('suggests something else after three emails without a sign, and says nothing after two', () => {
    expect(texts([email(30), email(20)])).toEqual([]);
    expect(texts([email(30), email(20), email(10)])).toEqual(['3 emails and no answer. Someone else at the school may work better.']);
    expect(texts([email(30), email(20), email(10)], { coach: { ...coach, phone: '555' } })[0]).toContain('A call may work better.');
    // A call was tried already.
    expect(texts([email(30), email(20), email(10), item('contact_log', 5, { type: 'call' })])).toEqual([]);
    expect(texts([email(30), email(20), email(10)], { coach: { ...coach, status: 'won' } })).toEqual([]);
  });

  it('says what worked, and who else at the school heard from you', () => {
    const colleagues = [{ id: 'b', name: 'Sam Lee', last_contacted_at: at(3) }, { id: 'a', name: 'Me', last_contacted_at: at(1) }];
    expect(texts([email(20, 'Try the demo'), item('demo_session', 20), email(2)], { colleagues })).toEqual([
      'Toured the demo the same day as “Try the demo”.',
      'Sam Lee, at the same school, was contacted 3 days ago.',
    ]);
  });
});

it('keeps the app’s own mail out of the history until it is asked for, and names each month once', () => {
  const entries = buildHistory([item('app_mail', 1), email(2), email(40), email(41)]);
  expect(pickHistory(entries, 'all')).toHaveLength(3);
  expect(pickHistory(entries, 'contact')).toHaveLength(3);
  expect(pickHistory(entries, 'app')).toHaveLength(1);
  expect(monthsOf(pickHistory(entries, 'all'), (d) => d.toISOString().slice(0, 7))).toEqual(['2026-12', '2026-11', null]);
});
