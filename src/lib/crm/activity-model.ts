/**
 * The CRM's one account of who was contacted, who wrote back and who is still
 * waiting. Pure: the server actions in `crm-activity.ts` do the reading.
 *
 * "Waiting" is worked out from what was actually sent, not from a status or a
 * read flag. Every reply on record was marked read while one of them had never
 * been answered, and a request marked completed had never been contacted.
 */
import { asksToStop } from './opt-out';

export interface LogRow {
  id: string;
  coach_id: string;
  contact_type: string;
  contact_date: string;
  subject: string | null;
  notes: string | null;
}
export interface ReplyRow {
  id: string;
  coach_id: string | null;
  from_address: string;
  subject: string | null;
  body_text: string | null;
  received_at: string;
  message_id: string;
  handled_at: string | null;
}
export interface RequestRow {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
  phone: string | null;
  message: string | null;
  status: string | null;
  created_at: string;
  crm_coach_id: string | null;
}
export interface VisitRow {
  id: string;
  email: string;
  name: string | null;
  school: string | null;
  entered_at: string;
  crm_coach_id: string | null;
  handled_at: string | null;
}
export interface MailRow {
  id: string;
  from: string;
  subject: string | null;
  received_at: string;
}
export interface CoachRef {
  id: string;
  name: string;
  email: string | null;
  status: string;
  is_archived: boolean;
  /** When they were archived, won or lost. Null while they are open, or when no date is on record. */
  closed_at: string | null;
}

/** A demo or a meeting with a coach that is still on, and when it was made. */
export interface BookingRow {
  id: string;
  coach_id: string;
  booked_at: string | null;
  created_at: string;
}

export type WaitingKind = 'request' | 'reply' | 'visit';

export interface WaitingItem {
  kind: WaitingKind;
  /** The request, reply or visit row. */
  id: string;
  coachId: string | null;
  /** The coach was archived before this came in, so the CRM's lists leave them out. */
  archived: boolean;
  /** From the form or the message, for someone who is not in the CRM. */
  name: string | null;
  school: string | null;
  email: string;
  at: string;
  /** Newest thing sent to them since, which can only be a mass email. */
  massEmailSince: string | null;
  /** A reply's subject. */
  subject: string | null;
  text: string | null;
  /** A reply's id, to find it in Gmail. */
  messageId: string | null;
  /** They ask us to stop emailing them. */
  stop?: boolean;
  /** They ask us to stop, and are not on the do-not-email list: Gmail couldn't confirm that they wrote it. */
  unlisted?: boolean;
}

export type ActivityDirection = 'sent' | 'received' | 'demo';

export interface ActivityRow {
  id: string;
  at: string;
  direction: ActivityDirection;
  /** contact_type for something sent; reply, mail, request or visit otherwise. */
  type: string;
  subject: string | null;
  coachIds: string[];
  /** Shown when there is no coach to name. */
  from: string | null;
}

const OWN_DOMAINS = ['helmsportslabs.com', 'golfhelmdemo.com'];

/** Our own test entries: they are in every table a lead can be in. */
export function isOwnContact(who: { email: string | null; name?: string | null }): boolean {
  const domain = (who.email ?? '').trim().toLowerCase().split('@')[1] ?? '';
  const name = (who.name ?? '').trim().toLowerCase();
  return OWN_DOMAINS.includes(domain) || name === 'nick' || name === 'nick internal qa';
}

