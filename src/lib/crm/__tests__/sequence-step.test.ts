// Who gets the next email of a sequence, and who is taken out instead. Both senders ask this before they send.
import { beforeEach, describe, expect, it } from 'vitest';
import { claimEnrollment, moveOn, nextEmail, sequenceLog, stepWords, type Enrollment } from '../sequence-step';

type Row = Record<string, unknown>;
type Answer = { data: unknown; error: { message: string } | null };
const db = { coach: {} as Row, contacts: [] as Row[], listed: [] as Row[], steps: {} as Record<number, Row>, template: null as Row | null, down: null as string | null, changes: [] as Row[], claimed: [{ id: 'e1' }] as Row[] };

/** Answers each read by its table, and by the step it asks for. */
const client = {
  from(table: string) {
    const wants: Row = {};
    const answer = (): Answer => {
      if (db.down === table) return { data: null, error: { message: 'timeout' } };
      switch (table) {
        case 'crm_coaches': return { data: db.coach, error: null };
        case 'crm_contact_log': return { data: db.contacts, error: null };
        case 'crm_email_suppressions': return { data: db.listed, error: null };
        case 'crm_sequence_steps': return { data: db.steps[wants.step_order as number] ?? null, error: null };
        case 'crm_email_templates': return { data: db.template, error: null };
        case 'crm_school_names': case 'v_crm_school_uses': return { data: [], error: null };
        default: return { data: db.claimed, error: null };
      }
    };
    const query: Record<string, unknown> = {
      eq: (column: string, value: unknown) => { wants[column] = value; return query; },
      update: (values: Row) => { db.changes.push(values); return query; },
      then: (resolve: (a: Answer) => unknown) => Promise.resolve(answer()).then(resolve),
    };
    for (const step of ['select', 'in', 'gte', 'lte', 'order', 'limit', 'single', 'maybeSingle']) query[step] = () => query;
    return query;
  },
};
const enrollment: Enrollment = { id: 'e1', sequence_id: 's1', coach_id: 'c1', status: 'active', current_step: 0, next_send_at: '2026-06-17T00:00:00Z', enrolled_at: '2026-06-01T00:00:00Z' };
const next = () => nextEmail(client, enrollment);

beforeEach(() => {
  db.coach = { id: 'c1', name: 'Pat Lee', email: 'Pat@x.edu', email_status: 'valid', status: 'new_lead', is_archived: false };
  db.contacts = [];
  db.listed = [];
  db.steps = { 1: { id: 'st1', step_order: 1, template_id: 't1', subject_override: null, body_override: null }, 2: { delay_hours: 72 } };
  db.template = { subject: 'Hello', body: 'Hi {first_name},', format: 'plain' };
  db.down = null;
  db.changes = [];
  db.claimed = [{ id: 'e1' }];
});

describe('nextEmail', () => {
  it('gives the step’s words and the wait after it', async () => {
    expect(await next()).toMatchObject({ kind: 'send', words: { subject: 'Hello', body: 'Hi {first_name},', format: 'plain' }, waitHours: 72, sent: false });
  });

  it.each<[string, Row, string]>([
    ['a customer', { status: 'won' }, 'manual'],
    ['someone marked lost', { status: 'lost' }, 'manual'],
    ['someone archived', { is_archived: true }, 'manual'],
    ['an address that bounced', { email_status: 'bounced' }, 'bounced'],
    ['someone who marked us as spam', { email_status: 'complained' }, 'bounced'],
    ['someone who unsubscribed', { email_status: 'unsubscribed' }, 'unsubscribed'],
    ['someone without an address', { email: null }, 'manual'],
  ])('takes out %s', async (_who, change, reason) => {
    db.coach = { ...db.coach, ...change };
    expect(await next()).toMatchObject({ kind: 'stop', reason });
  });

  it('takes out someone whose email would have a hole where the app they use goes, but not when it has other words', async () => {
    db.template = { subject: 'Leaving {competitor}?', body: 'Hi', format: 'plain' };
    expect(await next()).toMatchObject({ kind: 'stop', reason: 'manual', why: expect.stringContaining('none is confirmed') });
    db.template = { subject: 'Leaving {competitor|your app}?', body: 'Hi', format: 'plain' };
    expect(await next()).toMatchObject({ kind: 'send' });
  });

  it('takes out someone on the do-not-email list', async () => {
    db.listed = [{ id: 'x' }];
    expect(await next()).toMatchObject({ kind: 'stop', reason: 'unsubscribed' });
  });

  it('takes out someone you have been talking to since, but not for a mass email or a note', async () => {
    db.contacts = [{ contact_type: 'note', notes: 'Check their roster' }, { contact_type: 'email', notes: 'Sequence step 1: "Hello"' }];
    expect(await next()).toMatchObject({ kind: 'send' });
    db.contacts = [{ contact_type: 'call', notes: 'Good talk' }];
    expect(await next()).toMatchObject({ kind: 'stop', reason: 'manual' });
  });

  it.each(['crm_contact_log', 'crm_email_suppressions', 'crm_sequence_steps', 'crm_email_templates'])('throws when %s cannot be read, so nobody is emailed on a guess', async (table) => {
    db.down = table;
    await expect(next()).rejects.toThrow('timeout');
  });

  it('knows an email that already went, from the history the send wrote', async () => {
    db.contacts = [{ contact_type: 'email', ...sequenceLog(enrollment, { id: 'st1', step_order: 1, template_id: null, subject_override: null, body_override: null }, 'Hello') }];
    expect(await next()).toMatchObject({ kind: 'send', sent: true });
  });

  it('is finished after the last step', async () => {
    db.steps = {};
    expect(await next()).toEqual({ kind: 'finished' });
  });
});

describe('their place in the sequence', () => {
  it('sends a step’s own words as they are, with no second greeting around them', () => {
    expect(stepWords({ subject_override: 'Mine', body_override: 'Hi Pat,' }, null)).toEqual({ subject: 'Mine', body: 'Hi Pat,', format: 'text' });
  });

  it('says so when somebody else took the turn first', async () => {
    expect(await claimEnrollment(client, enrollment, '2026-12-22T00:00:00Z')).toBe(true);
    db.claimed = [];
    expect(await claimEnrollment(client, enrollment, '2026-12-22T00:00:00Z')).toBe(false);
  });

  it('waits before the next email, and ends after the last', async () => {
    await moveOn(client, 'e1', { step: { step_order: 1 }, waitHours: 24 });
    expect(Date.parse(db.changes[0]!.next_send_at as string) - Date.now()).toBeGreaterThan(23 * 3_600_000);
    await moveOn(client, 'e1', { step: { step_order: 2 }, waitHours: null });
    expect(db.changes[1]).toMatchObject({ current_step: 2, status: 'completed', next_send_at: null });
  });
});
