/* eslint-disable @typescript-eslint/no-explicit-any */
// Note: This file uses 'as any' casts for golf_document_versions table queries
// because the Supabase types need to be regenerated to include the table.
// Once `npm run db:types` is run against the active database, these casts can be removed.
'use server';

import { anyObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import type { GolfDocument, DocumentVersion, VersionComparison } from '@/lib/types/golf';
import { logServerError } from '@/lib/server-error-logger';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { resolveMimeType } from '@/lib/storage/mime';
import { isUuid } from '@/lib/utils/uuid';
import { observeStorageResult } from '@/lib/observability/supabase/observe-storage';

// Type helper for golf_document_versions table (until types are regenerated)
interface DocumentVersionRow {
  id: string;
  document_id: string;
  version_number: number;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_path: string;
  change_notes: string | null;
  uploaded_by: string | null;
  created_by?: string | null;
  created_at: string | null;
  uploader?: {
    full_name: string | null;
    email: string | null;
  } | null;
}

// Error handling helper
function handleError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred';
}

// Derive the in-bucket storage object path from a Supabase public URL, used only
// as a fallback when an explicit storage_path was not supplied. A public URL is
// shaped `.../storage/v1/object/public/{bucket}/{objectPath}`; the object path is
// everything after the bucket segment ('documents'), e.g.
// 'golf-documents/{teamId}/{fileName}'. The previous `slice(-2)` heuristic
// silently dropped the 'golf-documents/' prefix and broke signed-URL resolution.
function deriveStoragePathFromPublicUrl(fileUrl: string): string {
  // A malformed % sequence (URIError) is not a path in any team's folder: the caller's check refuses an empty path.
  try {
    return derivePath(fileUrl);
  } catch {
    return '';
  }
}

function derivePath(fileUrl: string): string {
  const marker = '/object/public/documents/';
  const idx = fileUrl.indexOf(marker);
  if (idx !== -1) {
    return decodeURIComponent(fileUrl.slice(idx + marker.length).split('?')[0]!);
  }
  // Last-resort fallback for unexpected URL shapes: keep the trailing three
  // segments ('golf-documents/{teamId}/{fileName}') rather than two, so the
  // bucket-prefix segment survives.
  const parts = fileUrl.split('?')[0]!.split('/');
  return decodeURIComponent(parts.slice(-3).join('/'));
}

// Resolve how the authenticated user relates to the team that owns a document.
// Returns 'coach' when the user is a coach STAFFED on the team (full read of
// coach-only docs), 'player' when the user is an active member of the team
// (public docs only), or 'none' when the user has no access at all. Read paths
// use the role to filter is_public for non-coach callers (defense-in-depth on
// top of RLS); mutation paths only care about coach-vs-none.
type TeamRole = 'coach' | 'player' | 'none';

async function resolveTeamRole(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  teamId: string
): Promise<TeamRole> {
  // Check coach path: a coach may access a team's documents iff they are STAFFED
  // on that team (golf_team_coach_staff). Previously this authorized ANY team
  // sharing the coach's org, which leaked the other team's documents in a
  // two-team (men's/women's) program. Staff-strict: a director-of-golf staffed
  // on both teams can access both; a single-team coach only their own. Note this
  // checks STAFFING, not the active-team toggle — a coach can access any team
  // they staff regardless of which one is currently selected.
  // EVERY READ BELOW CAN ONLY RETURN 'none' ON FAILURE.
  //
  // This resolver's answer is a role, and 'none' is what callers turn into
  // "you don't have access to this team's documents". A failed read produces
  // exactly the same 'none' as a genuine outsider — so a coach or a rostered
  // player is locked out of their own team's documents by a dropped
  // connection, with a message that says it is about who they are.
  //
  // Failing closed is right and is kept: a role that could not be established
  // must not be granted. But the reads are now recorded, so a run of these is
  // traceable to the query rather than looking like people poking at documents
  // they have no business with.
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (coachError) {
    await logServerError(
      `documents: coach read failed while resolving team role: ${describeError(coachError)}`,
      { action: 'documents.resolveTeamRole', featureArea: 'documents' },
      'warning',
    );
  }

  if (coach) {
    if (await validateCoachTeamAccess(supabase, coach.id, teamId, coach.organization_id)) return 'coach';
  }

  // Check player path: player is an active member of the team
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (playerError) {
    await logServerError(
      `documents: player read failed while resolving team role: ${describeError(playerError)}`,
      { action: 'documents.resolveTeamRole', featureArea: 'documents' },
      'warning',
    );
  }

  if (player) {
    const { data: membership, error: membershipError } = await supabase
      .from('golf_team_members')
      .select('id')
      .eq('player_id', player.id)
      .eq('team_id', teamId)
      .eq('status', 'active')
      .maybeSingle();

    if (membershipError) {
      await logServerError(
        `documents: membership read failed for player ${player.id} on team ${teamId}: ${describeError(membershipError)}`,
        { action: 'documents.resolveTeamRole', featureArea: 'documents' },
        'warning',
      );
    }

    if (membership) return 'player';
  }

  return 'none';
}

/**
 * Resolve display names/emails for a set of `uploaded_by` user ids.
 *
 * `golf_document_versions.uploaded_by` has no foreign key at all (confirmed
 * against the baseline schema), so a PostgREST embed like
 * `uploader:uploaded_by(full_name, email)` can never resolve a relationship
 * and always throws — which is why version history unconditionally rendered
 * its error state. Resolve it with a follow-up query instead; documents can
 * only be uploaded by a coach, so `golf_coaches.user_id` is the right key.
 * Unknown/removed uploaders degrade to no entry in the map rather than
 * failing the whole load.
 */
async function resolveUploaders(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, { full_name: string | null; email: string | null }>> {
  const ids = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))));
  if (ids.length === 0) return new Map();

  // Name only: golf_coaches.email is not readable by a signed-in session (security review 2026-11-11, finding 1), and no screen
  // shows an uploader's e-mail. `email` stays in the shape, always null.
  const { data } = await supabase
    .from('golf_coaches')
    .select('user_id, full_name')
    .in('user_id', ids);

  const map = new Map<string, { full_name: string | null; email: string | null }>();
  for (const row of (data as { user_id: string; full_name: string | null }[] | null) || []) {
    map.set(row.user_id, { full_name: row.full_name, email: null });
  }
  return map;
}

// ============================================
// DOCUMENT CRUD OPERATIONS
// ============================================

/**
 * A row of golf_documents with no file: a published practice plan (N-00 `20261026010400` drops NOT NULL on `file_url` and files
 * each plan as a row with `practice_plan_id` set and `file_url` NULL). Every reader that lists, opens or signs FILES leaves it
 * out or refuses it (the N-10 reader shim, HELD.md 010400 row); only a reader built for plan rows (Team Hub's folders) asks
 * for them. Until 010400 is applied no such row exists, so these checks change nothing today.
 */
function hasNoFile(row: { file_url?: string | null } | null | undefined): boolean {
  return row?.file_url == null;
}

/**
 * The versions a member may read, from a newest-first list: a coach every one, a player the current file only (HUB-C30).
 * Replacing a file keeps the one before it as an earlier version, often because it was the wrong one to share.
 * The database's own rule still lets a player read an earlier version's row and file, so the page says the old file is
 * kept and points to Delete; closing that takes a migration.
 */
function readableVersions(role: 'coach' | 'player' | 'none', newestFirst: DocumentVersionRow[]): DocumentVersionRow[] {
  return role === 'coach' ? newestFirst : newestFirst.slice(0, 1);
}

/** What a file-only read says about a practice-plan row. Not exported: a 'use server' module exports async functions only. */
const NOT_A_FILE = 'This is a practice plan, not a file. Open it from Practice plans.';

