import { NextResponse } from 'next/server';
import { GET as ingestGmail } from '@/app/api/cron/ingest-gmail-replies/route';
import { resolveDateRange } from '@/lib/crm/gmail-read';
import { requireCrmAdmin } from '@/lib/crm/require-crm-admin';
import { logServerException } from '@/lib/server-error-logger';

/**
 * POST /api/crm/import-mail { after, before }
 * Settings → Sync → "Import older mail". Runs the hourly Gmail job once for a
 * range of dates, in this process, so there is one importer with one set of
 * matching and duplicate rules. A route rather than a server action: Next.js
 * runs a browser's actions one at a time, so an import would hold up every
 * other screen.
 */
export const maxDuration = 120;

export interface MailImport {
  sent: number;
  replies: number;
  /** Mail from addresses that match no coach. */
  other: number;
  /** Messages that could not be read or saved this time. */
  missed: number;
  /** The range held more than one run can read. */
  full: boolean;
}

interface JobAnswer {
  ok: boolean;
  skipped?: string;
  inserted?: number;
  count?: number;
  missed?: number;
  full?: boolean;
  sentSync?: { inserted: number; failed: boolean };
}

export async function POST(request: Request): Promise<NextResponse<MailImport | { error: string }>> {
  try {
    await requireCrmAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = (await request.json()) as { after?: unknown; before?: unknown };
    const [after, before] = [String(body.after ?? ''), String(body.before ?? '')];
    if (!resolveDateRange(after, before)) return NextResponse.json({ error: 'Invalid dates.' }, { status: 400 });
    const response = await ingestGmail(new Request(`http://internal/api/cron/ingest-gmail-replies?${new URLSearchParams({ after, before })}`, {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` },
    }));
    const answer = (await response.json()) as JobAnswer;
    if (answer.skipped) return NextResponse.json({ error: 'Google is not letting the CRM read the mailbox.' }, { status: 502 });
    if (!response.ok || !answer.ok || answer.sentSync?.failed !== false) {
      return NextResponse.json({ error: 'The mailbox could not be read.' }, { status: 502 });
    }
    return NextResponse.json({
      sent: answer.sentSync.inserted,
      replies: answer.inserted ?? 0,
      other: answer.count ?? 0,
      missed: answer.missed ?? 0,
      full: answer.full ?? false,
    });
  } catch (error) {
    await logServerException(error, { action: 'crm_import_mail', source: 'route_handler', sport: 'golf', featureArea: 'crm' });
    return NextResponse.json({ error: 'The import failed.' }, { status: 500 });
  }
}
