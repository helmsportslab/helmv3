/**
 * Who to ring today. A call reaches the people an email didn't, so it starts with those who did something, then those who
 * were written to and never answered. One person at each school, and only somebody who decides. Pure.
 */
import { signsOf, type SignsByCoach } from '@/lib/crm/coach-signs';
import type { Coach } from '../../crm-config';
import { daysAgo } from '../coaches/coach-words';
import type { EnrollmentState } from '../enrollment-state';
import { decides, reachOut } from './reach-out';

/** As many as fit in half an hour. */
export const CALLS = 8;
/** Somebody who heard from us gets this long before the phone rings. */
const REST = 4 * 86_400_000;
const CLOSED = new Set(['won', 'lost']);
/** They told us to leave them alone. A bounced address is a reason to call. */
const LEAVE = new Set(['unsubscribed', 'complained', 'blocked']);

export interface CallRow {
  coach: Coach;
  /** Why them, in words. */
  why: string;
}

const key = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();
/** The digits to dial, without a leading 1. Null when it is no whole US number. */
export function dialable(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').split(/\s*(?:x|ext\.?)\s*\d/i)[0]!.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return digits.length === 10 ? digits : null;
}

/** A cell reaches the coach, an office line often the department. */
export const numberFor = (coach: Coach) => (dialable(coach.cell_phone) ? coach.cell_phone : coach.phone);

export function callList({ coaches, signs, enrollments, exclude, now = Date.now() }: {
  coaches: readonly Coach[];
  signs: SignsByCoach | null | undefined;
  enrollments?: Readonly<Record<string, EnrollmentState | undefined>>;
  /** People already listed higher up the page. */
  exclude?: ReadonlySet<string>;
  now?: number;
}): CallRow[] {
  const customers = new Set(coaches.filter((c) => c.status === 'won').map((c) => key(c.school)));
  const fit = new Map(reachOut({ coaches, enrollments, now }).map((r, i) => [r.coach.id, { place: i, why: r.why }] as const));

  /** They have a next step, just heard from us, or are listed higher up. */
  const spokenFor = (coach: Coach) => exclude?.has(coach.id) || Date.parse(coach.next_follow_up_at ?? '') > now || Date.parse(coach.last_contacted_at ?? '') > now - REST;
  const same = (coach: Coach) => [`school ${key(coach.school) || coach.id}`, ...[coach.phone, coach.cell_phone].flatMap((phone) => (dialable(phone) ? [`phone ${dialable(phone)}`] : []))];

  const rows = coaches.flatMap((coach) => {
    if (!dialable(numberFor(coach)) || coach.is_archived || CLOSED.has(coach.status) || LEAVE.has(coach.email_status) || !decides(coach)) return [];
    if (customers.has(key(coach.school))) return [];
    if (spokenFor(coach)) return [];
    const did = signs?.[coach.id];
    // There is a meeting. Before it there is nothing to ask, and after it Today asks how it went.
    if (did?.meeting_at) return [];
    const [sign] = signsOf(did);
    const last = coach.last_contacted_at ? Date.parse(coach.last_contacted_at) : 0;
    const row = (rank: number, order: number, why: string) => [{ coach, why, rank, order }];
    if (sign) return row(sign.strong ? 0 : 1, -Date.parse(sign.at), `${sign.label} ${daysAgo(sign.at).toLowerCase()}`);
    if (coach.email_status === 'bounced') return row(2, -last, 'Their email bounced');
    if (!coach.email) return row(2, -last, 'No email address on file');
    if (last) return row(3, -last - coach.priority * 1e13, `Last contacted ${daysAgo(coach.last_contacted_at!).toLowerCase()}`);
    const good = fit.get(coach.id);
    return good ? row(4, good.place, `Never contacted · ${good.why}`) : [];
  });

  // A school and a phone get one call. After "No answer" from one coach, the next one there isn't rung on the same number.
  const seen = new Set(coaches.filter((c) => !c.is_archived && (spokenFor(c) || signs?.[c.id]?.meeting_at)).flatMap(same));
  return rows
    .sort((a, b) => a.rank - b.rank || a.order - b.order || a.coach.name.localeCompare(b.coach.name))
    .filter(({ coach }) => !same(coach).some((s) => seen.has(s)) && same(coach).every((s) => seen.add(s)))
    .slice(0, CALLS)
    .map(({ coach, why }) => ({ coach, why }));
}

/** `days` working days from now, as a date field gives it: nobody is rung on a Saturday. */
export function workday(days: number, now = new Date()): string {
  const d = new Date(now);
  for (let left = days; left > 0;) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left -= 1;
  }
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
