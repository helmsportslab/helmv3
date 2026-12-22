import { describe, expect, it } from 'vitest';
import { byWeek } from '../DeliveryResults';
import { mailings, outreachTotals, stepOf, waitsToOpen, type OutreachEmail } from '../outreach-math';
import { count, share } from '../numbers';

const email = (id: string, events: string[], over: Partial<OutreachEmail> = {}): OutreachEmail => ({
  id, contact_date: '2026-12-20T15:00:00Z', subject: 'Intro', resend_message_id: id,
  crm_coaches: { id: `c-${id}`, name: id, school: 'S', email: null },
  crm_email_events: events.map((e) => ({ event_type: `email.${e}`, occurred_at: '2026-12-20T16:00:00Z' })), ...over,
});

describe('outreach numbers', () => {
  it('takes the furthest an email got, and lets a bounce outrank an open', () => {
    expect(stepOf(email('a', ['sent', 'delivered', 'opened']))).toBe('opened');
    expect(stepOf(email('a', ['delivered', 'opened', 'bounced']))).toBe('bounced');
    expect(stepOf(email('a', []))).toBe('sent');
  });
  it('counts a click as an open and a delivery', () => {
    expect(outreachTotals([email('a', ['clicked']), email('b', ['delivered']), email('g', [], { resend_message_id: null })])).toMatchObject({
      all: 3, gmail: 1, tracked: 2, delivered: 2, opened: 1, clicked: 1, bounced: 0, coaches: 3,
    });
  });
  it('counts a spam report as delivered, and never as a bounce', () => {
    const emails = [email('spam', ['delivered', 'opened', 'complained']), email('back', ['delivered', 'opened', 'bounced'])];
    expect(emails.map(stepOf)).toEqual(['spam', 'bounced']);
    const totals = outreachTotals(emails);
    expect(totals).toMatchObject({ delivered: 1, opened: 1, bounced: 1, spam: 1 });
    // The two cards side by side count the same opens.
    expect(waitsToOpen(emails).reduce((sum, w) => sum + w.value, 0)).toBe(totals.opened);
  });
  it('makes one mailing of the same subject within an hour', () => {
    const rows = mailings([
      email('3', [], { contact_date: '2026-12-20T18:00:00Z' }), email('2', [], { contact_date: '2026-12-20T15:40:00Z' }), email('1', []),
      email('other', [], { subject: null }),
    ]);
    expect(rows.map((m) => [m.subject, m.emails.length])).toEqual([['Intro', 1], ['Intro', 2], ['No subject', 1]]);
  });
  it('never rounds a few down to none, or nearly all up to all', () => {
    expect([share(1, 1000), share(999, 1000), share(0, 10), share(1, 0), share(9, 20)]).toEqual(['<1%', '99%', '0%', '–', '45%']);
    expect([count(1, 'coach', 'coaches'), count(1200, 'email')]).toEqual(['1 coach', '1,200 emails']);
  });
  it('adds days up by the Monday of their week, and keeps the quiet weeks', () => {
    const day = (d: string, sent: number) => ({ day: d, sent, delivered: sent, opened: 0, clicked: 0, bounced: 0 });
    expect(byWeek([day('2026-12-21', 1), day('2026-12-06', 2), day('2026-12-02', 3)]).map((w) => [w.day, w.sent])).toEqual([
      ['2026-11-30', 5], ['2026-12-07', 0], ['2026-12-14', 0], ['2026-12-21', 1],
    ]);
  });
});
