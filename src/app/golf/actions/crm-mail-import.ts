'use server';

/**
 * Settings → Sync → "Import older mail". Runs the hourly Gmail job once for a
 * range of dates, in this process, so there is one importer with one set of
 * matching and duplicate rules.
 */
import { GET as ingestGmail } from '@/app/api/cron/ingest-gmail-replies/route';
import { logServerException } from '@/lib/server-error-logger';
import { requireCrmAdmin } from '@/lib/crm/require-crm-admin';
import { resolveDateRange } from '@/lib/crm/gmail-read';

export interface MailImport {
  sent: number;
  replies: number;
  /** Mail from addresses that match no coach. */
  other: number;
  /** The range held more than one run can read. */
  full: boolean;
}

interface JobAnswer {
  ok: boolean;
  skipped?: string;
  inserted?: number;
  count?: number;
  full?: boolean;
  sentSync?: { inserted: number; failed: boolean };
}

export async function importMail(after: string, before: string): Promise<MailImport> {
  await requireCrmAdmin();
  try {
    if (!resolveDateRange(after, before)) throw new Error('Invalid dates');
    const query = new URLSearchParams({ after, before });
    const response = await ingestGmail(new Request(`http://internal/api/cron/ingest-gmail-replies?${query}`, {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` },
    }));
    const answer = (await response.json()) as JobAnswer;
    if (answer.skipped) throw new Error('Google is not letting the CRM read the mailbox.');
    if (!response.ok || !answer.ok || answer.sentSync?.failed !== false) throw new Error('The mailbox could not be read.');
    return {
      sent: answer.sentSync.inserted,
      replies: answer.inserted ?? 0,
      other: answer.count ?? 0,
      full: answer.full ?? false,
    };
  } catch (error) {
    void logServerException(error, { action: 'crm_mail_import.importMail', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    throw error instanceof Error ? error : new Error('The import failed');
  }
}
