import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { describeError } from '@/lib/utils/describe-error';

export const MESSAGE_FILES_BUCKET = 'golf-attachments';

export type DeletedFilesResult = { paths: string[]; kept: 'reported' | null; error: string | null };

/**
 * The storage paths a deleted message leaves behind, and only the ones that are safe to take away (messages-10).
 * `admin` is the service role: a coach's removal takes the sender's files, which the coach's own session may not.
 *
 * Kept: every file of a message somebody reported, because the admin's report page shows it (App Store 1.2). A path is
 * written by the sender's browser, so one outside this chat's folder, or one another message also names, is left alone.
 */
export async function deletedMessageFiles(admin: SupabaseClient<Database>, messageId: string): Promise<DeletedFilesResult> {
  const none = (kept: DeletedFilesResult['kept'] = null, error: string | null = null): DeletedFilesResult => ({ paths: [], kept, error });
  const { data: message, error: messageError } = await admin.from('golf_messages').select('id, conversation_id, is_deleted').eq('id', messageId).maybeSingle();
  if (messageError) return none(null, describeError(messageError));
  if (!message?.is_deleted) return none();

  const { data: rows, error: rowsError } = await admin.from('golf_message_attachments').select('storage_path').eq('message_id', messageId);
  if (rowsError) return none(null, describeError(rowsError));
  const own = [...new Set((rows ?? []).map((r) => r.storage_path))].filter((p) => p.split('/')[1] === message.conversation_id && !p.includes('..'));
  if (own.length === 0) return none();

  const { data: reports, error: reportsError } = await admin.from('golf_content_reports').select('id').eq('message_id', messageId).limit(1);
  if (reportsError) return none(null, describeError(reportsError));
  if ((reports ?? []).length > 0) return none('reported');

  const { data: elsewhere, error: elsewhereError } = await admin.from('golf_message_attachments').select('storage_path').in('storage_path', own).neq('message_id', messageId);
  if (elsewhereError) return none(null, describeError(elsewhereError));
  const shared = new Set((elsewhere ?? []).map((r) => r.storage_path));
  return { paths: own.filter((p) => !shared.has(p)), kept: null, error: null };
}

/** Takes a deleted message's files out of storage. Never throws: the message is already gone from the chat. */
export async function removeDeletedMessageFiles(admin: SupabaseClient<Database>, messageId: string): Promise<DeletedFilesResult> {
  try {
    const found = await deletedMessageFiles(admin, messageId);
    if (found.error || found.paths.length === 0) return found;
    const { error } = await admin.storage.from(MESSAGE_FILES_BUCKET).remove(found.paths);
    return error ? { ...found, error: describeError(error) } : found;
  } catch (err) {
    return { paths: [], kept: null, error: describeError(err) };
  }
}