/** Written by the bulk composer or a sequence sender, or logged after a cold or BCC send. */
const MASS_EMAIL = /^(bulk email:|demo invite \(crm blast\)|sequence (step \d|")|cold outreach:|sent via gmail \(bcc\)|manual gmail send \(outside automated batch\))/i;

/** A mass email does not answer anyone. This reads one row's note; `massEmails` also compares rows. */
export function isMassEmail(log: Pick<LogRow, 'contact_type' | 'notes'>): boolean {
  return log.contact_type === 'email' && MASS_EMAIL.test(log.notes ?? '');
}

const MASS_SIZE = 5;

/**
 * Ids of the mass emails in the whole contact log. Besides the notes above, one
 * subject sent to five or more coaches on one day is a mass email: Gmail and
 * the template sender log those exactly like a personal one.
 */
export function massEmails(logs: readonly LogRow[]): Set<string> {
  const sentTo = new Map<string, Set<string>>();
  const batchOf = (log: LogRow) => {
    const subject = (log.subject ?? '').trim().toLowerCase();
    return log.contact_type === 'email' && subject && !subject.startsWith('re:') ? `${log.contact_date.slice(0, 10)}|${subject}` : null;
  };
  for (const log of logs) {
    const batch = batchOf(log);
    if (batch) sentTo.set(batch, (sentTo.get(batch) ?? new Set()).add(log.coach_id));
  }
  return new Set(
    logs.filter((l) => isMassEmail(l) || (sentTo.get(batchOf(l) ?? '')?.size ?? 0) >= MASS_SIZE).map((l) => l.id),
  );
}

const AUTO_REPLY = /^(automatic (reply|response)|auto[- ]?reply|autoreply|accepted:|declined:|tentative:|undeliverable)|\bout of (the )?office\b/i;

export function isAutoReply(subject: string | null): boolean {
  return AUTO_REPLY.test((subject ?? '').trim());
}

/** Emails logged after a BCC blast kept their subject only inside the note. */
export function subjectOf(log: Pick<LogRow, 'subject' | 'notes'>): string | null {
  if (log.subject) return log.subject;
  const quoted = log.notes?.match(/^[^"]{0,60}"([^"]+)"/)?.[1];
  return quoted && !quoted.startsWith('(') ? quoted : null;
}

/**
 * A customer, a lost deal or an archived coach is done with, until they write
 * or ask again after that date. Another look at the demo does not reopen them.
 */
function isDoneWith(coach: CoachRef, kind: WaitingKind, at: string): boolean {
  if (!coach.is_archived && coach.status !== 'won' && coach.status !== 'lost') return false;
  return kind === 'visit' || !coach.closed_at || Date.parse(at) <= Date.parse(coach.closed_at);
}

/** Someone dealt with it. `completed` is not here: adding a coach to the CRM set it. */
const ANSWERED_REQUEST = new Set(['contacted', 'scheduled', 'declined']);

export function coachLookup(coaches: readonly CoachRef[]) {
  const byId = new Map(coaches.map((c) => [c.id, c] as const));
  const byEmail = new Map(coaches.filter((c) => c.email).map((c) => [c.email!.trim().toLowerCase(), c] as const));
  return (id: string | null, email: string): CoachRef | null =>
    (id ? byId.get(id) : undefined) ?? byEmail.get(email.trim().toLowerCase()) ?? null;
}

/**
 * Everyone who asked for something and got no personal answer: demo requests,
 * replies, and real demo visits. One entry per person, newest first.
 */
export function findWaiting(input: {
  requests: readonly RequestRow[];
  replies: readonly ReplyRow[];
  visits: readonly VisitRow[];
  /** The whole contact log: a mass email shows only next to its siblings. */
  logs: readonly LogRow[];
  coaches: readonly CoachRef[];
  bookings?: readonly BookingRow[];
}): WaitingItem[] {
  const find = coachLookup(input.coaches);
  const booked = new Map<string, number>();
  for (const b of input.bookings ?? []) booked.set(b.coach_id, Math.max(booked.get(b.coach_id) ?? 0, Date.parse(b.booked_at ?? b.created_at)));
  const mass = massEmails(input.logs);
  const contacts = new Map<string, LogRow[]>();
  for (const log of input.logs) {
    if (log.contact_type !== 'note') contacts.set(log.coach_id, [...(contacts.get(log.coach_id) ?? []), log]);
  }

  const waiting = new Map<string, WaitingItem>();
  const consider = (item: Omit<WaitingItem, 'coachId' | 'archived' | 'massEmailSince'> & { linkedCoachId: string | null }) => {
    const { linkedCoachId, ...rest } = item;
    const coach = find(linkedCoachId, item.email);
    if (coach && isDoneWith(coach, item.kind, item.at)) return;
    // They asked for a demo and then picked a time. What they wrote still needs an answer.
    if (coach && item.kind !== 'reply' && (booked.get(coach.id) ?? 0) > Date.parse(item.at)) return;
    if (isOwnContact({ email: item.email, name: coach?.name ?? item.name })) return;
    const since = (coach ? contacts.get(coach.id) ?? [] : []).filter((l) => Date.parse(l.contact_date) > Date.parse(item.at));
    if (since.some((l) => !mass.has(l.id))) return;
    const key = coach?.id ?? item.email.trim().toLowerCase();
    const known = waiting.get(key);
    // Asking for a demo or writing back says more than looking around, so a
    // visit never replaces either; otherwise the newest wins.
    if (known && (item.kind === 'visit' && known.kind !== 'visit')) return;
    if (known && !(known.kind === 'visit' && item.kind !== 'visit') && Date.parse(known.at) >= Date.parse(item.at)) return;
    waiting.set(key, {
      ...rest,
      name: rest.name ?? coach?.name ?? null,
      coachId: coach?.id ?? null,
      archived: coach?.is_archived ?? false,
      massEmailSince: since.reduce<string | null>((a, l) => (!a || l.contact_date > a ? l.contact_date : a), null),
    });
  };

  for (const r of input.requests) {
    if (ANSWERED_REQUEST.has(r.status ?? '')) continue;
    consider({ kind: 'request', id: r.id, linkedCoachId: r.crm_coach_id, name: r.name, school: r.organization, email: r.email, at: r.created_at, subject: null, text: r.message, messageId: null });
  }
  for (const r of input.replies) {
    if (r.handled_at || isAutoReply(r.subject)) continue;
    consider({ kind: 'reply', id: r.id, linkedCoachId: r.coach_id, name: null, school: null, email: r.from_address, at: r.received_at, subject: r.subject, text: r.body_text, messageId: r.message_id, stop: asksToStop({ subject: r.subject, text: r.body_text }) });
  }
  for (const v of input.visits) {
    if (v.handled_at) continue;
    consider({ kind: 'visit', id: v.id, linkedCoachId: v.crm_coach_id, name: v.name, school: v.school, email: v.email, at: v.entered_at, subject: null, text: null, messageId: null });
  }
  return [...waiting.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * The open entries to clear along with this one: whatever the same person sent
 * up to then. The list shows one entry per person, so an older one left open
 * would take its place. Visits never outrank a message, so all of them go.
 */
export function openFromSamePerson(
  input: Pick<Parameters<typeof findWaiting>[0], 'requests' | 'replies' | 'visits' | 'coaches'>,
  kind: WaitingKind,
  id: string,
): { requests: string[]; replies: string[]; visits: string[] } | null {
  const find = coachLookup(input.coaches);
  const who = (coachId: string | null, email: string) => find(coachId, email)?.id ?? email.trim().toLowerCase();
  const entries = [
    ...input.requests.map((r) => ({ kind: 'request' as const, id: r.id, who: who(r.crm_coach_id, r.email), at: r.created_at, open: !ANSWERED_REQUEST.has(r.status ?? '') })),
    ...input.replies.map((r) => ({ kind: 'reply' as const, id: r.id, who: who(r.coach_id, r.from_address), at: r.received_at, open: !r.handled_at })),
    ...input.visits.map((v) => ({ kind: 'visit' as const, id: v.id, who: who(v.crm_coach_id, v.email), at: v.entered_at, open: !v.handled_at })),
  ];
  const chosen = entries.find((e) => e.kind === kind && e.id === id);
  if (!chosen) return null;
  const ids = (k: WaitingKind) => entries
    .filter((e) => e.kind === k && e.open && e.who === chosen.who)
    .filter((e) => k === 'visit' || (kind !== 'visit' && Date.parse(e.at) <= Date.parse(chosen.at)))
    .map((e) => e.id);
  return { requests: ids('request'), replies: ids('reply'), visits: ids('visit') };
}

/**
 * Everything sent and received, newest first. The same mass email on the same
 * day is one row holding everyone it went to, so a send to 500 coaches does not
 * bury the three people who wrote back.
 */
export function buildActivity(input: {
  logs: readonly LogRow[];
  replies: readonly ReplyRow[];
  requests: readonly RequestRow[];
  visits: readonly VisitRow[];
  mail: readonly MailRow[];
  coaches: readonly CoachRef[];
}): ActivityRow[] {
  const find = coachLookup(input.coaches);
  const mass = massEmails(input.logs);
  const archivedName = new Map(input.coaches.filter((c) => c.is_archived).map((c) => [c.id, `${c.name} (archived)`] as const));
  const rows: ActivityRow[] = [];
  const batches = new Map<string, ActivityRow>();

  for (const log of input.logs) {
    if (log.contact_type === 'note') continue;
    const subject = subjectOf(log);
    // A call or a meeting has no subject; what was written about it says more than "No subject".
    const said = subject ?? (log.contact_type === 'email' ? null : log.notes?.trim().slice(0, 300) || null);
    const row: ActivityRow = {
      id: `log-${log.id}`, at: log.contact_date, direction: 'sent', type: log.contact_type, subject: said, coachIds: [log.coach_id],
      from: archivedName.get(log.coach_id) ?? null,
    };
    if (!mass.has(log.id)) {
      rows.push(row);
      continue;
    }
    // Sequence and cold emails put the school in the subject, so they group by
    // how they were sent instead.
    const what = /^(sequence|cold outreach|manual gmail send)/i.test(log.notes ?? '') ? 'sequence' : subject ?? 'no subject';
    const key = `${log.contact_date.slice(0, 10)}|${what}`;
    const batch = batches.get(key);
    if (!batch) {
      batches.set(key, row);
      rows.push(row);
      continue;
    }
    batch.coachIds.push(log.coach_id);
    if (batch.subject !== subject) batch.subject = null;
    if (Date.parse(log.contact_date) > Date.parse(batch.at)) batch.at = log.contact_date;
  }

  const person = (id: string | null, email: string, name: string | null) => {
    const coach = find(id, email);
    return { coach, own: isOwnContact({ email, name: coach?.name ?? name }) };
  };
  for (const r of input.replies) {
    const { coach } = person(r.coach_id, r.from_address, null);
    rows.push({ id: `reply-${r.id}`, at: r.received_at, direction: 'received', type: 'reply', subject: r.subject, coachIds: coach ? [coach.id] : [], from: r.from_address });
  }
  for (const m of input.mail) {
    rows.push({ id: `mail-${m.id}`, at: m.received_at, direction: 'received', type: 'mail', subject: m.subject, coachIds: [], from: m.from });
  }
  for (const r of input.requests) {
    const { coach, own } = person(r.crm_coach_id, r.email, r.name);
    if (own) continue;
    rows.push({ id: `request-${r.id}`, at: r.created_at, direction: 'demo', type: 'request', subject: r.message?.slice(0, 300) ?? null, coachIds: coach ? [coach.id] : [], from: r.name ?? r.email });
  }
  for (const v of input.visits) {
    const { coach, own } = person(v.crm_coach_id, v.email, v.name);
    if (own) continue;
    rows.push({ id: `visit-${v.id}`, at: v.entered_at, direction: 'demo', type: 'visit', subject: null, coachIds: coach ? [coach.id] : [], from: v.name ?? v.email });
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
