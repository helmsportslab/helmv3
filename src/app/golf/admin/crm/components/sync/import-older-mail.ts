import { importMail } from '@/app/golf/actions/crm-mail-import';

export interface ImportProgress {
  /** Start of the week being read. */
  day: Date | null;
  sent: number;
  replies: number;
  other: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Four weeks before the first outreach email on record (29 March 2026). */
const FIRST_MAIL = Date.UTC(2026, 2, 1);

/**
 * Reads the mailbox from the start of outreach to now, a week at a time,
 * because one run reads at most 500 messages. A fuller week is split in two.
 * Mail already in the CRM is skipped, so this can be run again.
 */
export async function importOlderMail(onProgress: (progress: ImportProgress) => void, now = Date.now()): Promise<ImportProgress> {
  const total: ImportProgress = { day: null, sent: 0, replies: 0, other: 0 };
  const read = async (after: number, before: number): Promise<void> => {
    total.day = new Date(after);
    onProgress({ ...total });
    const result = await importMail(new Date(after).toISOString(), new Date(before).toISOString());
    total.sent += result.sent;
    total.replies += result.replies;
    total.other += result.other;
    if (result.full && before - after > DAY_MS) {
      const middle = after + (before - after) / 2;
      await read(after, middle);
      await read(middle, before);
    }
  };
  for (let after = FIRST_MAIL; after < now; after += 7 * DAY_MS) await read(after, Math.min(after + 7 * DAY_MS, now));
  return total;
}
