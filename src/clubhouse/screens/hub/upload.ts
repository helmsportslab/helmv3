import type { createGolfDocument, prepareGolfDocumentUpload, replaceGolfDocumentFile } from '@/app/golf/actions/documents';
import { resolveMimeType } from '@/lib/storage/mime';
import type { ServerResult } from '../../lib/use-action';
import type { ChPutOutcome } from '../recruiting/upload';

/**
 * Sending a team document to Storage (UP-1). A server action carries the file in its request body, which Vercel caps
 * near 4.5 MB, well under the 25 MB the Hub takes, so the file goes straight to Storage on a signed URL the server made
 * for this coach and this team (`prepareGolfDocumentUpload`), and the server then records it (`createGolfDocument`), as
 * Recruiting's documents do (recruiting/upload.ts).
 */
export interface ChHubUploadIo {
  prepare: typeof prepareGolfDocumentUpload;
  put: (signedUrl: string, file: File, contentType: string) => Promise<ChPutOutcome>;
  create: typeof createGolfDocument;
}

export interface ChHubUpload {
  teamId: string;
  file: File;
  folder: string | null;
  /** What the file is called in Documents. Absent: its file name without the extension. */
  title?: string;
  /** Who can open it: everyone on the team unless this is false (only coaches). */
  playersCanOpen?: boolean;
}

type Sent = { ok: true; fileUrl: string; storagePath: string } | { ok: false; refusal: ServerResult };

/** The file, sent to Storage on a signed URL; nothing is recorded yet. */
async function send(io: Pick<ChHubUploadIo, 'prepare' | 'put'>, teamId: string, file: File): Promise<Sent> {
  const no = (error?: string): Sent => ({ ok: false, refusal: { success: false, error } });
  const ticket = await io.prepare(teamId, { fileName: file.name, fileType: file.type, fileSize: file.size });
  if (!ticket.success || !ticket.data) return no(ticket.error);
  const put = await io.put(ticket.data.signedUrl, file, ticket.data.contentType);
  if (!(put.status >= 200 && put.status < 300)) {
    const size = put.status === 413 || /"statusCode"\s*:\s*"?413"?|payload too large|exceeded the maximum allowed size/i.test(put.body);
    const type = put.status === 415 || /"statusCode"\s*:\s*"?415"?|invalid_?mime_?type|mime type .* is not supported/i.test(put.body);
    if (size) return no(`Storage refused ${file.name}: it is over 25 MB.`);
    if (type) return no(`Storage refused ${file.name}: it doesn’t take that type of file.`);
    return no(`${file.name} didn’t finish sending. Try again.`);
  }
  return { ok: true, fileUrl: ticket.data.fileUrl, storagePath: ticket.data.storagePath };
}

/** The name a file starts with in Documents: its own, without the extension. */
export const fileTitle = (file: { name: string }): string => file.name.replace(/\.[^.]+$/, '') || file.name;

export async function uploadTeamDocument(io: ChHubUploadIo, input: ChHubUpload): Promise<ServerResult> {
  const { teamId, file } = input;
  const sent = await send(io, teamId, file);
  if (!sent.ok) return sent.refusal;
  return io.create({
    team_id: teamId,
    title: input.title?.trim() || fileTitle(file),
    file_url: sent.fileUrl,
    // The MIME type, as Fairway's Documents stores it (and the version row's mime_type copies it); the extension was
    // stored here once, so a Clubhouse upload's version read `pdf` where every other row reads `application/pdf`.
    file_type: resolveMimeType(file),
    file_size: file.size,
    player_visible: input.playersCanOpen !== false,
    folder: input.folder ?? undefined,
    storage_path: sent.storagePath,
  });
}

/** Replaces a document's file: sent the same way, then recorded on the document, which keeps its name, folder and readers. */
export async function replaceTeamDocument(
  io: Pick<ChHubUploadIo, 'prepare' | 'put'> & { replace: typeof replaceGolfDocumentFile },
  input: { id: string; teamId: string; file: File },
): Promise<ServerResult> {
  const { file } = input;
  const sent = await send(io, input.teamId, file);
  if (!sent.ok) return sent.refusal;
  return io.replace(input.id, { name: file.name, type: file.type, size: file.size, storagePath: sent.storagePath });
}
