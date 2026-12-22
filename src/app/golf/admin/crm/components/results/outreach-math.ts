import { arrivedAt, isLook, peopleEvents } from '@/lib/crm/people-events';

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
  crm_email_events: OutreachEvent[];
}

export interface OutreachEvent {
  event_type: string;
  occurred_at: string;
  /** The link, for a click. */
  link?: string | null;
}

/** The emails with only what people did. `scanned` counts the emails that had a mail scanner's opens or clicks taken out. */
export function peopleOnly(emails: readonly OutreachEmail[]): { emails: OutreachEmail[]; scanned: number } {
  const kept = emails.map((email) => ({ ...email, crm_email_events: peopleEvents(email.crm_email_events) }));
  return { emails: kept, scanned: kept.filter((email, i) => email.crm_email_events.length < emails[i]!.crm_email_events.length).length };
}

const MINUTE = 60_000;
/** Time to the first open, from the two minutes under which it's a scanner. */
const WAITS: ReadonlyArray<[number, string]> = [
  [10 * MINUTE, 'Within 10 minutes'],
  [60 * MINUTE, '10 minutes to an hour'],
  [4 * 60 * MINUTE, '1 to 4 hours'],
  [24 * 60 * MINUTE, '4 hours to a day'],
  [Infinity, 'More than a day'],
];

/** How long people took to open each email. Pressing a link counts: many mail apps never report the open. */
export function waitsToOpen(emails: readonly OutreachEmail[]): Array<{ label: string; value: number }> {
  const counts = WAITS.map(([, label]) => ({ label, value: 0 }));
  for (const email of emails) {
    if (stepOf(email) === 'bounced') continue;
    const first = email.crm_email_events.filter((e) => isLook(e.event_type)).map((e) => Date.parse(e.occurred_at)).sort((a, b) => a - b)[0];
    const arrived = arrivedAt(email.crm_email_events);
    if (first === undefined || arrived === null) continue;
    counts[WAITS.findIndex(([below]) => first - Date.parse(arrived) < below)]!.value++;
  }
  return counts;
}

export interface PressedLink { url: string; clicks: number; coaches: OutreachCoach[] }

/** The links people pressed, most coaches first. Each coach's address has their own details at its end, so those go. */
export function pressedLinks(emails: readonly OutreachEmail[]): PressedLink[] {
  const links = new Map<string, { clicks: number; coaches: Map<string, OutreachCoach> }>();
  for (const { crm_email_events: events, crm_coaches: coach } of emails) {
    for (const { link } of events) {
      if (!link || !URL.canParse(link)) continue;
      const { origin, pathname } = new URL(link);
      const at = links.get(origin + pathname) ?? { clicks: 0, coaches: new Map() };
      at.clicks++;
      if (coach) at.coaches.set(coach.id, coach);
      links.set(origin + pathname, at);
    }
  }
  return [...links].map(([url, { clicks, coaches }]) => ({ url, clicks, coaches: [...coaches.values()] })).sort((a, b) => b.coaches.length - a.coaches.length || b.clicks - a.clicks);
}

/** Who got an email that went at least this far, each once. */
export function coachesWho(step: 'opened' | 'clicked' | 'bounced' | 'spam', emails: readonly OutreachEmail[]): OutreachCoach[] {
  return [...new Map(emails.filter((e) => reached(e)[step]).flatMap((e) => (e.crm_coaches ? [[e.crm_coaches.id, e.crm_coaches] as const] : []))).values()];
}

export type EmailStep = 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'spam';

/** The furthest an email got. A bounce or a spam report outranks everything. */
export function stepOf(email: Pick<OutreachEmail, 'crm_email_events'>): EmailStep {
  const got = new Set(email.crm_email_events.map((e) => e.event_type));
  if (got.has('email.bounced')) return 'bounced';
  if (got.has('email.complained')) return 'spam';
  if (got.has('email.clicked')) return 'clicked';
  if (got.has('email.opened')) return 'opened';
  if (got.has('email.delivered')) return 'delivered';
  return 'sent';
}

/** Everything that is true of an email. One marked as spam did arrive, and may have been opened first. */
function reached(email: Pick<OutreachEmail, 'crm_email_events'>): Record<Exclude<EmailStep, 'sent'>, boolean> {
  const got = new Set(email.crm_email_events.map((e) => e.event_type));
  const bounced = got.has('email.bounced');
  const clicked = !bounced && got.has('email.clicked');
  const opened = clicked || (!bounced && got.has('email.opened'));
  const spam = !bounced && got.has('email.complained');
  return { bounced, clicked, opened, spam, delivered: opened || spam || (!bounced && got.has('email.delivered')) };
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
  /** Marked as spam. They arrived, so they are in `delivered` too. */
  spam: number;
  coaches: number;
}

export function outreachTotals(emails: readonly OutreachEmail[]): OutreachTotals {
  const totals: OutreachTotals = { all: emails.length, gmail: 0, tracked: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, spam: 0, coaches: 0 };
  const coaches = new Set<string>();
  for (const email of emails) {
    if (email.crm_coaches) coaches.add(email.crm_coaches.id);
    if (!email.resend_message_id) { totals.gmail++; continue; }
    totals.tracked++;
    const did = reached(email);
    for (const step of ['delivered', 'opened', 'clicked', 'bounced', 'spam'] as const) if (did[step]) totals[step]++;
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
