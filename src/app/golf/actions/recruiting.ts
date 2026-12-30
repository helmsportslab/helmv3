'use server';

/**
 * Server actions for the Recruiting HQ tab. golf_recruits stores coach-only
 * prospect records (high-school golfers a coach is tracking through the
 * recruiting funnel). RLS limits all access to the team's coach staff —
 * players can't see this table.
 */

import { anyObjectionableLanguage, hasObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { observeStorageResult } from '@/lib/observability/supabase/observe-storage';
import { EMAIL_PROBLEM, isStateCode, looksLikeEmail, looksLikePhone, PHONE_PROBLEM, RECRUIT_START_STAGE, STATE_PROBLEM } from '@/lib/golf/recruit-rules';
import type { Tables, TablesUpdate } from '@/lib/types/database';

export type RecruitStatus = 'recruiting' | 'watched' | 'offered' | 'committed';

const RECRUIT_STATUSES: ReadonlySet<string> = new Set<RecruitStatus>(['recruiting', 'watched', 'offered', 'committed']);

export interface Recruit {
  id: string;
  team_id: string;
  first_name: string;
  last_name: string | null;
  hs_class: number | null;
  email: string | null;
  phone: string | null;
  hometown: string | null;
  state: string | null;
  notes: string | null;
  status: RecruitStatus;
  created_at: string;
  updated_at: string;
}

export interface RecruitInput {
  first_name: string;
  last_name?: string | null;
  hs_class?: number | null;
  email?: string | null;
  phone?: string | null;
  hometown?: string | null;
  state?: string | null;
  notes?: string | null;
  status?: RecruitStatus;
  /**
   * The prospect's next step (Clubhouse P014-C1), in columns that exist only once
   * 20261008120000_golf_recruits_next_step.sql is applied. Written only when the caller passes them; the
   * Clubhouse sends them only after its column probe succeeds, so before the apply no write names them.
   */
  next_step_label?: string | null;
  next_step_date?: string | null;
}

interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  /**
   * Discriminated code for the known team-resolution failure branches, so
   * callers can render a dedicated UI (e.g. "No Team Assigned" + CTA) instead
   * of pattern-matching the free-text `error` string.
   */
  errorCode?: 'no_team' | 'no_coach';
}

