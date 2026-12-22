import { describe, expect, it } from 'vitest';
import {
  buildActivity, findWaiting, isAutoReply, isMassEmail, isOwnContact, openFromSamePerson, subjectOf,
  type CoachRef, type LogRow, type ReplyRow, type RequestRow, type VisitRow,
} from '../activity-model';

const coach = (id: string, over: Partial<CoachRef> = {}): CoachRef => ({ id, name: `Coach ${id}`, email: `${id}@school.edu`, status: 'contacted', is_archived: false, closed_at: null, ...over });
const log = (coach_id: string, contact_date: string, over: Partial<LogRow> = {}): LogRow => ({
  id: `${coach_id}-${contact_date}`, coach_id, contact_type: 'email', contact_date, subject: 'Hello', notes: 'Synced from Gmail Sent', ...over,
});
const mass = { notes: 'Bulk email: "Launch"', subject: 'Launch' };
const request = (id: string, over: Partial<RequestRow> = {}): RequestRow => ({
  id: `req-${id}`, email: `${id}@school.edu`, name: null, organization: null, phone: null, message: null, status: 'pending', created_at: '2026-07-07T16:00:00Z', crm_coach_id: null, ...over,
});
const reply = (id: string, over: Partial<ReplyRow> = {}): ReplyRow => ({
  id: `rep-${id}`, coach_id: id, from_address: `${id}@school.edu`, subject: 'Re: Launch', body_text: 'How much is it?', received_at: '2026-07-07T16:00:00Z', message_id: 'm', handled_at: null, ...over,
});
const visit = (id: string, over: Partial<VisitRow> = {}): VisitRow => ({
  id: `vis-${id}`, email: `${id}@school.edu`, name: 'Pat', school: 'School', entered_at: '2026-07-07T16:00:00Z', crm_coach_id: null, handled_at: null, ...over,
});
const waiting = (over: Partial<Parameters<typeof findWaiting>[0]>) =>
  findWaiting({ requests: [], replies: [], visits: [], logs: [], coaches: [coach('a')], ...over });

