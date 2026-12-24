import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { describeError } from '@/lib/utils/describe-error';

export const MESSAGE_FILES_BUCKET = 'golf-attachments';

export type DeletedFilesResult = {
  paths: string[];
  /** Files left alone: nobody can show that they are the sender's own, or another message uses them. */
  left: number;
  kept: 'reported' | null;
  error: string | null;
};

type FileVerdict = { storage_path: string; verdict: string };
type FilesRpc = (fn: 'golf_deleted_message_files', args: { p_message_id: string }) => Promise<{ data: FileVerdict[] | null; error: unknown }>;

/**
 * The storage paths a deleted message leaves behind, and only the ones that are safe to take away (messages-10).
 * `admin` is the service role: a coach's removal takes the sender's files, which the coach's own session may not.
 *
 * A file's path is written by the sender's browser, so a row naming a file proves nothing about whose it is. The
 * database decides (`golf_deleted_message_files`, 20261223223000): it knows who uploaded each file, and it sees every
 * other message that names one. Only its "remove" is taken. Until that migration is applied the call fails, and
 * nothing is removed.
 */
export async function deletedMessageFiles(admin: SupabaseClient<Database>, messageId: string): Promise<DeletedFilesResult> {
  const rpc = admin.rpc.bind(admin) as unknown as FilesRpc;
  const { data, error } = await rpc('golf_deleted_message_files', { p_message_id: messageId });
  if (error) return { paths: [], left: 0, kept: null, error: describeError(error) };
  const files = data ?? [];
  if (files.some((f) => f.verdict === 'reported')) return { paths: [], left: 0, kept: 'reported', error: null };
  const paths = files.filter((f) => f.verdict === 'remove').map((f) => f.storage_path);
  return { paths, left: files.filter((f) => f.verdict !== 'remove' && f.verdict !== 'gone').length, kept: null, error: null };
}

/** Takes a deleted message's files out of storage. Never throws: the message is already gone from the chat. */
export async function removeDeletedMessageFiles(admin: SupabaseClient<Database>, messageId: string): Promise<DeletedFilesResult> {
  try {
    const found = await deletedMessageFiles(admin, messageId);
    if (found.error || found.paths.length === 0) return found;
    const { error } = await admin.storage.from(MESSAGE_FILES_BUCKET).remove(found.paths);
    return error ? { ...found, error: describeError(error) } : found;
  } catch (err) {
    return { paths: [], left: 0, kept: null, error: describeError(err) };
  }
}