const FIELD_LIMITS = {
  first_name: 120,
  last_name: 120,
  email: 254,
  phone: 40,
  hometown: 120,
  notes: 5000,
  next_step_label: 120,
} as const;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day written as YYYY-MM-DD ("2026-02-30" is not one). */
function isIsoDay(v: string): boolean {
  if (!ISO_DAY.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** The next-step fields for an insert or a patch: only the ones the caller passed, trimmed, blank as null. */
function nextStepFields(input: Partial<RecruitInput>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  if (input.next_step_label !== undefined) out.next_step_label = input.next_step_label?.trim() || null;
  if (input.next_step_date !== undefined) out.next_step_date = input.next_step_date?.trim() || null;
  return out;
}
const MIN_HS_CLASS = 2020;
const MAX_HS_CLASS = 2040;

function validateRecruitInput(input: Partial<RecruitInput>): string | null {
  // Every coach on the staff reads a prospect's row. Notes are checked by each caller: an edit's hold the old ones too.
  if (anyObjectionableLanguage([input.first_name, input.last_name, input.hometown, input.next_step_label])) return OBJECTIONABLE_LANGUAGE_MESSAGE;
  if (input.first_name !== undefined) {
    const trimmed = input.first_name.trim();
    if (!trimmed) return 'First name cannot be empty';
    if (trimmed.length > FIELD_LIMITS.first_name) return 'First name is too long';
  }
  if (input.last_name && input.last_name.trim().length > FIELD_LIMITS.last_name) {
    return 'Last name is too long';
  }
  if (input.email && input.email.trim().length > FIELD_LIMITS.email) {
    return 'Email is too long';
  }
  if (input.phone && input.phone.trim().length > FIELD_LIMITS.phone) {
    return 'Phone is too long';
  }
  if (input.hometown && input.hometown.trim().length > FIELD_LIMITS.hometown) {
    return 'Hometown is too long';
  }
  if (input.email?.trim() && !looksLikeEmail(input.email)) return EMAIL_PROBLEM;
  if (input.phone?.trim() && !looksLikePhone(input.phone)) return PHONE_PROBLEM;
  if (input.state?.trim() && !isStateCode(input.state)) return STATE_PROBLEM;
  if (input.notes && input.notes.length > FIELD_LIMITS.notes) {
    return `Notes are too long (max ${FIELD_LIMITS.notes} characters)`;
  }
  if (input.hs_class !== undefined && input.hs_class !== null) {
    if (input.hs_class < MIN_HS_CLASS || input.hs_class > MAX_HS_CLASS) {
      return `Class year must be between ${MIN_HS_CLASS} and ${MAX_HS_CLASS}`;
    }
  }
  if (input.next_step_label != null && typeof input.next_step_label !== 'string') return 'Next step must be text';
  if (input.next_step_label && input.next_step_label.trim().length > FIELD_LIMITS.next_step_label) {
    return 'Next step is too long';
  }
  if (input.next_step_date != null) {
    if (typeof input.next_step_date !== 'string') return 'Next step date must be a date';
    const day = input.next_step_date.trim();
    if (day && !isIsoDay(day)) return 'Next step date must be a real date (YYYY-MM-DD)';
  }
  return null;
}

/** A coach or team lookup that could not run: never "no team" or "no coach profile". */
const TEAM_UNCHECKED = 'Could not check your team. Try again.';

async function resolveCoachAndTeam(): Promise<
  | { ok: true; coachId: string; teamId: string; supabase: Awaited<ReturnType<typeof createClient>> }
  | { ok: false; error: string; errorCode?: 'no_team' | 'no_coach' }
> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not authenticated' };

  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();
  // A failed read is not "no coach profile": it is logged and the caller says the list didn't load (CH-14201).
  if (coachError) {
    await logServerError(`recruiting: the coach read failed: ${coachError.message}`, {
      action: 'recruiting.resolveCoachAndTeam',
      featureArea: 'recruiting',
      extra: { code: coachError.code },
    });
    return { ok: false, error: TEAM_UNCHECKED };
  }
  if (!coach || !coach.organization_id) {
    return { ok: false, error: 'Coach profile required', errorCode: 'no_coach' };
  }

  // Three ways, not a team id or null: a lookup that failed is not "no team" (CH-14306 is for a coach with none).
  // It carries no errorCode, so the page draws the list that didn't load (CH-14201) with Try again.
  const team = await resolveCoachActiveTeamForRequest(coach.organization_id, coach.id);
  if (team.status === 'failed') return { ok: false, error: TEAM_UNCHECKED };
  if (team.status === 'none') return { ok: false, error: 'No team found for coach', errorCode: 'no_team' };

  return { ok: true, coachId: coach.id, teamId: team.teamId, supabase };
}

/**
 * The column is plain text in the generated types. The table's CHECK holds it to the four statuses; a value outside
 * them reads as the starting status rather than reaching the page as an unknown one.
 */
function toRecruit(row: Tables<'golf_recruits'>): Recruit {
  return { ...row, status: RECRUIT_STATUSES.has(row.status) ? (row.status as RecruitStatus) : RECRUIT_START_STAGE };
}

async function getRecruitsImpl(): Promise<ActionResult<Recruit[]>> {
  try {
    const ctx = await resolveCoachAndTeam();
    if (!ctx.ok) return { success: false, error: ctx.error, errorCode: ctx.errorCode };

    const { data, error } = await ctx.supabase
      .from('golf_recruits')
      .select('*')
      .eq('team_id', ctx.teamId)
      .order('updated_at', { ascending: false });

    if (error) {
      await logServerError(`getRecruits failed: ${error.message}`, {
        action: 'recruiting.getRecruits',
        featureArea: 'recruiting',
        extra: { code: error.code },
      });
      return { success: false, error: 'Failed to load recruits' };
    }

    return { success: true, data: (data ?? []).map(toRecruit) };
  } catch (err) {
    await logServerError(`getRecruits error: ${describeError(err)}`, {
      action: 'recruiting.getRecruits',
      featureArea: 'recruiting',
    });
    return { success: false, error: 'Failed to load recruits' };
  }
}

const observedGetRecruits = withAdminObserved(
  'getRecruits',
  { sport: 'golf', feature: 'recruiting_prospect_tracking' },
  getRecruitsImpl,
);

export async function getRecruits(): Promise<ActionResult<Recruit[]>> {
  return observedGetRecruits();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** One name, however it was spaced or capitalised; an empty last name is no last name. */
const sameName = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/**
 * `opts.requestId` makes the create safe to repeat. The Clubhouse page makes one id per prospect being added (the
 * same name in the same Add) and keeps it across a Retry, and the row is inserted with that id as its primary key: a
 * repeat after a lost reply hits the key instead of adding the prospect twice, and the existing row is returned as
 * the answer, but only once it is read back as this coach's own, on this team, with this name. A repeat that
 * corrected another field brings the row up to date while nobody has edited it since. An id that belongs to anything
 * else is refused, never reported as saved. Without a requestId (the current page) the create behaves as it always has.
 */
async function createRecruitImpl(
  input: RecruitInput,
  opts?: { requestId?: string },
): Promise<ActionResult<{ id: string }>> {
  if (!input.first_name?.trim()) {
    return { success: false, error: 'First name is required' };
  }
  const validationError = validateRecruitInput(input) ?? (hasObjectionableLanguage(input.notes) ? OBJECTIONABLE_LANGUAGE_MESSAGE : null);
  if (validationError) return { success: false, error: validationError };
  const requestId = opts?.requestId;
  if (requestId !== undefined && !UUID_RE.test(requestId)) {
    return { success: false, error: 'Request id must be a UUID' };
  }

  try {
    const ctx = await resolveCoachAndTeam();
    if (!ctx.ok) return { success: false, error: ctx.error };

    const row = {
      ...(requestId ? { id: requestId } : {}),
      team_id: ctx.teamId,
      created_by: ctx.coachId,
      first_name: input.first_name.trim(),
      last_name: input.last_name?.trim() || null,
      hs_class: input.hs_class ?? null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      hometown: input.hometown?.trim() || null,
      state: input.state?.trim() || null,
      notes: input.notes?.trim() || null,
      status: input.status ?? RECRUIT_START_STAGE,
      ...nextStepFields(input),
    };

    const { data, error } = await ctx.supabase
      .from('golf_recruits')
      .insert(row)
      .select('id')
      .single();

    if (error && requestId && error.code === '23505') {
      // The id is taken. Saved only if it is this same prospect, added earlier by this coach on this team: RLS hides any
      // other team's row from this read, so a colliding id from elsewhere comes back empty and is refused.
      // A failed read falls through to the insert's own error below: the retry is
      // refused rather than guessed to be a duplicate.
      const { data: existing, error: existingError } = await ctx.supabase
        .from('golf_recruits')
        .select('id, team_id, created_by, first_name, last_name, created_at, updated_at')
        .eq('id', requestId)
        .maybeSingle();
      if (
        !existingError &&
        existing &&
        existing.team_id === ctx.teamId &&
        existing.created_by === ctx.coachId &&
        sameName(existing.first_name, row.first_name) &&
        sameName(existing.last_name, row.last_name)
      ) {
        // The page keeps one id per prospect being added, so a field corrected after the lost reply (an email, a
        // hometown, the name's capitals) comes back under the same id. Bring the stored row up to what was sent this
        // time, but only while nobody has changed it since it was added (`updated_at` is still its `created_at`, and
        // the update is conditional on it): an edit made in between, by this coach or another, stands.
        if (existing.updated_at && existing.updated_at === existing.created_at) {
          const { id: _id, team_id: _team, created_by: _by, ...fields } = row;
          const { data: fixed, error: fixError } = await ctx.supabase
            .from('golf_recruits')
            .update(fields)
            .eq('id', requestId)
            .eq('team_id', ctx.teamId)
            .eq('updated_at', existing.updated_at)
            .select('id');
          if (fixError) {
            await logServerError(`createRecruit repeat failed: ${fixError.message}`, {
              action: 'recruiting.createRecruit',
              featureArea: 'recruiting',
              extra: { code: fixError.code },
            });
            return { success: false, error: 'Failed to add recruit' };
          }
          // No row matched: it changed between the read and the write. Saying "added" would show fields that were not
          // saved, so this is a failure; the retry reads the row again and lets the newer edit stand.
          if (!fixed || fixed.length === 0) return { success: false, error: 'Failed to add recruit' };
        }
        revalidatePath('/golf/dashboard/recruiting');
        return { success: true, data: { id: existing.id } };
      }
    }

    if (error) {
      await logServerError(`createRecruit failed: ${error.message}`, {
        action: 'recruiting.createRecruit',
        featureArea: 'recruiting',
        extra: { code: error.code },
      });
      return { success: false, error: 'Failed to add recruit' };
    }

    revalidatePath('/golf/dashboard/recruiting');
    return { success: true, data: { id: data.id } };
  } catch (err) {
    await logServerError(`createRecruit error: ${describeError(err)}`, {
      action: 'recruiting.createRecruit',
      featureArea: 'recruiting',
    });
    return { success: false, error: 'Failed to add recruit' };
  }
}

const observedCreateRecruit = withAdminObserved(
  'createRecruit',
  { sport: 'golf', feature: 'recruiting_prospect_tracking' },
  createRecruitImpl,
);

export async function createRecruit(
  input: RecruitInput,
  opts?: { requestId?: string },
): Promise<ActionResult<{ id: string }>> {
  return observedCreateRecruit(input, opts);
}

/** What an edit stores: only the fields the caller passed, trimmed, blank as null. */
function recruitPatch(updates: Partial<RecruitInput>): TablesUpdate<'golf_recruits'> {
  const patch: TablesUpdate<'golf_recruits'> = {};
  if (updates.first_name !== undefined) patch.first_name = updates.first_name.trim();
  if (updates.last_name !== undefined) patch.last_name = updates.last_name?.trim() || null;
  if (updates.hs_class !== undefined) patch.hs_class = updates.hs_class ?? null;
  if (updates.email !== undefined) patch.email = updates.email?.trim() || null;
  if (updates.phone !== undefined) patch.phone = updates.phone?.trim() || null;
  if (updates.hometown !== undefined) patch.hometown = updates.hometown?.trim() || null;
  if (updates.state !== undefined) patch.state = updates.state?.trim() || null;
  if (updates.notes !== undefined) patch.notes = updates.notes?.trim() || null;
  if (updates.status !== undefined) patch.status = updates.status;
  return Object.assign(patch, nextStepFields(updates));
}

/** What `updateRecruit` answers when it was told what the fields held: the prospect as stored, and what clashed. */
export interface RecruitUpdateResult {
  recruit: Recruit;
  /** The fields somebody else changed since the form opened. Nothing was saved while there is one. */
  clash?: Array<keyof RecruitInput>;
}

/** One stored value, however it was spaced; blank is nothing. The state's capitals are not a change (the form capitalises it). */
function sameValue(key: string, a: unknown, b: unknown): boolean {
  const clean = (v: unknown) => {
    const t = typeof v === 'string' ? v.trim() : v;
    return (key === 'state' && typeof t === 'string' ? t.toUpperCase() : t) || null;
  };
  return clean(a) === clean(b);
}

/** The lines a save adds to the notes: a new note goes on top of the old ones, and the whole text is sent. */
function addedLines(notes: string, stored: string | null): string {
  const kept = new Set((stored ?? '').split('\n').map((line) => line.trim()));
  return notes.split('\n').filter((line) => !kept.has(line.trim())).join('\n');
}

/** Reads again this many times when the prospect keeps changing between the read and the write. */
const CLASH_READS = 3;

/**
 * A save from a form that has been open for a while: `was` is what each changed field held when it opened. A field that
 * holds something else now (and not already what is being saved, which is a repeat of a save that landed) was changed by
 * somebody else, so nothing is written and the fields are named. The write is conditional on the row not having moved
 * since it was read, so a change that lands in between is seen too.
 */
async function updateRecruitFrom(
  supabase: Awaited<ReturnType<typeof createClient>>,
  target: { id: string; teamId: string },
  patch: TablesUpdate<'golf_recruits'>,
  was: Partial<RecruitInput>,
): Promise<ActionResult<RecruitUpdateResult>> {
  const opened = recruitPatch(was) as Record<string, unknown>;
  const wanted = patch as Record<string, unknown>;
  for (let read = 0; read < CLASH_READS; read += 1) {
    const { data: row, error: readError } = await supabase
      .from('golf_recruits')
      .select('*')
      .eq('id', target.id)
      .eq('team_id', target.teamId)
      .maybeSingle();
    if (readError) {
      await logServerError(`updateRecruit read failed: ${readError.message}`, {
        action: 'recruiting.updateRecruit',
        featureArea: 'recruiting',
        extra: { code: readError.code, id: target.id },
      });
      return { success: false, error: 'Failed to update recruit' };
    }
    if (!row) return { success: false, error: 'Recruit not found' };

    const now = row as Record<string, unknown>;
    const clash = Object.keys(wanted).filter(
      (key) => key in opened && !sameValue(key, now[key], opened[key]) && !sameValue(key, now[key], wanted[key]),
    ) as Array<keyof RecruitInput>;
    if (clash.length) {
      return { success: false, error: 'This prospect changed since you opened them', data: { recruit: toRecruit(row), clash } };
    }

    const { data: updated, error } = await supabase
      .from('golf_recruits')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', target.id)
      .eq('team_id', target.teamId)
      .eq('updated_at', row.updated_at)
      .select('*');
    if (error) {
      await logServerError(`updateRecruit failed: ${error.message}`, {
        action: 'recruiting.updateRecruit',
        featureArea: 'recruiting',
        extra: { code: error.code, id: target.id },
      });
      return { success: false, error: 'Failed to update recruit' };
    }
    if (updated?.[0]) {
      revalidatePath('/golf/dashboard/recruiting');
      return { success: true, data: { recruit: toRecruit(updated[0]) } };
    }
    // No row matched: it moved between the read and the write. Read it again.
  }
  return { success: false, error: 'Failed to update recruit' };
}

/**
 * `opts.was` is what each field in `updates` held when the caller read the prospect. With it, a field somebody else has
 * changed since is reported in `data.clash` and nothing is written; without it (a stage picked:
 * one field the coach just chose) the update writes as it always has.
 */
async function updateRecruitImpl(
  id: string,
  updates: Partial<RecruitInput>,
  opts?: { was?: Partial<RecruitInput> },
): Promise<ActionResult<RecruitUpdateResult>> {
  if (!id) return { success: false, error: 'Recruit id required' };
  const validationError = validateRecruitInput(updates);
  if (validationError) return { success: false, error: validationError };

  try {
    const ctx = await resolveCoachAndTeam();
    if (!ctx.ok) return { success: false, error: ctx.error };

    // The language check reads only what this save adds to the notes, against the stored ones (never the caller's `was`),
    // so an old line it doesn't accept can't stop every note after it. Read only when the whole text trips it.
    if (updates.notes && hasObjectionableLanguage(updates.notes)) {
      const { data: stored, error: storedError } = await ctx.supabase
        .from('golf_recruits')
        .select('notes')
        .eq('id', id)
        .eq('team_id', ctx.teamId)
        .maybeSingle();
      if (storedError) {
        await logServerError(`updateRecruit notes read failed: ${storedError.message}`, {
          action: 'recruiting.updateRecruit',
          featureArea: 'recruiting',
          extra: { code: storedError.code, id },
        });
        return { success: false, error: 'Failed to update recruit' };
      }
      if (!stored) return { success: false, error: 'Recruit not found' };
      if (hasObjectionableLanguage(addedLines(updates.notes, stored.notes))) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
    }

    const patch = recruitPatch(updates);
    if (opts?.was) return await updateRecruitFrom(ctx.supabase, { id, teamId: ctx.teamId }, patch, opts.was);

    // `.select('id')`: an UPDATE that matches no row (a stale id, a recruit
    // already removed, another team's) is not an error, and used to be reported
    // as saved while nothing changed.
    const { data: updated, error } = await ctx.supabase
      .from('golf_recruits')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('team_id', ctx.teamId)
      .select('id');

    if (error) {
      await logServerError(`updateRecruit failed: ${error.message}`, {
        action: 'recruiting.updateRecruit',
        featureArea: 'recruiting',
        extra: { code: error.code, id },
      });
      return { success: false, error: 'Failed to update recruit' };
    }
    if (!Array.isArray(updated) || updated.length === 0) {
      return { success: false, error: 'Recruit not found' };
    }

    revalidatePath('/golf/dashboard/recruiting');
    return { success: true };
  } catch (err) {
    await logServerError(`updateRecruit error: ${describeError(err)}`, {
      action: 'recruiting.updateRecruit',
      featureArea: 'recruiting',
      extra: { id },
    });
    return { success: false, error: 'Failed to update recruit' };
  }
}

const observedUpdateRecruit = withAdminObserved(
  'updateRecruit',
  { sport: 'golf', feature: 'recruiting_prospect_tracking' },
  updateRecruitImpl,
);

export async function updateRecruit(
  id: string,
  updates: Partial<RecruitInput>,
  opts?: { was?: Partial<RecruitInput> },
): Promise<ActionResult<RecruitUpdateResult>> {
  return observedUpdateRecruit(id, updates, opts);
}

async function deleteRecruitImpl(id: string): Promise<ActionResult> {
  if (!id) return { success: false, error: 'Recruit id required' };

  try {
    const ctx = await resolveCoachAndTeam();
    if (!ctx.ok) return { success: false, error: ctx.error };

    // Collect the recruit's document storage paths BEFORE deleting. The FK
    // cascade removes golf_recruit_documents rows, but storage objects are not
    // cascaded — without this they'd orphan in the private recruit-documents
    // bucket.
    //
    // Scoped to this team like the delete below: the read used to filter on the
    // recruit id alone, so the storage purge could be pointed at a recruit that
    // was not this team's. A failed read stops the delete: carrying on would
    // remove the rows that name the files and orphan the files.
    const { data: docRows, error: docsError } = await ctx.supabase
      .from('golf_recruit_documents')
      .select('storage_path')
      .eq('recruit_id', id)
      .eq('team_id', ctx.teamId);

    if (docsError) {
      await logServerError(`deleteRecruit document read failed: ${docsError.message}`, {
        action: 'recruiting.deleteRecruit',
        featureArea: 'recruiting',
        extra: { code: docsError.code, id },
      });
      return { success: false, error: 'Failed to remove recruit' };
    }

    // `.select('id')`: a DELETE that matches no row is not an error. Without
    // this a miss (stale id, another team's recruit) went on to purge the
    // storage objects of a recruit that still existed, and said success.
    const { data: deleted, error } = await ctx.supabase
      .from('golf_recruits')
      .delete()
      .eq('id', id)
      .eq('team_id', ctx.teamId)
      .select('id');

    if (error) {
      await logServerError(`deleteRecruit failed: ${error.message}`, {
        action: 'recruiting.deleteRecruit',
        featureArea: 'recruiting',
        extra: { code: error.code, id },
      });
      return { success: false, error: 'Failed to remove recruit' };
    }
    if (!Array.isArray(deleted) || deleted.length === 0) {
      // Nothing was removed, so no document row is gone and nothing is purged.
      revalidatePath('/golf/dashboard/recruiting');
      return { success: false, error: "That recruit was already removed or isn't on your team." };
    }

    // Recruit (and its document rows) gone — now purge the storage objects.
    const paths = (docRows ?? [])
      .map((d) => d.storage_path)
      .filter((p): p is string => Boolean(p));
    if (paths.length > 0) {
      const { error: rmError } = await ctx.supabase.storage.from('recruit-documents').remove(paths);
      observeStorageResult({
        error: rmError,
        operation: 'delete',
        feature: 'recruiting_prospect_tracking',
        action: 'delete_recruit_storage_objects',
        bucketClass: 'recruit-documents/recruit_document',
        sport: 'golf',
        // The recruit row and its document rows are already gone by this
        // point, so an AccessDenied here is a denial on the caller's OWN
        // team's objects — a real RLS/auth defect, not a routine boundary.
        accessDeniedOnOwnPath: true,
      });
      if (rmError) {
        await logServerError(
          `deleteRecruit storage purge failed (${paths.length} orphaned objects): ${rmError.message}`,
          { action: 'recruiting.deleteRecruit', featureArea: 'recruiting', extra: { id } },
        );
      }
    }

    revalidatePath('/golf/dashboard/recruiting');
    return { success: true };
  } catch (err) {
    await logServerError(`deleteRecruit error: ${describeError(err)}`, {
      action: 'recruiting.deleteRecruit',
      featureArea: 'recruiting',
      extra: { id },
    });
    return { success: false, error: 'Failed to remove recruit' };
  }
}

const observedDeleteRecruit = withAdminObserved(
  'deleteRecruit',
  { sport: 'golf', feature: 'recruiting_prospect_tracking' },
  deleteRecruitImpl,
);

export async function deleteRecruit(id: string): Promise<ActionResult> {
  return observedDeleteRecruit(id);
}