describe('findWaiting', () => {
  it('lists a request with nothing sent since, whatever its status claims', () => {
    expect(waiting({ requests: [request('a', { status: 'completed' })] })).toMatchObject([{ kind: 'request', coachId: 'a', massEmailSince: null }]);
  });

  it('does not count a mass email as an answer, and says one went out', () => {
    const [item] = waiting({ replies: [reply('a')], logs: [log('a', '2026-07-08T10:00:00Z', mass)] });
    expect(item).toMatchObject({ kind: 'reply', massEmailSince: '2026-07-08T10:00:00Z' });
  });

  it('counts a personal email or call afterwards, but not one from before or a note', () => {
    expect(waiting({ requests: [request('a')], logs: [log('a', '2026-07-08T10:00:00Z')] })).toEqual([]);
    expect(waiting({ requests: [request('a')], logs: [log('a', '2026-07-08T10:00:00Z', { contact_type: 'call', notes: null })] })).toEqual([]);
    expect(waiting({ requests: [request('a')], logs: [log('a', '2026-07-01T10:00:00Z')] })).toHaveLength(1);
    expect(waiting({ requests: [request('a')], logs: [log('a', '2026-07-08T10:00:00Z', { contact_type: 'note' })] })).toHaveLength(1);
  });

  it('is done with a request once they booked a time, but still wants what they wrote answered', () => {
    const bookings = [{ id: 'b1', coach_id: 'a', booked_at: '2026-07-08T10:00:00Z', created_at: '2026-07-08T10:05:00Z' }];
    expect(waiting({ requests: [request('a')], bookings })).toEqual([]);
    expect(waiting({ visits: [visit('a')], bookings })).toEqual([]);
    expect(waiting({ replies: [reply('a')], bookings })).toHaveLength(1);
    expect(waiting({ requests: [request('a')], bookings: [{ ...bookings[0]!, booked_at: '2026-07-01T10:00:00Z' }] })).toHaveLength(1);
  });

  it('leaves out customers, lost deals, handled entries, auto-replies and our own tests', () => {
    expect(waiting({ replies: [reply('a')], coaches: [coach('a', { status: 'won' })] })).toEqual([]);
    expect(waiting({ requests: [request('a')], coaches: [coach('a', { status: 'lost' })] })).toEqual([]);
    expect(waiting({ requests: [request('a', { status: 'contacted' }), request('b', { status: 'declined' })] })).toEqual([]);
    expect(waiting({ replies: [reply('a', { handled_at: '2026-07-09T00:00:00Z' })], visits: [visit('a', { handled_at: 'x' })] })).toEqual([]);
    expect(waiting({ replies: [reply('a', { subject: 'Automatic Response - Out of Office Re: golf' })] })).toEqual([]);
    expect(waiting({ requests: [request('x', { email: 'qa@helmsportslabs.com' })] })).toEqual([]);
  });

  it('does not count the same subject sent to five coaches in a day as an answer, but does count four', () => {
    const trial = { subject: 'Free Semester Trial' };
    const sentTo = (n: number) => ['a', 'b', 'c', 'd', 'e'].slice(0, n).map((id) => log(id, '2026-11-10T10:00:00Z', trial));
    expect(waiting({ visits: [visit('a')], logs: sentTo(5) })).toMatchObject([{ coachId: 'a', massEmailSince: '2026-11-10T10:00:00Z' }]);
    expect(waiting({ visits: [visit('a')], logs: sentTo(4) })).toEqual([]);
  });

  it('brings back a customer, a lost deal or an archived coach who writes or asks after that date, but not for a visit', () => {
    const closed_at = '2026-07-01T00:00:00Z';
    for (const over of [{ status: 'won', closed_at }, { status: 'lost', closed_at }, { is_archived: true, closed_at }]) {
      const coaches = [coach('a', over)];
      expect(waiting({ requests: [request('a')], coaches })).toMatchObject([{ coachId: 'a', archived: over.is_archived ?? false }]);
      expect(waiting({ replies: [reply('a', { received_at: '2026-06-30T00:00:00Z' })], coaches })).toEqual([]);
      expect(waiting({ visits: [visit('a')], coaches })).toEqual([]);
    }
  });

  it('matches a coach by email in any case, and keeps someone who is not in the CRM', () => {
    expect(waiting({ requests: [request('A', { email: 'A@School.edu' })] })[0]?.coachId).toBe('a');
    expect(waiting({ visits: [visit('stranger')] })[0]).toMatchObject({ kind: 'visit', coachId: null, name: 'Pat' });
  });

  it('shows one entry per person: a later visit does not hide the request', () => {
    const items = waiting({ requests: [request('a')], visits: [visit('a', { entered_at: '2026-07-20T00:00:00Z' })] });
    expect(items.map((i) => i.kind)).toEqual(['request']);
  });
});

describe('openFromSamePerson', () => {
  const input = {
    requests: [request('a', { id: 'req-old', created_at: '2026-06-01T00:00:00Z' }), request('b'), request('a', { id: 'req-done', status: 'contacted' })],
    replies: [reply('a'), reply('a', { id: 'rep-later', received_at: '2026-08-01T00:00:00Z' })],
    visits: [visit('a', { id: 'vis-later', entered_at: '2026-08-02T00:00:00Z' }), visit('a', { id: 'vis-done', handled_at: 'x' })],
    coaches: [coach('a'), coach('b')],
  };

  it('takes what the person sent before along, but not what came in after', () => {
    expect(openFromSamePerson(input, 'reply', 'rep-a')).toEqual({ requests: ['req-old'], replies: ['rep-a'], visits: ['vis-later'] });
  });

  it('never answers a request or a reply because of a visit', () => {
    expect(openFromSamePerson(input, 'visit', 'vis-later')).toEqual({ requests: [], replies: [], visits: ['vis-later'] });
    expect(openFromSamePerson(input, 'visit', 'gone')).toBeNull();
  });
});

