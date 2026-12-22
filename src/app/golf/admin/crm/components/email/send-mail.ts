import type { TemplateFormat } from '@/app/golf/actions/crm-templates';
import type { Coach } from '../../crm-config';
import { isOutsider, recipientOf } from './recipients';

export interface Draft { subject: string; body: string }
export interface SendReport {
  sent: number;
  skipped: number;
  failed: number;
  details: Array<{ name: string; email: string; status: 'sent' | 'skipped' | 'failed'; reason?: string }>;
  /** Why it stopped, or why some didn't go. */
  problem: string | null;
}

const ROUTE = '/api/admin/crm/send-email';
/** The most the route takes at once. */
const BATCH = 100;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const post = (body: unknown) => fetch(ROUTE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * Sends one email to each coach through Helm. Coaches who share the same words go a hundred at a time; a coach with a
 * version of their own goes alone. A lost session or the day's limit stops the rest, because they would fail too.
 * Someone who isn't in the CRM is left out and named: the route refuses the whole hundred when it meets one.
 */
export async function sendFromHelm(
  { coaches: chosen, message, own, templateId, format }: {
    coaches: readonly Coach[];
    message: Draft;
    /** The versions written for one coach, by coach id. */
    own: ReadonlyMap<string, Draft>;
    templateId: string | null;
    format: TemplateFormat;
  },
  onProgress: (done: number) => void,
): Promise<SendReport> {
  const outside = chosen.filter(isOutsider);
  const coaches = chosen.filter((c) => !isOutsider(c));
  const jobs: Array<{ to: Coach[]; draft: Draft }> = coaches.filter((c) => own.has(c.id)).map((c) => ({ to: [c], draft: own.get(c.id)! }));
  const same = coaches.filter((c) => !own.has(c.id));
  for (let i = 0; i < same.length; i += BATCH) jobs.push({ to: same.slice(i, i + BATCH), draft: message });

  const report: SendReport = {
    sent: 0,
    skipped: outside.length,
    failed: 0,
    details: outside.map((c) => ({ name: c.name, email: c.email!, status: 'skipped' as const, reason: 'Not in the CRM. Add them first.' })),
    problem: null,
  };
  let done = outside.length;
  for (const [i, { to, draft }] of jobs.entries()) {
    let stop = false;
    try {
      const res = await post({ recipients: to.map(recipientOf), subject: draft.subject.trim(), body: draft.body.trim(), templateId, format });
      const data = (await res.json().catch(() => ({}))) as Partial<SendReport> & { error?: string };
      if (res.ok) {
        report.sent += data.sent ?? 0;
        report.skipped += data.skipped ?? 0;
        report.failed += data.failed ?? 0;
        if (Array.isArray(data.details)) report.details.push(...data.details);
      } else {
        stop = [401, 403, 429].includes(res.status);
        report.problem ??=
          res.status === 429 ? data.error || 'That’s the most emails the CRM sends in a day. The rest didn’t go: send to them tomorrow.'
          : stop ? 'You’re signed out. Sign in again, then send to the rest.'
          : data.error || `The server refused some of them (${res.status}).`;
        if (!stop) report.failed += to.length;
      }
    } catch {
      report.failed += to.length;
      report.problem ??= 'The connection dropped for some of them.';
    }
    if (stop) break;
    done += to.length;
    onProgress(done);
    // Resend limits how many requests it takes a second.
    if (i < jobs.length - 1) await pause(to.length === 1 ? 200 : 400);
  }
  return report;
}

/** Marks everyone as emailed when the email itself goes out from Gmail. Throws with how many it couldn't mark. */
export async function logGmailSend(coaches: readonly Coach[], subject: string): Promise<void> {
  let missed = 0;
  for (let i = 0; i < coaches.length; i += BATCH) {
    const some = coaches.slice(i, i + BATCH);
    const res = await post({ recipients: some.map((c) => ({ id: c.id, email: c.email!, name: c.name })), subject: subject.trim() || '(Sent via Gmail)', logOnly: true });
    if (!res.ok) missed += some.length;
    else missed += ((await res.json()) as { failed?: string[] }).failed?.length ?? 0;
  }
  if (missed > 0) throw new Error(`${missed} of ${coaches.length} weren’t marked as emailed.`);
}

export function gmailBccUrl(coaches: readonly Coach[], { subject, body }: Draft): string {
  const params = new URLSearchParams({ view: 'cm', fs: '1', bcc: coaches.map((c) => c.email!).join(',') });
  if (subject.trim()) params.set('su', subject.trim());
  if (body.trim()) params.set('body', body.trim());
  return `https://mail.google.com/mail/?${params.toString()}`;
}