/** Documents (files) of a team. `{ plans: true }` also returns practice-plan rows (no file), for a reader that draws them. */
async function getDocumentsImpl(teamId: string, options: { plans?: boolean } = {}): Promise<{ data: GolfDocument[] | null; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user belongs to this team
    const role = await resolveTeamRole(supabase, user.id, teamId);
    if (role === 'none') return { data: null, error: 'Not authorized to access this team\'s documents' };

    let query = supabase
      .from('golf_documents')
      // No uploader embed: golf_documents.uploaded_by references auth.users, which PostgREST cannot embed, so
      // `uploader:uploaded_by(...)` failed every list read (PGRST200, swap audit F-52). Resolved below instead.
      .select('*')
      .eq('team_id', teamId)
      .order('updated_at', { ascending: false });

    // Players only ever see public documents — never coach-only files. This
    // mirrors the page-level filter and the RLS policy (defense-in-depth).
    if (role !== 'coach') {
      query = query.eq('is_public', true);
    }
    // A plan row has no file to list, attach or open (N-10 shim): only a caller that draws plans asks for them.
    if (!options.plans) {
      query = query.not('file_url', 'is', null);
    }

    const { data, error } = await query;

    if (error) throw error;

    const rows = (data ?? []) as GolfDocument[];
    const uploaders = await resolveUploaders(supabase, rows.map((d) => d.uploaded_by));
    return { data: rows.map((d) => ({ ...d, uploader: d.uploaded_by ? uploaders.get(d.uploaded_by) : undefined })), error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in getDocuments: ${describeError(error)}`,
      { action: 'documents.getDocuments', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedGetDocuments = withAdminObserved(
  'getDocuments',
  { sport: 'golf', feature: 'documents' },
  getDocumentsImpl,
);

export async function getDocuments(teamId: string, options: { plans?: boolean } = {}): Promise<{ data: GolfDocument[] | null; error: string | null }> {
  return observedGetDocuments(teamId, options);
}

async function getDocumentImpl(documentId: string): Promise<{ data: GolfDocument | null; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: docCheck, error: docCheckError } = await supabase
      .from('golf_documents')
      .select('team_id, is_public, file_url')
      .eq('id', documentId)
      .single();

    if (docCheckError || !docCheck) return { data: null, error: 'Document not found' };

    const role = await resolveTeamRole(supabase, user.id, docCheck.team_id);
    if (role === 'none') return { data: null, error: 'Not authorized to access this document' };

    // A player can never read a coach-only document, even by id. RLS now blocks
    // this at the DB; the action filters too (defense-in-depth + honest error).
    if (role !== 'coach' && docCheck.is_public !== true) {
      return { data: null, error: 'Not authorized to access this document' };
    }
    // A practice-plan row has no file and no versions: it opens its plan page, never this document view (N-10 shim).
    if (hasNoFile(docCheck)) return { data: null, error: NOT_A_FILE };

    const { data, error } = await (supabase as any)
      .from('golf_documents')
      // Uploaders are resolved after the read: neither uploaded_by can be embedded (F-52, see resolveUploaders).
      .select(`
        *,
        versions:golf_document_versions(*)
      `)
      .eq('id', documentId)
      .single();

    if (error) throw error;

    // Newest first
    const versions = readableVersions(role, ((data?.versions ?? []) as DocumentVersionRow[]).sort((a, b) => b.version_number - a.version_number));
    const uploaders = await resolveUploaders(supabase, [data?.uploaded_by, ...versions.map((v) => v.uploaded_by)]);
    const who = (id: string | null | undefined) => (id ? uploaders.get(id) : undefined);
    return {
      data: { ...data, uploader: who(data?.uploaded_by), versions: versions.map((v) => ({ ...v, uploader: who(v.uploaded_by) })) } as GolfDocument,
      error: null,
    };
  } catch (error) {
    await logServerError(
      `Unexpected error in getDocument: ${describeError(error)}`,
      { action: 'documents.getDocument', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedGetDocument = withAdminObserved(
  'getDocument',
  { sport: 'golf', feature: 'documents' },
  getDocumentImpl,
);

export async function getDocument(documentId: string): Promise<{ data: GolfDocument | null; error: string | null }> {
  return observedGetDocument(documentId);
}

async function createDocumentImpl(
  teamId: string,
  title: string,
  file: File,
  options: {
    description?: string;
    category?: string;
    playerVisible?: boolean;
  } = {}
): Promise<{ data: GolfDocument | null; error: string | null }> {
  if (anyObjectionableLanguage([title, options.description])) return { data: null, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Not authenticated');

    // Coach-only, before the storage write (Q-74): `teamId` is caller-supplied
    // and goes straight into the storage path.
    const role = await resolveTeamRole(supabase, user.id, teamId);
    if (role !== 'coach') return { data: null, error: 'Only a coach on this team can upload documents' };

    // Upload file to storage
    const fileExt = file.name.split('.').pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const storagePath = `golf-documents/${teamId}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(storagePath, file, { contentType: resolveMimeType(file) });

    if (uploadError) throw uploadError;

    // Get public URL
    const { data: urlData } = supabase.storage
      .from('documents')
      .getPublicUrl(storagePath);

    // Create document record
    const { data: document, error: insertError } = await supabase
      .from('golf_documents')
      .insert({
        team_id: teamId,
        title,
        description: options.description || null,
        file_url: urlData.publicUrl,
        file_type: resolveMimeType(file),
        file_size: file.size,
        category: options.category || 'other',
        is_public: options.playerVisible ?? true,
        uploaded_by: user.id,
        version_count: 1,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // Create initial version record. file_url is NOT NULL in
    // golf_document_versions, so it must be supplied here (omitting it throws a
    // not-null violation). Reuse the public URL already derived for the document.
    const { error: versionError } = await supabase
      .from('golf_document_versions' as any)
      .insert({
        document_id: document.id,
        version_number: 1,
        file_url: urlData.publicUrl,
        file_name: file.name,
        file_size: file.size,
        mime_type: resolveMimeType(file),
        storage_path: storagePath,
        change_notes: 'Initial upload',
        uploaded_by: user.id,
      });

    if (versionError) throw versionError;

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { data: document as GolfDocument, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in createDocument: ${describeError(error)}`,
      { action: 'documents.createDocument', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedCreateDocument = withAdminObserved(
  'createDocument',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  createDocumentImpl,
);

export async function createDocument(
  teamId: string,
  title: string,
  file: File,
  options: {
    description?: string;
    category?: string;
    playerVisible?: boolean;
  } = {}
): Promise<{ data: GolfDocument | null; error: string | null }> {
  return observedCreateDocument(teamId, title, file, options);
}

/**
 * Save a markdown/plain-text document directly from a string — no File handle.
 * Used by the team-CoachHelm "Add to Documents" flow, which materializes an
 * AI-drafted practice plan as a stored document. Mirrors createDocument but
 * uploads an in-memory Blob instead of a multipart File.
 *
 * AUTH: coach-only. resolveTeamRole must return 'coach' (the user is STAFFED on
 * this team) — a server action without an auth check is a hard CI rule, and a
 * player should never be able to write a coaching plan into the team library.
 */
const SAVE_REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function saveTextDocumentImpl(
  teamId: string,
  title: string,
  content: string,
  options: {
    description?: string;
    category?: string;
    playerVisible?: boolean;
    /** File extension + mime; defaults to markdown. */
    extension?: 'md' | 'txt';
    requestId?: string;
  } = {}
): Promise<{ data: GolfDocument | null; error: string | null }> {
  if (anyObjectionableLanguage([title, content, options.description])) return { data: null, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Coach-team access guard. Only a coach staffed on this team may persist a
    // plan into the team's document library.
    const role = await resolveTeamRole(supabase, user.id, teamId);
    if (role !== 'coach') {
      return { data: null, error: 'Only a coach on this team can save documents' };
    }

    const trimmed = (content ?? '').trim();
    if (!trimmed) return { data: null, error: 'Document content is empty' };

    // The same request again: the document it saved the first time is the answer (the id is the request's, and it is
    // this team's). Looked for before the upload, so a repeat stores no second file.
    const requestId = options.requestId;
    if (requestId !== undefined) {
      if (!SAVE_REQUEST_ID_RE.test(requestId)) return { data: null, error: 'Invalid request' };
      const { data: first, error: firstError } = await supabase.from('golf_documents').select('*').eq('id', requestId).eq('team_id', teamId).maybeSingle();
      // A failed look is not "no first save": say so and stop before a second file is stored.
      if (firstError) {
        await logServerError(
          `documents: request lookup failed before save: ${describeError(firstError)}`,
          { action: 'documents.saveText.requestLookup', featureArea: 'documents' },
          'warning',
        );
        return { data: null, error: 'Couldn’t save the document just now. Please try again.' };
      }
      if (first) return { data: first as GolfDocument, error: null };
    }

    const ext = options.extension ?? 'md';
    const mimeType = ext === 'txt' ? 'text/plain' : 'text/markdown';
    const fileName = `${crypto.randomUUID()}.${ext}`;
    const storagePath = `golf-documents/${teamId}/${fileName}`;
    const blob = new Blob([trimmed], { type: mimeType });

    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(storagePath, blob, { contentType: mimeType });
    if (uploadError) throw uploadError;

    const { data: urlData } = supabase.storage
      .from('documents')
      .getPublicUrl(storagePath);

    const { data: document, error: insertError } = await supabase
      .from('golf_documents')
      .insert({
        ...(requestId ? { id: requestId } : {}),
        team_id: teamId,
        title,
        description: options.description || null,
        file_url: urlData.publicUrl,
        file_type: mimeType,
        file_size: blob.size,
        category: options.category || 'practice_plan',
        is_public: options.playerVisible ?? true,
        uploaded_by: user.id,
        version_count: 1,
      })
      .select()
      .single();
    // Two sends of one request at the same moment: the first to land is the answer.
    if (insertError?.code === '23505' && requestId) {
      const { data: first, error: firstError } = await supabase.from('golf_documents').select('*').eq('id', requestId).eq('team_id', teamId).maybeSingle();
      // A failed look falls through to the insert error below, which is thrown and logged.
      if (firstError) {
        await logServerError(
          `documents: request lookup failed after a duplicate save: ${describeError(firstError)}`,
          { action: 'documents.saveText.requestLookup', featureArea: 'documents' },
          'warning',
        );
      }
      if (first) return { data: first as GolfDocument, error: null };
    }
    if (insertError) throw insertError;

    // Initial version record (file_url is NOT NULL — supply the public URL).
    const { error: versionError } = await supabase
      .from('golf_document_versions' as any)
      .insert({
        document_id: document.id,
        version_number: 1,
        file_url: urlData.publicUrl,
        file_name: `${title}.${ext}`,
        file_size: blob.size,
        mime_type: mimeType,
        storage_path: storagePath,
        change_notes: 'Saved from CoachHelm',
        uploaded_by: user.id,
      });
    if (versionError) throw versionError;

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { data: document as GolfDocument, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in saveTextDocument: ${describeError(error)}`,
      { action: 'documents.saveTextDocument', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedSaveTextDocument = withAdminObserved(
  'saveTextDocument',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  saveTextDocumentImpl,
);

export async function saveTextDocument(
  teamId: string,
  title: string,
  content: string,
  options: {
    description?: string;
    category?: string;
    playerVisible?: boolean;
    /** File extension + mime; defaults to markdown. */
    extension?: 'md' | 'txt';
    /**
     * Optional. A uuid that becomes the document's id, so the same request sent twice (a retry after a lost response)
     * answers with the first document and stores no second file. Left out, nothing changes.
     */
    requestId?: string;
  } = {}
): Promise<{ data: GolfDocument | null; error: string | null }> {
  return observedSaveTextDocument(teamId, title, content, options);
}

async function updateDocumentImpl(
  documentId: string,
  updates: {
    title?: string;
    description?: string;
    category?: string;
    playerVisible?: boolean;
    folder?: string | null;
  }
): Promise<{ data: GolfDocument | null; error: string | null }> {
  if (anyObjectionableLanguage([updates.title, updates.description, updates.folder])) return { data: null, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: doc, error: docError } = await supabase
      .from('golf_documents')
      .select('team_id')
      .eq('id', documentId)
      .single();

    if (docError || !doc) return { data: null, error: 'Document not found' };

    // Coach-only, like delete and upload (Q-74): any team member used to pass,
    // so a player could retitle a document or flip its player visibility.
    const role = await resolveTeamRole(supabase, user.id, doc.team_id);
    if (role !== 'coach') return { data: null, error: 'Only a coach on this team can edit documents' };

    const updatePayload: {
      title?: string;
      description?: string;
      category?: string;
      is_public?: boolean;
      folder?: string | null;
    } = {};
    if (updates.title !== undefined) {
      const title = updates.title.trim();
      if (!title) return { data: null, error: 'Give the document a name' };
      updatePayload.title = title;
    }
    if (updates.description !== undefined) updatePayload.description = updates.description;
    if (updates.category !== undefined) updatePayload.category = updates.category;
    if (updates.playerVisible !== undefined) updatePayload.is_public = updates.playerVisible;
    if (updates.folder !== undefined) updatePayload.folder = updates.folder?.trim() || null;

    const { data, error } = await supabase
      .from('golf_documents')
      .update(updatePayload)
      .eq('id', documentId)
      .select()
      .single();

    if (error) throw error;

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { data: data as GolfDocument, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in updateDocument: ${describeError(error)}`,
      { action: 'documents.updateDocument', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedUpdateDocument = withAdminObserved(
  'updateDocument',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  updateDocumentImpl,
);

export async function updateDocument(
  documentId: string,
  updates: {
    title?: string;
    description?: string;
    category?: string;
    playerVisible?: boolean;
    folder?: string | null;
  }
): Promise<{ data: GolfDocument | null; error: string | null }> {
  return observedUpdateDocument(documentId, updates);
}

async function deleteDocumentImpl(documentId: string): Promise<{ success: boolean; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Unauthorized' };

    // Get document to find storage paths

    const { data: _document, error: fetchError } = await supabase
      .from('golf_documents')
      .select('file_url, team_id')
      .eq('id', documentId)
      .single();

    if (fetchError) throw fetchError;

    // Coach-only, scoped to the document's own team (Q-74). Any active team
    // member used to pass here, but row-level security only lets a coach
    // staffed on the team delete the row or its storage objects, so a player's
    // delete removed nothing and still reported success. Refuse up front, with
    // the reason, before anything is touched.
    const role = await resolveTeamRole(supabase, user.id, _document.team_id);
    if (role !== 'coach') {
      return { success: false, error: 'Only a coach on this team can delete documents' };
    }

    // Get all versions for cleanup. The cascade below removes the version rows
    // that name the files, so a failed read must stop the delete: carrying on
    // would orphan every file.
    const { data: versionsData, error: versionsError } = await supabase
      .from('golf_document_versions' as any)
      .select('storage_path')
      .eq('document_id', documentId);
    if (versionsError) throw versionsError;
    const versions = versionsData as unknown as Pick<DocumentVersionRow, 'storage_path'>[] | null;

    // Delete document (cascade will delete versions). Select the deleted row
    // back: a DELETE that matches no row (row-level security filtering it, or a
    // concurrent delete) returns error:null, which would read as success.
    //
    // The row goes FIRST. Storage used to be purged before this, so a delete
    // that then matched nothing (or failed) left a document that was still
    // listed with every one of its files gone, and its preview and download
    // broken. Now a refusal leaves the document whole.
    const { data: deleted, error: deleteError } = await supabase
      .from('golf_documents')
      .delete()
      .eq('id', documentId)
      .select('id');

    if (deleteError) throw deleteError;
    if (!deleted || deleted.length === 0) {
      return { success: false, error: 'Document not found or not permitted' };
    }

    // The document is gone, so remove its storage objects (all versions).
    if (versions && versions.length > 0) {
      const paths = versions.map(v => v.storage_path);
      const { error: removeError } = await supabase.storage.from('documents').remove(paths);
      observeStorageResult({
        error: removeError,
        operation: 'delete',
        feature: 'documents',
        action: 'delete_document_storage_objects',
        bucketClass: 'documents/document_version',
        accessDeniedOnOwnPath: true,
      });
      if (removeError) {
        // The delete itself succeeded; the files are unreachable orphans. Record
        // it rather than fail an action whose row is already gone.
        await logServerError(
          `deleteDocument storage purge failed (${paths.length} orphaned object(s)) for document ${documentId}: ${describeError(removeError)}`,
          { action: 'documents.deleteDocument', featureArea: 'documents' },
        );
      }
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in deleteDocument: ${describeError(error)}`,
      { action: 'documents.deleteDocument', featureArea: 'documents' }
    );
    return { success: false, error: handleError(error) };
  }
}

const observedDeleteDocument = withAdminObserved(
  'deleteDocument',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  deleteDocumentImpl,
);

export async function deleteDocument(documentId: string): Promise<{ success: boolean; error: string | null }> {
  return observedDeleteDocument(documentId);
}

export type DocumentPostsResult = { success: boolean; data?: { posts: Array<{ id: string; title: string }> }; error?: string };

/**
 * The announcements a document is attached to, for the question that precedes deleting it: the delete takes the file out
 * of every one of them. Coach-only, as the delete is; a failed read is a failure, never "attached to nothing".
 */
async function getDocumentPostsImpl(documentId: string): Promise<DocumentPostsResult> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Unauthorized' };

    const { data: doc, error: docError } = await supabase.from('golf_documents').select('team_id').eq('id', documentId).single();
    if (docError) throw docError;
    if ((await resolveTeamRole(supabase, user.id, doc.team_id)) !== 'coach') {
      return { success: false, error: 'Only a coach on this team can see where a document is attached' };
    }

    const { data, error } = await supabase.from('golf_announcement_documents').select('golf_announcements(id, title)').eq('document_id', documentId);
    if (error) throw error;
    const posts = (data ?? []).flatMap((row) => (row.golf_announcements ? [{ id: row.golf_announcements.id, title: row.golf_announcements.title }] : []));
    return { success: true, data: { posts } };
  } catch (error) {
    await logServerError(`Unexpected error in getDocumentPosts: ${describeError(error)}`, { action: 'documents.getDocumentPosts', featureArea: 'documents' });
    return { success: false, error: handleError(error) };
  }
}

const observedGetDocumentPosts = withAdminObserved(
  'getDocumentPosts',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  getDocumentPostsImpl,
);

export async function getDocumentPosts(documentId: string): Promise<DocumentPostsResult> {
  return observedGetDocumentPosts(documentId);
}

// ============================================
// VERSION MANAGEMENT
// ============================================

type DocumentsClient = Awaited<ReturnType<typeof createClient>>;

/** An object in this team's own documents folder: `golf-documents/{team}/{name}`, and nothing deeper or above it. */
function isTeamDocumentPath(storagePath: string, teamId: string): boolean {
  const prefix = `golf-documents/${teamId}/`;
  const name = storagePath.startsWith(prefix) ? storagePath.slice(prefix.length) : '';
  return !!name && !name.includes('/') && !name.includes('..');
}

/** Records a file already in Storage as the document's next version, and points the document at it. */
async function addDocumentVersion(
  supabase: DocumentsClient,
  v: { documentId: string; versionNumber: number; file: { name: string; size: number; mimeType: string }; storagePath: string; changeNotes: string | null; userId: string },
): Promise<DocumentVersion & { file_url: string; file_size: number }> {
  const { data: urlData } = supabase.storage.from('documents').getPublicUrl(v.storagePath);
  // file_url is NOT NULL in golf_document_versions, so it must be supplied here (omitting it throws a not-null
  // violation). Derive it the same way createGolfDocument does, from the storage path.
  const { data: version, error: versionError } = await supabase
    .from('golf_document_versions' as any)
    .insert({
      document_id: v.documentId,
      version_number: v.versionNumber,
      file_url: urlData.publicUrl,
      file_name: v.file.name,
      file_size: v.file.size,
      mime_type: v.file.mimeType,
      storage_path: v.storagePath,
      change_notes: v.changeNotes,
      uploaded_by: v.userId,
    })
    // '*' only — see resolveUploaders() above for why an `uploader:uploaded_by(...)`
    // embed on this table always throws (uploaded_by has no FK), and the
    // caller never reads .uploader off the returned version anyway.
    .select('*')
    .single();
  if (versionError) throw versionError;

  const { error: updateError } = await supabase
    .from('golf_documents')
    .update({
      file_url: urlData.publicUrl,
      file_type: v.file.mimeType,
      file_size: v.file.size,
      version_count: v.versionNumber,
    })
    .eq('id', v.documentId);
  if (updateError) throw updateError;

  return { ...(version as unknown as DocumentVersion), file_url: urlData.publicUrl, file_size: v.file.size };
}

async function uploadNewVersionImpl(
  documentId: string,
  file: File,
  _teamId?: string,  // Not used, kept for backwards compatibility
  _coachId?: string, // Not used, uses authenticated user
  changeNotes?: string
): Promise<{ success: boolean; version?: DocumentVersion & { file_url?: string }; error?: string }> {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Not authenticated');

    // Get current document
    const { data: document, error: docError } = await supabase
      .from('golf_documents')
      .select('team_id, version_count')
      .eq('id', documentId)
      .single();

    if (docError) throw docError;

    // The storage path is derived from the document's own team (good), but
    // authentication was the only gate on WHO could push a version — so any
    // player on the team, or any signed-in user RLS happened to let read the
    // row, could add a version and change what the document resolves to.
    // Coach-only, scoped to the document's team, same as saveTextDocument.
    const role = await resolveTeamRole(supabase, user.id, document.team_id);
    if (role !== 'coach') {
      return { success: false, error: 'Only a coach on this team can upload a new version' };
    }

    const newVersionNumber = (document.version_count || 1) + 1;

    // Upload new file
    const fileExt = file.name.split('.').pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const storagePath = `golf-documents/${document.team_id}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(storagePath, file, { contentType: resolveMimeType(file) });

    if (uploadError) throw uploadError;

    const version = await addDocumentVersion(supabase, {
      documentId,
      versionNumber: newVersionNumber,
      file: { name: file.name, size: file.size, mimeType: resolveMimeType(file) },
      storagePath,
      changeNotes: changeNotes || null,
      userId: user.id,
    });

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, version };
  } catch (error) {
    await logServerError(
      `Unexpected error in uploadNewVersion: ${describeError(error)}`,
      { action: 'documents.uploadNewVersion', featureArea: 'documents' }
    );
    return { success: false, error: handleError(error) };
  }
}

const observedUploadNewVersion = withAdminObserved(
  'uploadNewVersion',
  { sport: 'golf', feature: 'documents' },
  uploadNewVersionImpl,
);

export async function uploadNewVersion(
  documentId: string,
  file: File,
  _teamId?: string,  // Not used, kept for backwards compatibility
  _coachId?: string, // Not used, uses authenticated user
  changeNotes?: string
): Promise<{ success: boolean; version?: DocumentVersion & { file_url?: string }; error?: string }> {
  return observedUploadNewVersion(documentId, file, _teamId, _coachId, changeNotes);
}

/**
 * Replaces a document's file with one the browser already sent to Storage on a `prepareGolfDocumentUpload` ticket, so a
 * file over a server action's body limit can be replaced too. The document keeps its name, folder and who can open it.
 */
async function replaceGolfDocumentFileImpl(
  documentId: string,
  file: { name: string; type: string; size: number; storagePath: string },
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Not authenticated');

    const { data: document, error: docError } = await supabase
      .from('golf_documents')
      .select('team_id, version_count')
      .eq('id', documentId)
      .single();
    if (docError || !document) return { success: false, error: 'Document not found' };

    const role = await resolveTeamRole(supabase, user.id, document.team_id);
    if (role !== 'coach') return { success: false, error: 'Only a coach on this team can replace a document' };
    // The path comes back from the browser: it must still name an object in this document's own team's folder.
    if (!isTeamDocumentPath(file.storagePath, document.team_id)) {
      return { success: false, error: 'That file isn’t in this team’s documents' };
    }

    await addDocumentVersion(supabase, {
      documentId,
      versionNumber: (document.version_count || 1) + 1,
      file: { name: file.name, size: file.size, mimeType: resolveMimeType(file) },
      storagePath: file.storagePath,
      changeNotes: null,
      userId: user.id,
    });
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true };
  } catch (error) {
    await logServerError(`Unexpected error in replaceGolfDocumentFile: ${describeError(error)}`, {
      action: 'documents.replaceGolfDocumentFile',
      featureArea: 'documents',
    });
    return { success: false, error: handleError(error) };
  }
}

const observedReplaceGolfDocumentFile = withAdminObserved(
  'replaceGolfDocumentFile',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  replaceGolfDocumentFileImpl,
);

export async function replaceGolfDocumentFile(
  documentId: string,
  file: { name: string; type: string; size: number; storagePath: string },
): Promise<{ success: boolean; error?: string }> {
  return observedReplaceGolfDocumentFile(documentId, file);
}

async function getDocumentVersionsImpl(documentId: string): Promise<{ data: DocumentVersion[] | null; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: docCheck, error: docCheckError } = await supabase
      .from('golf_documents')
      .select('team_id, is_public')
      .eq('id', documentId)
      .single();

    if (docCheckError || !docCheck) return { data: null, error: 'Document not found' };

    // Same rule as getDocument: a player reads only a document shared with
    // players. Team membership alone let a player open the versions, preview
    // or text of a coach-only document by id.
    const role = await resolveTeamRole(supabase, user.id, docCheck.team_id);
    if (role === 'none' || (role !== 'coach' && docCheck.is_public !== true)) {
      return { data: null, error: 'Not authorized to access this document' };
    }

    const { data: rawData, error } = await supabase
      .from('golf_document_versions' as any)
      .select('*')
      .eq('document_id', documentId)
      .order('version_number', { ascending: false });

    if (error) throw error;

    // Cast to proper type
    const versionsData = readableVersions(role, (rawData as unknown as DocumentVersionRow[] | null) ?? []);

    const uploaderMap = await resolveUploaders(supabase, versionsData.map((v) => v.uploaded_by));

    // Add file_url + resolved uploader to each version
    const versionsWithUrls = versionsData.map(version => {
      const { data: urlData } = supabase.storage
        .from('documents')
        .getPublicUrl(version.storage_path);
      const resolved = version.uploaded_by ? uploaderMap.get(version.uploaded_by) : undefined;
      return {
        ...version,
        file_url: urlData.publicUrl,
        uploader: resolved
          ? { id: version.uploaded_by!, full_name: resolved.full_name || '' }
          : undefined,
      };
    });

    return { data: versionsWithUrls as DocumentVersion[], error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in getDocumentVersions: ${describeError(error)}`,
      { action: 'documents.getDocumentVersions', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedGetDocumentVersions = withAdminObserved(
  'getDocumentVersions',
  { sport: 'golf', feature: 'documents' },
  getDocumentVersionsImpl,
);

export async function getDocumentVersions(documentId: string): Promise<{ data: DocumentVersion[] | null; error: string | null }> {
  return observedGetDocumentVersions(documentId);
}

async function revertToVersionImpl(
  documentId: string,
  versionId: string,
   
  _coachId?: string  // Not used, uses authenticated user
): Promise<{ success: boolean; error: string | null }> {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Not authenticated');

    // Coach-only, checked before anything is read or written. This action had
    // no team check at all: signed-in was the only gate, and RLS was the only
    // thing between any account and another team's document history.
    const { data: target, error: targetError } = await supabase
      .from('golf_documents')
      .select('team_id')
      .eq('id', documentId)
      .single();
    if (targetError || !target) return { success: false, error: 'Document not found' };
    const role = await resolveTeamRole(supabase, user.id, target.team_id);
    if (role !== 'coach') return { success: false, error: 'Only a coach on this team can restore a version' };

    // Get the version to revert to by ID
    const { data: versionData, error: versionError } = await supabase
      .from('golf_document_versions' as any)
      .select('*')
      .eq('document_id', documentId)
      .eq('id', versionId)
      .single();

    if (versionError) throw versionError;
    const version = versionData as unknown as DocumentVersionRow;

    // Get current document version number
    const { data: document, error: docError } = await supabase
      .from('golf_documents')
      .select('version_count, team_id')
      .eq('id', documentId)
      .single();

    if (docError) throw docError;

    const newVersionNumber = (document.version_count || 1) + 1;

    // Get public URL for the old version file
    const { data: urlData } = supabase.storage
      .from('documents')
      .getPublicUrl(version.storage_path);

    // Create new version record (revert is a new version). file_url is NOT NULL
    // in golf_document_versions, so it must be supplied here (omitting it throws
    // a not-null violation). Reuse the public URL derived from the reverted
    // version's storage path.
    const { error: newVersionError } = await supabase
      .from('golf_document_versions' as any)
      .insert({
        document_id: documentId,
        version_number: newVersionNumber,
        file_url: urlData.publicUrl,
        file_name: version.file_name,
        file_size: version.file_size,
        mime_type: version.mime_type,
        storage_path: version.storage_path,
        change_notes: `Reverted to version ${version.version_number}`,
        uploaded_by: user.id,
      });

    if (newVersionError) throw newVersionError;

    // Update main document
    const { error: updateError } = await supabase
      .from('golf_documents')
      .update({
        file_url: urlData.publicUrl,
        file_type: version.mime_type,
        file_size: version.file_size,
        version_count: newVersionNumber,
      })
      .eq('id', documentId);

    if (updateError) throw updateError;

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in revertToVersion: ${describeError(error)}`,
      { action: 'documents.revertToVersion', featureArea: 'documents' }
    );
    return { success: false, error: handleError(error) };
  }
}

const observedRevertToVersion = withAdminObserved(
  'revertToVersion',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  revertToVersionImpl,
);

export async function revertToVersion(
  documentId: string,
  versionId: string,
   
  _coachId?: string  // Not used, uses authenticated user
): Promise<{ success: boolean; error: string | null }> {
  return observedRevertToVersion(documentId, versionId, _coachId);
}

async function compareVersionsImpl(
  documentId: string,
  version1: number,
  version2: number
): Promise<{ data: VersionComparison | null; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: docCheck, error: docCheckError } = await supabase
      .from('golf_documents')
      .select('team_id, is_public')
      .eq('id', documentId)
      .single();

    if (docCheckError || !docCheck) return { data: null, error: 'Document not found' };

    // Same rule as getDocument: a player reads only a document shared with
    // players. Team membership alone let a player open the versions, preview
    // or text of a coach-only document by id.
    const role = await resolveTeamRole(supabase, user.id, docCheck.team_id);
    if (role === 'none' || (role !== 'coach' && docCheck.is_public !== true)) {
      return { data: null, error: 'Not authorized to access this document' };
    }
    if (role !== 'coach') return { data: null, error: 'Only a coach on this team can compare versions' };

    const { data: versionsData, error } = await supabase
      .from('golf_document_versions' as any)
      .select('*') // no uploader embed: uploaded_by has no foreign key (F-52, resolveUploaders)
      .eq('document_id', documentId)
      .in('version_number', [version1, version2]);

    if (error) throw error;
    const rawVersions = versionsData as unknown as DocumentVersionRow[] | null;
    const uploaders = await resolveUploaders(supabase, (rawVersions ?? []).map((v) => v.uploaded_by));
    const versions = rawVersions?.map((v) => ({ ...v, uploader: v.uploaded_by ? uploaders.get(v.uploaded_by) : undefined })) ?? null;
    if (!versions || versions.length !== 2) {
      throw new Error('Could not find both versions');
    }

    const v1 = versions.find(v => v.version_number === version1) as unknown as DocumentVersion;
    const v2 = versions.find(v => v.version_number === version2) as unknown as DocumentVersion;

    const date1 = new Date(v1.created_at);
    const date2 = new Date(v2.created_at);
    const daysBetween = Math.abs(Math.ceil((date2.getTime() - date1.getTime()) / (1000 * 60 * 60 * 24)));

    return {
      data: {
        version1: v1,
        version2: v2,
        sizeDiff: v2.file_size - v1.file_size,
        daysBetween,
      },
      error: null,
    };
  } catch (error) {
    await logServerError(
      `Unexpected error in compareVersions: ${describeError(error)}`,
      { action: 'documents.compareVersions', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedCompareVersions = withAdminObserved(
  'compareVersions',
  { sport: 'golf', feature: 'documents' },
  compareVersionsImpl,
);

export async function compareVersions(
  documentId: string,
  version1: number,
  version2: number
): Promise<{ data: VersionComparison | null; error: string | null }> {
  return observedCompareVersions(documentId, version1, version2);
}

// ============================================
// PREVIEW URL GENERATION
// ============================================

async function getPreviewUrlImpl(
  documentId: string,
  versionNumber?: number
): Promise<{ data: { url: string; mimeType: string } | null; error: string | null; noContent?: boolean }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: docCheck, error: docCheckError } = await supabase
      .from('golf_documents')
      .select('team_id, is_public, file_url')
      .eq('id', documentId)
      .single();

    if (docCheckError || !docCheck) return { data: null, error: 'Document not found' };

    // Same rule as getDocument: a player reads only a document shared with
    // players. Team membership alone let a player open the versions, preview
    // or text of a coach-only document by id.
    const role = await resolveTeamRole(supabase, user.id, docCheck.team_id);
    if (role === 'none' || (role !== 'coach' && docCheck.is_public !== true)) {
      return { data: null, error: 'Not authorized to access this document' };
    }

    // A practice-plan row has no file to sign (N-10 shim): the honest empty state, with no version read, no signing and no
    // error logged. Without this a version number made `.single()` throw on the missing version row.
    if (hasNoFile(docCheck)) return { data: null, error: null, noContent: true };

    // Anyone but a coach gets the current file, whatever version is asked for (HUB-C30).
    const asked = role === 'coach' ? versionNumber : undefined;
    if (asked) {
      // Get specific version
      const { data: versionData, error } = await supabase
        .from('golf_document_versions' as any)
        .select('storage_path, mime_type')
        .eq('document_id', documentId)
        .eq('version_number', asked)
        .single();

      if (error) throw error;
      const version = versionData as unknown as Pick<DocumentVersionRow, 'storage_path' | 'mime_type'>;

      // Generate signed URL for preview (expires in 1 hour)
      const { data: signedUrl, error: signError } = await supabase.storage
        .from('documents')
        .createSignedUrl(version.storage_path, 3600);

      if (signError) throw signError;

      return { data: { url: signedUrl.signedUrl, mimeType: version.mime_type }, error: null };
    } else {
      // Get latest version's storage_path — `documents` bucket is private,
      // so we always issue a short-lived signed URL instead of returning the
      // stored file_url (which was a public URL pre-LIVE-29).
      // maybeSingle() (not single()) — zero rows is an expected, non-error
      // outcome for documents inserted without a version row (seed/legacy
      // data, or a version-insert that silently failed at upload; see
      // createGolfDocument), NOT a query failure worth logging as one.
      const { data: latestVersion, error: versionLookupError } = await supabase
        .from('golf_document_versions' as any)
        .select('storage_path, mime_type')
        .eq('document_id', documentId)
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (versionLookupError) throw versionLookupError;

      if (!latestVersion) {
        // #1259 — before giving up, derive the object path from the persisted
        // file_url. Documents created before version rows existed (and the
        // seeded set: 4 of 5 golf documents have no version row) otherwise have
        // no signable path at all, so their attachments 404 forever.
        //
        // file_url was written with getPublicUrl() against a PRIVATE bucket, so
        // it is a dead `/object/public/documents/<path>` link. The path segment
        // is still correct — only the endpoint is wrong — so we can recover it
        // and sign properly.
        const { data: legacyDoc } = await supabase
          .from('golf_documents')
          .select('file_url, file_type')
          .eq('id', documentId)
          .maybeSingle();

        const legacyPath = legacyDoc?.file_url
          ? deriveStoragePathFromPublicUrl(legacyDoc.file_url)
          : null;

        if (legacyPath) {
          const { data: legacySigned, error: legacySignError } = await supabase.storage
            .from('documents')
            .createSignedUrl(legacyPath, 3600);

          if (!legacySignError && legacySigned?.signedUrl) {
            return {
              data: {
                url: legacySigned.signedUrl,
                mimeType: legacyDoc?.file_type || 'application/octet-stream',
              },
              error: null,
            };
          }
        }

        // Genuinely nothing to preview — not a technical failure. Let the
        // caller render an honest empty state instead of a scary generic
        // "Preview unavailable" error.
        return { data: null, error: null, noContent: true };
      }
      const version = latestVersion as unknown as Pick<DocumentVersionRow, 'storage_path' | 'mime_type'>;

      const { data: signedUrl, error: signError } = await supabase.storage
        .from('documents')
        .createSignedUrl(version.storage_path, 3600);

      if (signError) throw signError;

      return {
        data: {
          url: signedUrl.signedUrl,
          mimeType: version.mime_type || 'application/octet-stream',
        },
        error: null,
      };
    }
  } catch (error) {
    await logServerError(
      `Unexpected error in getPreviewUrl: ${describeError(error)}`,
      { action: 'documents.getPreviewUrl', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedGetPreviewUrl = withAdminObserved(
  'getPreviewUrl',
  { sport: 'golf', feature: 'documents' },
  getPreviewUrlImpl,
);

export async function getPreviewUrl(
  documentId: string,
  versionNumber?: number
): Promise<{ data: { url: string; mimeType: string } | null; error: string | null; noContent?: boolean }> {
  return observedGetPreviewUrl(documentId, versionNumber);
}

// ============================================
// EXPORT ALIASES for backwards compatibility
// ============================================

/**
 * Upload a file to storage (separate from creating the document record)
 * Returns { success, file_url, error }
 */
async function uploadGolfDocumentImpl(
  file: File,
  teamId: string
): Promise<{ success: boolean; file_url?: string; storage_path?: string; error?: string }> {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Not authenticated');

    // Coach-only, scoped to the caller-supplied team (Q-74). `teamId` goes
    // straight into the storage path and signed-in was the only gate, so the
    // storage policy was the only thing standing between any user and another
    // team's folder. Check the role before the storage write, as
    // uploadNewVersion does.
    const role = await resolveTeamRole(supabase, user.id, teamId);
    if (role !== 'coach') {
      return { success: false, error: 'Only a coach on this team can upload documents' };
    }

    // Upload file to storage
    const fileExt = file.name.split('.').pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const storagePath = `golf-documents/${teamId}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(storagePath, file, { contentType: resolveMimeType(file) });

    if (uploadError) throw uploadError;

    // Get public URL
    const { data: urlData } = supabase.storage
      .from('documents')
      .getPublicUrl(storagePath);

    // Return the real storage_path verbatim so createGolfDocument can persist it
    // exactly. Reconstructing it from the public URL drops the 'golf-documents/'
    // bucket-prefix segment, which then breaks createSignedUrl on preview/download.
    return { success: true, file_url: urlData.publicUrl, storage_path: storagePath };
  } catch (error) {
    await logServerError(
      `Unexpected error in uploadGolfDocument: ${describeError(error)}`,
      { action: 'documents.uploadGolfDocument', featureArea: 'documents' }
    );
    return { success: false, error: handleError(error) };
  }
}

const observedUploadGolfDocument = withAdminObserved(
  'uploadGolfDocument',
  { sport: 'golf', feature: 'documents' },
  uploadGolfDocumentImpl,
);

export async function uploadGolfDocument(
  file: File,
  teamId: string
): Promise<{ success: boolean; file_url?: string; storage_path?: string; error?: string }> {
  return observedUploadGolfDocument(file, teamId);
}

/** The `documents` bucket's file_size_limit (26214400, read from production 2026-10-17). */
const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

/**
 * Where to send a team document's bytes (UP-1). A server action carries its arguments in one request body, which
 * Vercel caps near 4.5 MB, so a large file goes straight to Storage on a signed URL instead: this checks the caller
 * coaches the team, builds the object path on the server (`golf-documents/{teamId}/{uuid}.{ext}`, as
 * uploadGolfDocument does), and signs that one path. The page PUTs the file to `signedUrl`, then records it with
 * createGolfDocument, passing back `storagePath` and `fileUrl`. The bucket still enforces its own type and size rules
 * on the transfer.
 */
export interface GolfDocumentUploadTicket {
  signedUrl: string;
  storagePath: string;
  fileUrl: string;
  contentType: string;
}

async function prepareGolfDocumentUploadImpl(
  teamId: string,
  meta: { fileName: string; fileType: string; fileSize: number },
): Promise<{ success: boolean; data?: GolfDocumentUploadTicket; error?: string; refused?: 'size' | 'type' }> {
  // The team id goes into the object path, so it is a UUID or nothing.
  if (!isUuid(teamId)) return { success: false, error: 'Team id required' };
  if (!meta || !(meta.fileSize > 0) || !meta.fileName) return { success: false, error: 'Choose a file to upload' };
  if (meta.fileSize > DOCUMENT_MAX_BYTES) return { success: false, refused: 'size', error: 'File is too large (max 25 MB)' };
  // No type from the browser and none its extension implies: the bucket would refuse it, so say so before signing.
  const contentType = resolveMimeType({ name: meta.fileName, type: meta.fileType ?? '' });
  if (!contentType) return { success: false, refused: 'type', error: 'That type of file can’t be shared' };
  try {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('Not authenticated');
    // Coach-only, scoped to the caller-supplied team (Q-74), before anything is signed.
    const role = await resolveTeamRole(supabase, user.id, teamId);
    if (role !== 'coach') return { success: false, error: 'Only a coach on this team can upload documents' };

    const ext = (meta.fileName.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const storagePath = `golf-documents/${teamId}/${crypto.randomUUID()}${ext ? `.${ext}` : ''}`;
    const { data: signed, error: signError } = await supabase.storage.from('documents').createSignedUploadUrl(storagePath);
    observeStorageResult({
      error: signError,
      operation: 'upload',
      feature: 'documents',
      action: 'sign_golf_document_upload',
      bucketClass: 'documents/golf_document',
      accessDeniedOnOwnPath: true,
    });
    if (signError || !signed?.signedUrl) {
      await logServerError(`prepareGolfDocumentUpload sign failed: ${signError?.message ?? 'no url'}`, {
        action: 'documents.prepareGolfDocumentUpload',
        featureArea: 'documents',
      });
      return { success: false, error: "Couldn't start the upload. Try again." };
    }
    const { data: urlData } = supabase.storage.from('documents').getPublicUrl(storagePath);
    return {
      success: true,
      data: {
        signedUrl: signed.signedUrl,
        storagePath,
        fileUrl: urlData.publicUrl,
        contentType,
      },
    };
  } catch (error) {
    await logServerError(`Unexpected error in prepareGolfDocumentUpload: ${describeError(error)}`, {
      action: 'documents.prepareGolfDocumentUpload',
      featureArea: 'documents',
    });
    return { success: false, error: handleError(error) };
  }
}

const observedPrepareGolfDocumentUpload = withAdminObserved(
  'prepareGolfDocumentUpload',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  prepareGolfDocumentUploadImpl,
);

export async function prepareGolfDocumentUpload(
  teamId: string,
  meta: { fileName: string; fileType: string; fileSize: number },
): Promise<{ success: boolean; data?: GolfDocumentUploadTicket; error?: string; refused?: 'size' | 'type' }> {
  return observedPrepareGolfDocumentUpload(teamId, meta);
}

/**
 * Create a document record (after file has been uploaded)
 * Returns { success, data, error }
 */
async function createGolfDocumentImpl(data: {
  team_id: string;
  title: string;
  description?: string;
  file_url: string;
  file_type: string;
  file_size: number;
  category?: string;
  player_visible: boolean;
  /** Ignored — the row's uploaded_by is always the authenticated user. Kept
   *  optional for legacy callers that still pass it. */
  uploaded_by?: string;
  folder?: string;
  // Real storage object path (e.g. 'golf-documents/{teamId}/{fileName}') returned
  // by uploadGolfDocument. Persisted verbatim so preview/download can sign it.
  storage_path?: string;
}): Promise<{ success: boolean; data?: GolfDocument; error?: string }> {
  if (anyObjectionableLanguage([data.title, data.description, data.folder])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    // Get authenticated user ID (uploaded_by now references auth.users)
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Not authenticated');

    // Authentication was the ONLY gate here: `data.team_id` came from the
    // client and was written straight onto the row, so any signed-in user
    // could create a document record under any team they could name. RLS was
    // the sole backstop. Use the same rule saveTextDocument already applies —
    // a coach STAFFED on this team, not merely a member of it — since the
    // whole documents surface is coach-managed.
    const role = await resolveTeamRole(supabase, user.id, data.team_id);
    if (role !== 'coach') {
      return { success: false, error: 'Only a coach on this team can add documents' };
    }

    // The object path comes back from the browser (uploadGolfDocument and prepareGolfDocumentUpload both build it on
    // the server, as `golf-documents/{team}/{name}`): it must still name an object in this team's own folder, so a
    // coach staffed on two teams can't attach one team's file to the other's documents (UP-1 review).
    // Checked on every call: without storage_path the path comes from the client's file_url, which must name this
    // team's folder just the same.
    const storagePath = data.storage_path ?? deriveStoragePathFromPublicUrl(data.file_url);
    if (!isTeamDocumentPath(storagePath, data.team_id)) {
      return { success: false, error: 'That file isn’t in this team’s documents' };
    }

    // Create document record
    const { data: document, error: insertError } = await supabase
      .from('golf_documents')
      .insert({
        team_id: data.team_id,
        title: data.title,
        description: data.description || null,
        file_url: data.file_url,
        file_type: data.file_type,
        file_size: data.file_size,
        category: data.category || 'other',
        is_public: data.player_visible,
        uploaded_by: user.id,
        version_count: 1,
        folder: data.folder || null,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // Resolve the storage object path for the version record. Prefer the real
    // path passed from uploadGolfDocument. Only fall back to deriving it from the
    // public URL when absent — and derive it correctly by taking everything after
    // the bucket name ('documents'), which preserves the 'golf-documents/' prefix.
    // The old `slice(-2)` dropped that prefix, so createSignedUrl(storage_path)
    // later resolved to a non-existent object and preview/download silently failed.
    // Create initial version record
    const { error: versionError } = await supabase
      .from('golf_document_versions' as any)
      .insert({
        document_id: document.id,
        version_number: 1,
        file_url: data.file_url,
        file_name: data.title,
        file_size: data.file_size,
        mime_type: data.file_type,
        storage_path: storagePath,
        change_notes: 'Initial upload',
        uploaded_by: user.id,
      });

    if (versionError) {
      // The version row is what preview, download and delete read the file's path from, so a document without one is a
      // file nobody can open (team-hub-28). Undo the upload and say so: the row first, then the file, and the file only
      // once the row is really gone.
      const { data: undone, error: undoError } = await supabase.from('golf_documents').delete().eq('id', document.id).select('id');
      const rowGone = !undoError && (undone?.length ?? 0) > 0;
      const { error: removeError } = rowGone ? await supabase.storage.from('documents').remove([storagePath]) : { error: null };
      await logServerError(
        `createGolfDocument version record failed for document ${document.id}: ${describeError(versionError)}` +
          (rowGone ? '' : `; its row was not removed: ${undoError ? describeError(undoError) : 'no row matched'}`) +
          (removeError ? `; its file was not removed: ${describeError(removeError)}` : ''),
        { action: 'documents.createGolfDocument', featureArea: 'documents' },
      );
      return { success: false, error: 'That file didn’t save. Try again.' };
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, data: document as GolfDocument };
  } catch (error) {
    await logServerError(
      `Unexpected error in createGolfDocument: ${describeError(error)}`,
      { action: 'documents.createGolfDocument', featureArea: 'documents' }
    );
    return { success: false, error: handleError(error) };
  }
}

const observedCreateGolfDocument = withAdminObserved(
  'createGolfDocument',
  { demoSafe: true, sport: 'golf', feature: 'documents' },
  createGolfDocumentImpl,
);

export async function createGolfDocument(data: {
  team_id: string;
  title: string;
  description?: string;
  file_url: string;
  file_type: string;
  file_size: number;
  category?: string;
  player_visible: boolean;
  /** Ignored — the row's uploaded_by is always the authenticated user. Kept
   *  optional for legacy callers that still pass it. */
  uploaded_by?: string;
  folder?: string;
  // Real storage object path (e.g. 'golf-documents/{teamId}/{fileName}') returned
  // by uploadGolfDocument. Persisted verbatim so preview/download can sign it.
  storage_path?: string;
}): Promise<{ success: boolean; data?: GolfDocument; error?: string }> {
  return observedCreateGolfDocument(data);
}

/**
 * Delete a document and all its versions
 */
async function deleteGolfDocumentImpl(
  documentId: string,
   
  _filePath?: string
): Promise<{ success: boolean; error?: string }> {
  const result = await deleteDocumentImpl(documentId);
  return { success: result.success, error: result.error || undefined };
}

const observedDeleteGolfDocument = withAdminObserved(
  'deleteGolfDocument',
  { sport: 'golf', feature: 'documents' },
  deleteGolfDocumentImpl,
);

export async function deleteGolfDocument(
  documentId: string,
   
  _filePath?: string
): Promise<{ success: boolean; error?: string }> {
  return observedDeleteGolfDocument(documentId, _filePath);
}

/**
 * Update a document's metadata
 */
async function updateGolfDocumentImpl(data: {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  player_visible?: boolean;
  folder?: string | null;
}): Promise<{ success: boolean; data?: GolfDocument; error?: string }> {
  const result = await updateDocumentImpl(data.id, {
    title: data.title,
    description: data.description,
    category: data.category,
    playerVisible: data.player_visible,
    folder: data.folder,
  });
  return {
    success: !result.error,
    data: result.data || undefined,
    error: result.error || undefined
  };
}

const observedUpdateGolfDocument = withAdminObserved(
  'updateGolfDocument',
  { sport: 'golf', feature: 'documents' },
  updateGolfDocumentImpl,
);

export async function updateGolfDocument(data: {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  player_visible?: boolean;
  folder?: string | null;
}): Promise<{ success: boolean; data?: GolfDocument; error?: string }> {
  return observedUpdateGolfDocument(data);
}

/**
 * Get version history for a document
 * Returns { success, versions, error }
 */
async function getVersionHistoryImpl(
  documentId: string
): Promise<{ success: boolean; versions?: DocumentVersion[]; error?: string }> {
  const result = await getDocumentVersionsImpl(documentId);
  if (result.error) {
    return { success: false, error: result.error };
  }
  return { success: true, versions: result.data || [] };
}

const observedGetVersionHistory = withAdminObserved(
  'getVersionHistory',
  { sport: 'golf', feature: 'documents' },
  getVersionHistoryImpl,
);

export async function getVersionHistory(
  documentId: string
): Promise<{ success: boolean; versions?: DocumentVersion[]; error?: string }> {
  return observedGetVersionHistory(documentId);
}

// Delete a specific version
async function deleteVersionImpl(
  documentId: string,
  versionId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: doc, error: docAccessError } = await supabase
      .from('golf_documents')
      .select('team_id')
      .eq('id', documentId)
      .single();

    if (docAccessError || !doc) return { success: false, error: 'Document not found' };

    // Coach-only, like deleting the whole document (Q-74).
    const role = await resolveTeamRole(supabase, user.id, doc.team_id);
    if (role !== 'coach') return { success: false, error: 'Only a coach on this team can delete versions' };

    // Get the version to delete by ID
    const { data: versionData, error: fetchError } = await supabase
      .from('golf_document_versions' as any)
      .select('storage_path, version_number')
      .eq('document_id', documentId)
      .eq('id', versionId)
      .single();

    if (fetchError) throw fetchError;
    const version = versionData as unknown as Pick<DocumentVersionRow, 'storage_path' | 'version_number'>;

    // Get current document version
    const { data: document, error: docError } = await supabase
      .from('golf_documents')
      .select('version_count')
      .eq('id', documentId)
      .single();

    if (docError) throw docError;

    // Cannot delete current version
    if (document.version_count === version.version_number) {
      throw new Error('Cannot delete the current version');
    }

    // Delete from storage
    if (version.storage_path) {
      const { error: removeError } = await supabase.storage.from('documents').remove([version.storage_path]);
      observeStorageResult({
        error: removeError,
        operation: 'delete',
        feature: 'documents',
        action: 'delete_document_version_storage_object',
        bucketClass: 'documents/document_version',
        accessDeniedOnOwnPath: true,
      });
    }

    // Delete version record
    const { error: deleteError } = await supabase
      .from('golf_document_versions' as any)
      .delete()
      .eq('document_id', documentId)
      .eq('id', versionId);

    if (deleteError) throw deleteError;

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in deleteVersion: ${describeError(error)}`,
      { action: 'documents.deleteVersion', featureArea: 'documents' }
    );
    return { success: false, error: handleError(error) };
  }
}

const observedDeleteVersion = withAdminObserved(
  'deleteVersion',
  { sport: 'golf', feature: 'documents' },
  deleteVersionImpl,
);

export async function deleteVersion(
  documentId: string,
  versionId: string
): Promise<{ success: boolean; error: string | null }> {
  return observedDeleteVersion(documentId, versionId);
}

// Re-export type for backwards compatibility

async function getTextFileContentImpl(
  documentId: string,
  versionNumber?: number
): Promise<{ data: string | null; error: string | null }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: 'Unauthorized' };

    // Verify user has access to this document's team
    const { data: docCheck, error: docCheckError } = await supabase
      .from('golf_documents')
      .select('team_id, is_public, file_url')
      .eq('id', documentId)
      .single();

    if (docCheckError || !docCheck) return { data: null, error: 'Document not found' };

    // Same rule as getDocument: a player reads only a document shared with
    // players. Team membership alone let a player open the versions, preview
    // or text of a coach-only document by id.
    const role = await resolveTeamRole(supabase, user.id, docCheck.team_id);
    if (role === 'none' || (role !== 'coach' && docCheck.is_public !== true)) {
      return { data: null, error: 'Not authorized to access this document' };
    }
    if (hasNoFile(docCheck)) return { data: null, error: NOT_A_FILE };

    let storagePath: string;

    // Anyone but a coach gets the current file, whatever version is asked for (HUB-C30).
    const asked = role === 'coach' ? versionNumber : undefined;
    if (asked) {
      const { data: versionData, error } = await supabase
        .from('golf_document_versions' as any)
        .select('storage_path')
        .eq('document_id', documentId)
        .eq('version_number', asked)
        .single();

      if (error) throw error;
      const version = versionData as unknown as Pick<DocumentVersionRow, 'storage_path'>;
      storagePath = version.storage_path;
    } else {
      // Get latest version
      const { data: document, error } = await supabase
        .from('golf_documents')
        .select('version_count')
        .eq('id', documentId)
        .single();

      if (error) throw error;

      const { data: versionData, error: vError } = await supabase
        .from('golf_document_versions' as any)
        .select('storage_path')
        .eq('document_id', documentId)
        .eq('version_number', document.version_count)
        .single();

      if (vError) throw vError;
      const version = versionData as unknown as Pick<DocumentVersionRow, 'storage_path'>;
      storagePath = version.storage_path;
    }

    // Download file content
    const { data, error } = await supabase.storage
      .from('documents')
      .download(storagePath);

    if (error) throw error;

    const text = await data.text();
    return { data: text, error: null };
  } catch (error) {
    await logServerError(
      `Unexpected error in getTextFileContent: ${describeError(error)}`,
      { action: 'documents.getTextFileContent', featureArea: 'documents' }
    );
    return { data: null, error: handleError(error) };
  }
}

const observedGetTextFileContent = withAdminObserved(
  'getTextFileContent',
  { sport: 'golf', feature: 'documents' },
  getTextFileContentImpl,
);

export async function getTextFileContent(
  documentId: string,
  versionNumber?: number
): Promise<{ data: string | null; error: string | null }> {
  return observedGetTextFileContent(documentId, versionNumber);
}
