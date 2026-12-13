/**
 * Strip personal identifiers from operator diagnostics before they go to a model (security review of #2988, M2).
 *
 * The root-cause analysis (`rca.ts`) and its verification ensemble send Claude an incident report: error messages,
 * stack traces, deploys. That text was redacted once on the way into `error_logs`, but messages still carry email
 * addresses (`maskEmails` there keeps the domain and one letter) and row ids (an auth user id, a player id, a round id),
 * which join back to a person. Neither helps the model find a cause: the shape of the error does. So every email
 * address becomes `[email]` and every UUID `[id]`, whole. Pure, never throws.
 */

/** local@label.tld, including an already-masked `n***@example.com`. */
const EMAIL_RE = /[A-Za-z0-9._%+*-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
/** Any RFC 4122-shaped UUID, any version, either case. */
const UUID_RE = /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g;

export function redactDiagnosticText(text: string): string {
  if (typeof text !== 'string' || text.length === 0) return text;
  return text.replace(EMAIL_RE, '[email]').replace(UUID_RE, '[id]');
}