describe('buildActivity', () => {
  it('says what was noted about a call, which has no subject', () => {
    const none = { logs: [], replies: [], requests: [], visits: [], mail: [], coaches: [coach('a')] };
    const about = (over: Partial<LogRow>) => buildActivity({ ...none, logs: [log('a', '2026-07-08T10:00:00Z', { subject: null, ...over })] })[0]!.subject;
    expect(about({ contact_type: 'call', notes: 'Wants a quote in May' })).toBe('Wants a quote in May');
    expect(about({ contact_type: 'call', notes: null })).toBeNull();
    expect(about({ contact_type: 'email', notes: 'Synced from Gmail Sent' })).toBeNull();
  });
  const none = { logs: [], replies: [], requests: [], visits: [], mail: [], coaches: [coach('a'), coach('b')] };

  it('makes one row of a mass email and separate rows of personal ones', () => {
    const rows = buildActivity({
      ...none,
      logs: [
        log('a', '2026-06-11T01:40:00Z', mass), log('b', '2026-06-11T01:43:00Z', mass),
        log('a', '2026-06-12T01:40:00Z', mass), log('a', '2026-06-11T09:00:00Z'), log('b', '2026-06-11T09:00:00Z'),
        log('a', '2026-06-11T09:00:00Z', { id: 'n', contact_type: 'note' }),
      ],
    });
    expect(rows.map((r) => r.coachIds.length)).toEqual([1, 1, 1, 2]);
    expect(rows.at(-1)).toMatchObject({ subject: 'Launch', at: '2026-06-11T01:43:00Z', coachIds: ['a', 'b'] });
  });

  it('groups a sequence step although every subject names a different school', () => {
    const step = (id: string) => log(id, '2026-06-17T01:41:00Z', { subject: `${id} golf`, notes: 'Sequence "First touch" step 1' });
    expect(buildActivity({ ...none, logs: [step('a'), step('b')] })).toMatchObject([{ coachIds: ['a', 'b'], subject: null }]);
  });

  it('puts sent, received and demo activity in one list, newest first', () => {
    const rows = buildActivity({
      ...none,
      logs: [log('a', '2026-07-01T00:00:00Z')],
      replies: [reply('a', { received_at: '2026-07-02T00:00:00Z' })],
      requests: [request('b', { created_at: '2026-07-03T00:00:00Z' })],
      visits: [visit('b', { entered_at: '2026-07-04T00:00:00Z' }), visit('own', { email: 'qa@helmsportslabs.com' })],
      mail: [{ id: 'm', from: 'buyer@school.edu', subject: 'Purchase order', received_at: '2026-07-05T00:00:00Z' }],
    });
    expect(rows.map((r) => r.type)).toEqual(['mail', 'visit', 'request', 'reply', 'email']);
    expect(rows.map((r) => r.direction)).toEqual(['received', 'demo', 'demo', 'received', 'sent']);
  });
});

describe('labels', () => {
  it('recognises every way a mass email was logged', () => {
    for (const notes of ['Bulk email: "x"', 'Demo invite (CRM blast): "x"', 'Sequence "x" step 1', 'Sequence step 2: "x"', 'Manual Gmail send (outside automated batch)', 'Cold outreach: "x"', 'Sent via Gmail (BCC): "x"']) {
      expect(isMassEmail({ contact_type: 'email', notes })).toBe(true);
    }
    for (const notes of ['Sent via Gmail (direct)', 'Synced from Gmail Sent', 'Manual Gmail send', null]) {
      expect(isMassEmail({ contact_type: 'email', notes })).toBe(false);
    }
  });

  it('reads the subject a BCC blast kept in its note', () => {
    expect(subjectOf({ subject: null, notes: 'Sent via Gmail (BCC): "Introducing GolfHelm"' })).toBe('Introducing GolfHelm');
    expect(subjectOf({ subject: null, notes: 'Sent via Gmail (BCC): "(Sent via Gmail)"' })).toBeNull();
    expect(subjectOf({ subject: null, notes: 'Call after May' })).toBeNull();
  });

  it('tells auto-replies from answers', () => {
    expect(isAutoReply('Accepted: Onboarding')).toBe(true);
    expect(isAutoReply('Re: Follow up')).toBe(false);
    expect(isAutoReply(null)).toBe(false);
  });

  it('knows our own addresses', () => {
    expect(isOwnContact({ email: 'x@golfhelmdemo.com' })).toBe(true);
    expect(isOwnContact({ email: 'coach@school.edu', name: 'Nicholas Reed' })).toBe(false);
  });
});
