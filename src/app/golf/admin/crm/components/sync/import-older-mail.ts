import type { MailImport } from '@/app/api/crm/import-mail/route';

export interface ImportProgress {
  /** Start of the week being read. */
  day: Date | null;
  sent: number;
  replies: number;
  other: number;
  /** Messages that could not be read or saved. */
  missed: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Four weeks before the first outreach email on record (29 March 2026). */
const FIRST_MAIL = Date.UTC(2026, 2, 1);

async function importMail(after: number, before: number): Promise<MailImport> {
  const response = await fetch('/api/crm/import-mail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ after: new Date(after).toISOString(), before: new Date(before).toISOString() }),
  });
  const answer = (await response.json().catch(() => ({ error: 'The import timed out.' }))) as MailImport | { error: string };
  if ('error' in answer) throw new Error(answer.error);
  return answer;
}

/**
 * Reads the mailbox from the start of outreach to six days ago, a week at a
 * time, because one run reads at most 500 messages. A fuller week is split in
 * two. The hourly job has the last seven days, and stopping there keeps the two
 * from writing the same email at the same moment.
 * Mail already in the CRM is skipped, so this can be run again.
 */
export async function importOlderMail(onProgress: (progress: ImportProgress) => void, now = Date.now()): Promise<ImportProgress> {
  const total: ImportProgress = { day: null, sent: 0, replies: 0, other: 0, missed: 0 };
  const read = async (after: number, before: number): Promise<void> => {
    total.day = new Date(after);
    onProgress({ ...total });
    const result = await importMail(after, before);
    total.sent += result.sent;
    total.replies += result.replies;
    total.other += result.other;
    if (result.full && before - after > HOUR_MS) {
      const middle = after + (before - after) / 2;
      await read(after, middle);
      await read(middle, before);
    } else {
      total.missed += result.missed;
    }
  };
  const end = now - 6 * DAY_MS;
  for (let after = FIRST_MAIL; after < end; after += 7 * DAY_MS) await read(after, Math.min(after + 7 * DAY_MS, end));
  return total;
}
