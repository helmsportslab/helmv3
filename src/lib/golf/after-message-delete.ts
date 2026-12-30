import 'server-only';
import { after } from 'next/server';
import { logServerError } from '@/lib/server-error-logger';
import { createAdminClient } from '@/lib/supabase/admin';
import { removeDeletedMessageFiles } from './deleted-message-files';

/**
 * Once a golf message is deleted, by its sender or by a coach, its files go too. It runs after the answer, so nobody
 * waits for storage. A failure is logged with the message's id: scripts/repair/remove-deleted-message-files.ts takes
 * whatever was left.
 */
export function removeFilesAfterDelete(messageId: string): void {
  after(async () => {
    let error: string | null;
    try {
      error = (await removeDeletedMessageFiles(createAdminClient(), messageId)).error;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    if (error) {
      await logServerError(`[Messages] A deleted message's files were not removed: ${error}`, { action: 'messages.removeFilesAfterDelete', featureArea: 'messaging', metadata: { messageId } });
    }
  });
}
