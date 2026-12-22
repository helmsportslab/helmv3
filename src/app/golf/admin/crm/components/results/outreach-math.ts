/**
 * What the outreach emails did. Only emails the CRM sent report back; one written in Gmail never does, so every rate
 * here is a share of the CRM's own, and the Gmail ones are only counted.
 */
export interface OutreachCoach {
  id: string;
  name: string;
  school: string;
  email: string | null;
}

export interface OutreachEmail {
  id: string;
  contact_date: string;
  subject: string | null;
  resend_message_id: string | null;
  crm_coaches: OutreachCoach | null;
  crm_email_events: Array<{ event_type: string; occurred_at: string }>;
}

export type EmailStep = 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced';

/** The furthest an email got. A bounce or a spam report outranks everything. */
export function stepOf(email: Pick<OutreachEmail, 'crm_email_events'>): EmailStep {
  const got = new Set(email.crm_email_events.map((e) => e.event_type));
  if (got.has('email.bounced') || got.has('email.complained')) return 'bounced';
  if (got.has('email.clicked')) return 'clicked';
  if (got.has('email.opened')) return 'opened';
  if (got.has('email.delivered')) return 'delivered';
  return 'sent';
}

export interface OutreachTotals {
  all: number;
  gmail: number;
  /** Sent by the CRM: the only ones with a delivery report. */
  tracked: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  coaches: number;
}

export function outreachTotals(emails: readonly OutreachEmail[]): OutreachTotals {
  const totals: OutreachTotals = { all: emails.length, gmail: 0, tracked: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, coaches: 0 };
  const coaches = new Set<string>();
  for (const email of emails) {
    if (email.crm_coaches) coaches.add(email.crm_coaches.id);
    if (!email.resend_message_id) { totals.gmail++; continue; }
    totals.tracked++;
    const step = stepOf(email);
    if (step === 'bounced') totals.bounced++;
    if (step === 'delivered' || step === 'opened' || step === 'clicked') totals.delivered++;
    if (step === 'opened' || step === 'clicked') totals.opened++;
    if (step === 'clicked') totals.clicked++;
  }
  return { ...totals, coaches: coaches.size };
}

export interface Mailing {
  key: string;
  subject: string;
  at: string;
  emails: OutreachEmail[];
  totals: OutreachTotals;
}

const HOUR = 3_600_000;

/** One send to many: the same subject within an hour of the first. Newest first, as the emails come. */
export function mailings(emails: readonly OutreachEmail[]): Mailing[] {
  const open = new Map<string, Array<{ at: number; emails: OutreachEmail[] }>>();
  const all: Array<{ subject: string; at: number; emails: OutreachEmail[] }> = [];
  for (const email of emails) {
    const subject = email.subject?.trim() || 'No subject';
    const at = Date.parse(email.contact_date);
    const known = open.get(subject)?.find((m) => Math.abs(m.at - at) <= HOUR);
    if (known) { known.emails.push(email); continue; }
    const next = { subject, at, emails: [email] };
    all.push(next);
    open.set(subject, [...(open.get(subject) ?? []), next]);
  }
  return all.map((m) => ({ key: `${m.subject}-${m.at}`, subject: m.subject, at: new Date(m.at).toISOString(), emails: m.emails, totals: outreachTotals(m.emails) }));
}
