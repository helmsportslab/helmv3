// What the emails did, by people. Scanners open and press everything seconds after delivery.
import { describe, expect, it } from 'vitest';
import { coachesWho, peopleOnly, pressedLinks, waitsToOpen, type OutreachEmail } from '../outreach-math';

const at = (minutes: number) => new Date(Date.UTC(2026, 5, 11, 10) + minutes * 60_000).toISOString();
const email = (id: string, events: Array<[string, number, string?]>): OutreachEmail => ({
  id, contact_date: at(0), subject: 'Intro', resend_message_id: id, crm_coaches: { id: `c-${id}`, name: id, school: 'Lakeside', email: `${id}@x.edu` },
  crm_email_events: events.map(([type, minutes, link]) => ({ event_type: `email.${type}`, occurred_at: at(minutes), link })),
});
const DEMO = 'https://x.test/golf/demo';
const { emails, scanned } = peopleOnly([
  email('scanned', [['delivered', 0], ['opened', 0.2], ['clicked', 0.3, `${DEMO}?ref=scanned`]]),
  email('read', [['delivered', 0], ['opened', 5]]),
  email('pressed', [['delivered', 0], ['clicked', 90, `${DEMO}?ref=pressed`], ['clicked', 95, `${DEMO}?ref=pressed`]]),
  email('bounced', [['bounced', 0]]),
]);

describe('what people did', () => {
  it('says how many emails had a scanner’s traces taken out', () => { expect(scanned).toBe(1); });
  it('counts each link once per coach, whatever is at its end', () => {
    expect(pressedLinks(emails)).toMatchObject([{ url: DEMO, clicks: 2, coaches: [{ id: 'c-pressed' }] }]);
  });
  it('counts a click as opened, since many mail apps report no open', () => {
    expect(waitsToOpen(emails).filter((w) => w.value > 0)).toEqual([{ label: 'Within 10 minutes', value: 1 }, { label: '1 to 4 hours', value: 1 }]);
    expect(coachesWho('opened', emails).map((c) => c.id)).toEqual(['c-read', 'c-pressed']);
    expect(coachesWho('bounced', emails).map((c) => c.id)).toEqual(['c-bounced']);
  });
});
