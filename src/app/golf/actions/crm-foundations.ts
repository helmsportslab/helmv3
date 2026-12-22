'use server';

// ============================================================================
// CRM FOUNDATIONS — SERVER ACTIONS (Phase 1, Stream A)
// ============================================================================
//
// CRUD for the four Phase 1 foundation tables:
//   - crm_email_suppressions  (T1)
//   - crm_notes               (T2)
//   - crm_tasks               (T3)
//   - crm_segments            (T4)
//
// All actions are admin-gated by RLS — every Phase 1 table policy checks
// `users.role = 'admin'`. We still call `auth.getUser()` here to fail fast on
// unauthenticated requests with a clean error message rather than letting RLS
// silently drop rows.
//
// ============================================================================

import { revalidatePath } from 'next/cache';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { createClient } from '@/lib/supabase/server';
import { logServerException } from '@/lib/server-error-logger';
import { wallClockInZone } from '@/lib/golf/timezone';
import type {
  CrmNote,
  CrmSegment,
  CrmTask,
  EmailSuppression,
  NoteKind,
  SegmentDefinition,
  SuppressionReason,
} from '../admin/crm/types/foundations';

// ============================================================================
// Internal helpers
// ============================================================================

/**
 * IANA zone the CRM's "due today" boundary is anchored to.
 *
 * A single named constant, deliberately: the CRM is single-admin /
 * single-org (unlike the multi-team calendar in
 * src/lib/calendar/availability.ts), so there is no per-team timezone
 * lookup at this call site to fall back on — this stays a constant until
 * the CRM itself becomes team-scoped.
 *
 * `eod.setHours(23, 59, 59, 999)` resolved in the RUNTIME's zone, which on
 * Vercel is UTC — landing "end of day" around 8pm Eastern and silently
 * dropping same-day evening tasks from listMyDueTasks({ byEod: true }),
 * which feeds the "Tasks due today" panel on /golf/admin/crm.
 */
const CRM_ORG_TIMEZONE = 'America/New_York';

/**
 * A Date carrying today's (y, m, d) AS SEEN in `timeZone`, encoded via the
 * LOCAL Date constructor. Self-consistent within this process regardless of
 * the process's own runtime zone: wallClockInZone reads the same fields
 * back with the same local getters this was built with.
 */
function orgDayAnchor(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number);
  const [year, month, day] = parts;
  return new Date(year ?? now.getFullYear(), (month ?? 1) - 1, day ?? 1);
}

/**
 * End-of-day (23:59:59.999) for "today" in `timeZone`, expressed as the
 * equivalent UTC instant.
 *
 * Computed as "1ms before tomorrow's midnight" rather than "today's
 * midnight + 24h" so it stays correct across a DST transition — each
 * midnight is resolved independently via wallClockInZone's own offset
 * lookup (shared with the calendar's availability engine), not by adding a
 * flat duration across the boundary.
 */
function endOfOrgDayUtc(now: Date, timeZone: string): Date {
  const tomorrow = orgDayAnchor(now, timeZone);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const startOfTomorrow = wallClockInZone(tomorrow, '00:00', timeZone);
  return new Date(startOfTomorrow.getTime() - 1);
}

async function getAuthedClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Unauthorized');
  }
  return { supabase, user };
}

const CRM_REVALIDATE_PATH = '/golf/admin/crm';

// Supabase typed client doesn't know about the Phase 1 tables yet (DB types
// regen happens after migrations land). Cast through `as never` so TS doesn't
// complain about the `from('crm_*')` calls returning `unknown`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

