import { describe, expect, it } from 'vitest';
import { isInterested, signOrder, signsOf, type CoachSigns } from '../coach-signs';
import { peopleEvents } from '../people-events';

const event = (event_type: string, minute: number, second = 0) => ({ event_type, occurred_at: new Date(Date.UTC(2026, 5, 11, 10, minute, second)).toISOString() });
const kinds = (events: ReturnType<typeof event>[]) => peopleEvents(events).map((e) => e.event_type);

describe('what people did with an email', () => {
  it('drops an open and a click that came within two minutes of delivery', () => {
    expect(kinds([event('email.delivered', 0), event('email.opened', 0, 30), event('email.clicked', 1, 59)])).toEqual(['email.delivered']);
    expect(kinds([event('email.delivered', 0), event('email.opened', 2), event('email.clicked', 40)])).toEqual(['email.delivered', 'email.opened', 'email.clicked']);
  });
  it('drops one it cannot time, and keeps every bounce', () => {
    expect(kinds([event('email.clicked', 40), event('email.bounced', 0)])).toEqual(['email.bounced']);
  });
});

describe('signs of interest', () => {
  const none: CoachSigns = { asked_at: null, replied_at: null, toured_at: null, opened_at: null };
  const opened = { ...none, opened_at: '2026-12-20T00:00:00Z' };
  const toured = { ...opened, toured_at: '2026-06-11T00:00:00Z' };
  it('does not take an opened email for interest', () => {
    expect([undefined, none, opened, toured].map(isInterested)).toEqual([false, false, false, true]);
  });
  it('takes a booking, or a look at your times, for interest', () => {
    const booked = { ...opened, times_at: '2026-06-01T00:00:00Z', booked_at: '2026-06-02T00:00:00Z' };
    expect(signsOf(booked).map((s) => s.label)).toEqual(['Booked a meeting', 'Looked at your times', 'Opened an email']);
    expect(isInterested({ ...none, times_at: '2026-06-01T00:00:00Z' })).toBe(true);
  });
  it('puts an old tour before a new open', () => {
    expect(signsOf(toured).map((s) => s.label)).toEqual(['Toured the demo', 'Opened an email']);
    expect(signOrder(toured)!).toBeGreaterThan(signOrder(opened)!);
    expect(signOrder(none)).toBeNull();
  });
});
