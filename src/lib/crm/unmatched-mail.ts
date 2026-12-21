/**
 * Sorting for mail that reached the outreach mailbox from an address no CRM
 * coach has (`crm_unmatched_inbound`). Most of it is newsletters and service
 * alerts; the rest is a colleague of a coach, a school's purchasing office, or
 * someone new asking about the product. Read-time only: nothing is stored, so
 * the rules can change without touching a row.
 */
export type UnmatchedKind = 'school' | 'person' | 'bulk';

const BULK_LOCAL_PART =
  /^(no-?_?reply|do-?not-?reply|donotreply|notifications?|notify|newsletters?|news|updates?|marketing|mailer|mailer-daemon|postmaster|bounces?|alerts?|digest|promotions?|offers?|billing|invoices?|receipts?|payments?|hello|team|support|help|info|welcome|onboarding|security|accounts?|([a-z]+-)+no-?reply|no-?reply-[a-z-]+)([+._-].*)?$/i;

/** Sending hosts such as mail.brand.com or e.brand.com, used by bulk senders. */
const BULK_HOST = /^(e|em|m|mail|mailer|email|news|newsletter|marketing|mktg|mkt|emails|info|notifications?|notify|updates?|t|go)\.[^.]+\./i;

/** A school buying something writes from purchasing systems that look automated. */
const PURCHASING = /\b(purchase order|requisition|vendor (form|information|registration|set-?up)|supplier (form|information|registration)|new vendor|w-?9|remittance)\b/i;

/** `Name <a@b.edu>` or `a@b.edu` → `a@b.edu`, lowercased. */
export function addressOf(from: string): string {
  const angled = from.match(/<([^<>\s]+@[^<>\s]+)>/);
  return (angled?.[1] ?? from).trim().toLowerCase();
}

export function domainOf(from: string): string {
  return addressOf(from).split('@')[1] ?? '';
}

/** `golf.athletics.uncw.edu` → `uncw.edu`. Two labels is right for .edu and .com. */
export function baseDomain(domain: string): string {
  return domain.split('.').slice(-2).join('.');
}

export function classifyUnmatched(
  mail: { from_address: string; subject: string | null },
  coachDomains: ReadonlySet<string> = new Set(),
): UnmatchedKind {
  const address = addressOf(mail.from_address);
  const [local = '', domain = ''] = address.split('@');
  if (domain.endsWith('.edu') || coachDomains.has(domain)) return 'school';
  if (PURCHASING.test(mail.subject ?? '')) return 'school';
  if (BULK_LOCAL_PART.test(local) || BULK_HOST.test(domain)) return 'bulk';
  return 'person';
}