// ============================================================================
// SUPPRESSIONS
// ============================================================================
export async function getSuppressions(emails?: string[]): Promise<EmailSuppression[]> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;
    if (emails && emails.length > 0) {
      // The addresses travel in the URL, so a long list goes in parts. In one
      // request, a big selection failed and nobody was held back.
      const parts = await Promise.all(
        chunkIds(emails).map((some) => client.from('crm_email_suppressions').select('*').in('email', some)),
      );
      const failed = parts.find((part) => part.error);
      if (failed) throw new Error(`Failed to load suppressions: ${failed.error.message}`);
      return parts.flatMap((part) => part.data ?? []) as EmailSuppression[];
    }

    const { data, error } = await fetchAllRowsResult<EmailSuppression>((from, to) =>
      client
        .from('crm_email_suppressions')
        .select('*')
        .order('suppressed_at', { ascending: false })
        .order('id')
        .range(from, to),
    );
    if (error) {
      throw new Error(`Failed to load suppressions: ${error.message}`);
    }
    return (data ?? []) as EmailSuppression[];
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.getSuppressions',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function addSuppression(input: {
  email: string;
  reason: SuppressionReason;
  metadata?: Record<string, unknown>;
}): Promise<EmailSuppression> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_email_suppressions')
      .insert({
        email: input.email,
        reason: input.reason,
        source: 'admin',
        metadata: input.metadata ?? {},
        suppressed_by: user.id,
      })
      .select('*')
      .single();

    if (error?.code === '23505') {
      // Already on the list for this reason, which is what was asked for.
      const { data: there, error: readError } = await client
        .from('crm_email_suppressions')
        .select('*')
        .eq('email', input.email)
        .eq('reason', input.reason)
        .single();
      if (readError) throw new Error(`Failed to read the suppression: ${readError.message}`);
      return there as EmailSuppression;
    }
    if (error) {
      throw new Error(`Failed to add suppression: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as EmailSuppression;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.addSuppression',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

/** The coach status each reason leaves behind. An address added by hand leaves none. */
const STATUS_FROM: Partial<Record<SuppressionReason, string>> = {
  hard_bounce: 'bounced',
  invalid: 'bounced',
  complained: 'complained',
  unsubscribed: 'unsubscribed',
};

/**
 * Takes one entry off the do-not-email list. The coach's own record holds them
 * back too, so it is cleared as well, but only of what this entry put there:
 * undoing a bounce must never undo an unsubscribe. `still` says what blocks
 * them after this, or null when they can get email again.
 */
export async function removeSuppression(id: string): Promise<{ still: string | null }> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;
    const must = <T>(what: string, { data, error }: { data: T; error: { message: string } | null }): T => {
      if (error) throw new Error(`Failed to ${what}: ${error.message}`);
      return data;
    };

    const entry = must<{ email: string; reason: SuppressionReason } | null>(
      'read the entry',
      await client.from('crm_email_suppressions').select('email, reason').eq('id', id).maybeSingle(),
    );
    if (!entry) return { still: null };
    const others = must<Array<{ reason: SuppressionReason }> | null>(
      'read the list',
      await client.from('crm_email_suppressions').select('reason').eq('email', entry.email).neq('id', id),
    ) ?? [];

    // `ilike` finds the address in any case. It also reads some characters as
    // "anything", so only an exact match counts.
    const address = entry.email.trim().toLowerCase();
    const held = (must<Array<{ id: string; email: string | null; email_status: string | null }> | null>(
      'read their coach record',
      await client.from('crm_coaches').select('id, email, email_status')
        .ilike('email', address.replace(/[\\%_]/g, '\\$&'))
        .in('email_status', ['bounced', 'complained', 'unsubscribed']),
    ) ?? []).filter((c) => c.email?.trim().toLowerCase() === address);

    const left = new Set(others.map((o) => STATUS_FROM[o.reason]));
    const mine = held.filter((c) => c.email_status === STATUS_FROM[entry.reason] && !left.has(c.email_status));
    // The record first: if that fails the entry is still on the list, to try again.
    if (mine.length > 0) {
      must('clear their coach record', await client
        .from('crm_coaches')
        .update({ email_status: 'valid', updated_at: new Date().toISOString() })
        .in('id', mine.map((c) => c.id)));
    }
    must('remove the entry', await client.from('crm_email_suppressions').delete().eq('id', id));

    revalidatePath(CRM_REVALIDATE_PATH);
    return { still: others[0]?.reason ?? held.find((c) => !mine.includes(c))?.email_status ?? null };
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.removeSuppression',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

// ============================================================================
// NOTES
// ============================================================================
export async function createCoachNote(input: {
  coach_id: string;
  body: string;
  kind?: NoteKind;
  is_pinned?: boolean;
}): Promise<CrmNote> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_notes')
      .insert({
        coach_id: input.coach_id,
        author_id: user.id,
        body: input.body,
        kind: input.kind ?? 'note',
        is_pinned: input.is_pinned ?? false,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to create note: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmNote;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.createCoachNote',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function updateCoachNote(
  id: string,
  patch: Partial<Pick<CrmNote, 'body' | 'kind' | 'is_pinned'>>,
): Promise<CrmNote> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_notes')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to update note: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmNote;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.updateCoachNote',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function deleteCoachNote(id: string): Promise<{ ok: true }> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { error } = await client
      .from('crm_notes')
      .delete()
      .eq('id', id);

    if (error) {
      throw new Error(`Failed to delete note: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return { ok: true };
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.deleteCoachNote',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

// ============================================================================
// TASKS
// ============================================================================
export async function listCoachTasks(
  coachId: string,
  opts?: { includeCompleted?: boolean },
): Promise<CrmTask[]> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    let query = client
      .from('crm_tasks')
      .select('*')
      .eq('coach_id', coachId);

    if (!opts?.includeCompleted) {
      query = query.in('status', ['pending', 'in_progress']);
    }

    const { data, error } = await query
      .order('due_at', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to load tasks: ${error.message}`);
    }
    return (data ?? []) as CrmTask[];
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.listCoachTasks',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function listMyDueTasks(
  opts?: { byEod?: boolean; limit?: number },
): Promise<CrmTask[]> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    let query = client
      .from('crm_tasks')
      .select('*')
      .eq('assignee_id', user.id)
      .in('status', ['pending', 'in_progress']);

    if (opts?.byEod) {
      const eod = endOfOrgDayUtc(new Date(), CRM_ORG_TIMEZONE);
      query = query.lte('due_at', eod.toISOString());
    }

    query = query.order('due_at', { ascending: true, nullsFirst: false });
    if (opts?.limit && opts.limit > 0) {
      query = query.limit(opts.limit);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to load due tasks: ${error.message}`);
    }
    return (data ?? []) as CrmTask[];
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.listMyDueTasks',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function createCrmTask(
  input: Omit<
    CrmTask,
    'id' | 'created_by' | 'created_at' | 'updated_at' | 'completed_at' | 'reminder_sent'
  >,
): Promise<CrmTask> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_tasks')
      .insert({
        coach_id: input.coach_id,
        assignee_id: input.assignee_id,
        created_by: user.id,
        title: input.title,
        description: input.description,
        due_at: input.due_at,
        status: input.status,
        priority: input.priority,
        kind: input.kind,
        source: input.source,
        reminder_at: input.reminder_at,
        metadata: input.metadata ?? {},
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to create task: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmTask;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.createCrmTask',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function updateCrmTask(
  id: string,
  patch: Partial<CrmTask>,
): Promise<CrmTask> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    // Strip server-managed columns from any patch attempt
    const {
      id: _id,
      created_by: _createdBy,
      created_at: _createdAt,
      updated_at: _updatedAt,
      ...safePatch
    } = patch;
    void _id; void _createdBy; void _createdAt; void _updatedAt;

    const { data, error } = await client
      .from('crm_tasks')
      .update(safePatch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to update task: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmTask;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.updateCrmTask',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function completeCrmTask(id: string): Promise<CrmTask> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_tasks')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to complete task: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmTask;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.completeCrmTask',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

// ============================================================================
// SEGMENTS
// ============================================================================
export async function listSegments(): Promise<CrmSegment[]> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_segments')
      .select('*')
      .order('pin_order', { ascending: true, nullsFirst: false })
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to load segments: ${error.message}`);
    }
    return (data ?? []) as CrmSegment[];
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.listSegments',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function createSegment(input: {
  name: string;
  description?: string;
  definition: SegmentDefinition;
  is_shared?: boolean;
  pin_order?: number;
}): Promise<CrmSegment> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_segments')
      .insert({
        name: input.name,
        description: input.description ?? null,
        definition: input.definition,
        created_by: user.id,
        is_shared: input.is_shared ?? true,
        pin_order: input.pin_order ?? null,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to create segment: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmSegment;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.createSegment',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function updateSegment(
  id: string,
  patch: Partial<Omit<CrmSegment, 'id' | 'created_by' | 'created_at'>>,
): Promise<CrmSegment> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_segments')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to update segment: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return data as CrmSegment;
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.updateSegment',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

export async function deleteSegment(id: string): Promise<{ ok: true }> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { error } = await client
      .from('crm_segments')
      .delete()
      .eq('id', id);

    if (error) {
      throw new Error(`Failed to delete segment: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return { ok: true };
  } catch (error) {
    void logServerException(error, {
      action: 'crm_foundations.deleteSegment',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}
