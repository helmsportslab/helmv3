'use server';

// ============================================================================
// CRM EMAIL TEMPLATES — SERVER ACTIONS (in-app template lifecycle)
// ============================================================================
//
// Full create/update/delete/duplicate/default + send-test lifecycle for the
// crm_email_templates table, so templates can be authored entirely in-app
// instead of via raw SQL inserts. Mirrors the admin-gated server-action style
// of crm-sequences.ts EXACTLY:
//
//   - auth.getUser() fails fast on unauthenticated requests; the table's RLS
//     policy ('admin'-only) is the real gate, but we surface a clean error
//     here rather than letting RLS silently drop rows.
//   - the generated Database type doesn't surface the crm_* tables to the
//     typed client, so we cast through `AnySupabase` (same `as any` escape
//     hatch as crm-sequences.ts / crm-manual-send.ts).
//   - every mutation revalidatePath('/golf/admin/crm').
//
// Gaps closed:
//   G1  — createTemplate accepts `format` ('plain'|'html'|'text') so UI-authored
//         templates are no longer locked to the legacy shell ('plain').
//   G3  — setDefaultTemplate unsets the other defaults in the category, then
//         marks one (single-default-per-category invariant enforced server-side).
//   G4  — sendTestTemplate POSTs ONE recipient to /api/admin/crm/send-email with
//         the template's resolved format, so the test renders identically to a
//         production send (text/plain vs verbatim HTML vs branded shell).
//   G14 — createTemplate persists merge_tags + is_default.
//
// ============================================================================

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { SAMPLE_COACH } from '@/lib/crm/sample-coach';
import { createClient } from '@/lib/supabase/server';
import { logServerException } from '@/lib/server-error-logger';

// ============================================================================
// Types — exported for consumers (TemplateManager, the email dialog)
// ============================================================================
//
// `plain` = legacy paragraph text wrapped in the greeting/signature shell.
// `html`  = full HTML document, sent verbatim (replaces the shell).
// `text`  = true text/plain — no shell, no logo. Best for Gmail-Primary cold
//           outreach (the body must carry its own greeting + sign-off).
export type TemplateFormat = 'plain' | 'html' | 'text';

export type TemplateCategory =
  | 'intro'
  | 'follow_up'
  | 'demo_invite'
  | 'proposal'
  | 'check_in'
  | 'general'
  | 'cold_outreach'
  | 'active_conversation'
  | 're_engage'
  | 'close'
  | 'post_close';

export interface CrmEmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  category: TemplateCategory;
  format: TemplateFormat;
  merge_tags: string[] | null;
  is_default: boolean;
  /** Emails actually sent with this template (all send paths). */
  usage_count: number;
  /** Most recent send with this template; null = never used. */
  last_used_at: string | null;
  /** When it was put away. It is then offered nowhere, but kept. */
  archived_at: string | null;
}

// ============================================================================
// Internal helpers
// ============================================================================
async function getAuthedClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Unauthorized');
  }
  // Explicit admin gate (defense-in-depth beyond RLS) — these actions can trigger
  // a real send via sendTestTemplate, so don't rely on the table policy alone.
  // Mirrors the send-email route check.
  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single<{ role: string }>();
  if (!profile || profile.role !== 'admin') {
    throw new Error('Forbidden');
  }
  return { supabase, user };
}

const CRM_REVALIDATE_PATH = '/golf/admin/crm';

// The typed client doesn't surface the crm_* tables (DB types regen happens
// after migrations land). Cast through `any` so the `from('crm_*')` calls
// type-check. Same approach as crm-sequences.ts / crm-manual-send.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

// Normalize a raw row's `format` to a known TemplateFormat. Older rows may have
// a NULL/blank format; default to 'plain' so the shell still wraps them.
function normalizeFormat(raw: unknown): TemplateFormat {
  return raw === 'html' ? 'html' : raw === 'text' ? 'text' : 'plain';
}

const TEMPLATE_COLUMNS = 'id, name, subject, body, category, format, merge_tags, is_default, usage_count, last_used_at, archived_at';

function toTemplate(row: Record<string, unknown>): CrmEmailTemplate {
  return {
    id: row.id as string,
    name: (row.name as string | null) ?? '',
    subject: (row.subject as string | null) ?? '',
    body: (row.body as string | null) ?? '',
    category: ((row.category as string | null) ?? 'general') as TemplateCategory,
    format: normalizeFormat(row.format),
    merge_tags: (row.merge_tags as string[] | null) ?? null,
    is_default: (row.is_default as boolean | null) ?? false,
    usage_count: (row.usage_count as number | null) ?? 0,
    last_used_at: (row.last_used_at as string | null) ?? null,
    archived_at: (row.archived_at as string | null) ?? null,
  };
}

// ============================================================================
// LIST / READ
// ============================================================================
export async function listTemplates(): Promise<CrmEmailTemplate[]> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data, error } = await client
      .from('crm_email_templates')
      .select(TEMPLATE_COLUMNS)
      // Default templates first within a category, then most-used.
      .order('category', { ascending: true })
      .order('is_default', { ascending: false })
      .order('usage_count', { ascending: false });

    if (error) {
      throw new Error(`Failed to load templates: ${error.message}`);
    }

    return ((data ?? []) as Array<Record<string, unknown>>).map(toTemplate);
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.listTemplates',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

// ============================================================================
// CREATE
// ============================================================================
// Closes G1 (format) + G14 (merge_tags + is_default). When is_default is set
// we route through setDefaultTemplate's invariant so creating a default unsets
// the previous one in that category.
export async function createTemplate(input: {
  name: string;
  category: TemplateCategory;
  subject: string;
  body: string;
  format?: TemplateFormat;
  merge_tags?: string[];
  is_default?: boolean;
}): Promise<CrmEmailTemplate> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const name = input.name.trim();
    const subject = input.subject.trim();
    const body = input.body.trim();
    if (!name || !subject || !body) {
      throw new Error('Name, subject, and body are required');
    }

    const { data, error } = await client
      .from('crm_email_templates')
      .insert({
        name,
        category: input.category,
        subject,
        body,
        format: input.format ?? 'plain',
        merge_tags: input.merge_tags ?? null,
        // Insert as non-default first; promote via setDefaultTemplate below so
        // the single-default-per-category invariant is enforced in one place.
        is_default: false,
        usage_count: 0,
        created_by: user.id,
      })
      .select(TEMPLATE_COLUMNS)
      .single();

    if (error) {
      throw new Error(`Failed to create template: ${error.message}`);
    }

    const created = data as Record<string, unknown>;
    const id = created.id as string;

    if (input.is_default) {
      return setDefaultTemplate(id, input.category);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return toTemplate(created);
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.createTemplate',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
    });
    throw error;
  }
}

// ============================================================================
// UPDATE
// ============================================================================
// Partial patch. If the patch flips is_default to true we delegate to
// setDefaultTemplate so the category invariant holds; everything else is a
// plain update. (Toggling is_default to false is allowed directly — leaving a
// category with no default is fine.)
export async function updateTemplate(
  id: string,
  fields: Partial<{
    name: string;
    category: TemplateCategory;
    subject: string;
    body: string;
    format: TemplateFormat;
    merge_tags: string[] | null;
    is_default: boolean;
  }>,
): Promise<CrmEmailTemplate> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    // Build the patch, trimming string fields when present.
    const patch: Record<string, unknown> = {};
    if (fields.name !== undefined) patch.name = fields.name.trim();
    if (fields.category !== undefined) patch.category = fields.category;
    if (fields.subject !== undefined) patch.subject = fields.subject.trim();
    if (fields.body !== undefined) patch.body = fields.body.trim();
    if (fields.format !== undefined) patch.format = fields.format;
    if (fields.merge_tags !== undefined) patch.merge_tags = fields.merge_tags;

    // Promoting to default must go through the invariant helper. We still apply
    // the rest of the patch first so name/body/etc. changes land in the same call.
    const promoteToDefault = fields.is_default === true;
    if (fields.is_default === false) patch.is_default = false;

    if (Object.keys(patch).length > 0) {
      const { error } = await client
        .from('crm_email_templates')
        .update(patch)
        .eq('id', id);
      if (error) {
        throw new Error(`Failed to update template: ${error.message}`);
      }
    }

    if (promoteToDefault) {
      // Resolve the category to scope the default-unset (use the incoming patch
      // value, else read it back from the row).
      let category = fields.category;
      if (!category) {
        const { data: row, error: readErr } = await client
          .from('crm_email_templates')
          .select('category')
          .eq('id', id)
          .single();
        if (readErr) {
          throw new Error(`Failed to resolve template category: ${readErr.message}`);
        }
        category = ((row as { category: string }).category ?? 'general') as TemplateCategory;
      }
      return setDefaultTemplate(id, category);
    }

    const { data, error } = await client
      .from('crm_email_templates')
      .select(TEMPLATE_COLUMNS)
      .eq('id', id)
      .single();
    if (error) {
      throw new Error(`Failed to reload template: ${error.message}`);
    }

    const row = data as Record<string, unknown>;
    revalidatePath(CRM_REVALIDATE_PATH);
    return toTemplate(row);
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.updateTemplate',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
      metadata: { templateId: id },
    });
    throw error;
  }
}

// ============================================================================
// PUT AWAY / BRING BACK
// ============================================================================
// Kept, and offered nowhere. One a sequence sends has to stay: the sequence
// would go on sending a template nobody can find. What's wrong comes back as
// words, because production hides a thrown message.
export async function putTemplateAway(id: string, away: boolean): Promise<{ ok: true } | { error: string }> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;
    if (away) {
      const { data, error } = await client.from('crm_sequence_steps').select('crm_sequences(name)').eq('template_id', id).limit(1);
      if (error) throw new Error(error.message);
      const [step] = data as Array<{ crm_sequences: { name: string } | null }>;
      if (step) return { error: `The sequence “${step.crm_sequences?.name ?? ''}” sends it. Give that step another email first.` };
    }
    const { data, error } = await client
      .from('crm_email_templates')
      .update(away ? { archived_at: new Date().toISOString(), is_default: false } : { archived_at: null })
      .eq('id', id)
      .select('id');
    if (error) throw new Error(error.message);
    if (data.length === 0) return { error: 'It isn’t there any more.' };
    revalidatePath(CRM_REVALIDATE_PATH);
    return { ok: true };
  } catch (error) {
    void logServerException(error, { action: 'crm_templates.putTemplateAway', source: 'server_action', sport: 'golf', featureArea: 'crm', metadata: { templateId: id, away } });
    return { error: 'It didn’t save. Try again.' };
  }
}

// ============================================================================
// DELETE
// ============================================================================
export async function deleteTemplate(id: string): Promise<{ ok: true }> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { error } = await client.from('crm_email_templates').delete().eq('id', id);
    if (error) {
      throw new Error(`Failed to delete template: ${error.message}`);
    }

    revalidatePath(CRM_REVALIDATE_PATH);
    return { ok: true };
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.deleteTemplate',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
      metadata: { templateId: id },
    });
    throw error;
  }
}

// ============================================================================
// DUPLICATE
// ============================================================================
// Copies a row verbatim (subject/body/format/merge_tags/category) under a new
// "<name> (copy)" name. The copy is never a default and starts at 0 uses.
export async function duplicateTemplate(id: string): Promise<CrmEmailTemplate> {
  const { supabase, user } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    const { data: src, error: readErr } = await client
      .from('crm_email_templates')
      .select('name, subject, body, category, format, merge_tags')
      .eq('id', id)
      .single();
    if (readErr || !src) {
      throw new Error(`Failed to load template to duplicate: ${readErr?.message ?? 'not found'}`);
    }

    const source = src as Record<string, unknown>;
    const { data, error } = await client
      .from('crm_email_templates')
      .insert({
        name: `${(source.name as string) ?? 'Template'} (copy)`,
        subject: (source.subject as string) ?? '',
        body: (source.body as string) ?? '',
        category: (source.category as string) ?? 'general',
        format: normalizeFormat(source.format),
        merge_tags: (source.merge_tags as string[] | null) ?? null,
        is_default: false,
        usage_count: 0,
        created_by: user.id,
      })
      .select(TEMPLATE_COLUMNS)
      .single();

    if (error) {
      throw new Error(`Failed to duplicate template: ${error.message}`);
    }

    const row = data as Record<string, unknown>;
    revalidatePath(CRM_REVALIDATE_PATH);
    return toTemplate(row);
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.duplicateTemplate',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
      metadata: { templateId: id },
    });
    throw error;
  }
}

// ============================================================================
// SET DEFAULT (closes G3)
// ============================================================================
// Single-default-per-category invariant: unset every other default in the
// category, then mark `id` as the default. Done as two writes (the table has
// no partial unique index to lean on); the unset is scoped to the category so
// a concurrent default in another category is never touched.
export async function setDefaultTemplate(
  id: string,
  category: TemplateCategory,
): Promise<CrmEmailTemplate> {
  const { supabase } = await getAuthedClient();
  try {
    const client = supabase as AnySupabase;

    // One that is put away can't be it, and finding that out after step 1 would leave the category without any.
    const { data: target, error: targetErr } = await client.from('crm_email_templates').select('*').eq('id', id).maybeSingle();
    if (targetErr) throw new Error(`Failed to read the template: ${targetErr.message}`);
    if (target?.archived_at) throw new Error('Bring the template back first');

    // 1) Clear existing defaults in this category (skip the target row).
    const { error: clearErr } = await client
      .from('crm_email_templates')
      .update({ is_default: false })
      .eq('category', category)
      .eq('is_default', true)
      .neq('id', id);
    if (clearErr) {
      throw new Error(`Failed to clear existing default: ${clearErr.message}`);
    }

    // 2) Mark the target as default.
    const { data, error } = await client
      .from('crm_email_templates')
      .update({ is_default: true })
      .eq('id', id)
      .select(TEMPLATE_COLUMNS)
      .single();
    if (error) {
      throw new Error(`Failed to set default template: ${error.message}`);
    }

    const row = data as Record<string, unknown>;
    revalidatePath(CRM_REVALIDATE_PATH);
    return toTemplate(row);
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.setDefaultTemplate',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
      metadata: { templateId: id, category },
    });
    throw error;
  }
}

// ============================================================================
// SEND TEST (closes G4)
// ============================================================================
// Sends ONE copy of the template to the logged-in admin (or an explicit
// `toEmail`) so the operator can preview the real rendering. We POST a single
// recipient to /api/admin/crm/send-email with the template's resolved format,
// so the test goes through the exact same shell/verbatim/text branch as a
// production send, filled in with the same made-up coach as the preview.
//
// The internal fetch forwards the caller's auth cookies so the route's
// admin gate passes; without that the route would 401.
export async function sendTestTemplate(input: {
  id: string;
  toEmail?: string;
}): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  try {
    const { supabase, user } = await getAuthedClient();
    const client = supabase as AnySupabase;

    // 1) Load the template (subject/body/format).
    const { data: tpl, error: tplErr } = await client
      .from('crm_email_templates')
      .select('subject, body, format')
      .eq('id', input.id)
      .single();
    if (tplErr || !tpl) {
      throw new Error(`Failed to load template: ${tplErr?.message ?? 'not found'}`);
    }
    const template = tpl as { subject: string; body: string; format: string | null };

    // 2) Resolve the destination — explicit override, else the admin's email.
    const toEmail = (input.toEmail?.trim() || user.email || '').trim();
    if (!toEmail) {
      throw new Error('No destination email — pass toEmail or set an email on your account');
    }

    // 3) Someone made up. It used to borrow the highest-priority real coach, so a test forwarded to a colleague carried
    //    that coach's name. The id is made up too, so the test is never logged against anyone.
    const recipient = { ...SAMPLE_COACH, id: `test-${user.id}`, email: toEmail };

    const format = normalizeFormat(template.format);

    // 4) POST to the internal send route with the caller's cookies forwarded so
    //    the route's super-admin gate resolves the caller's session. Base URL
    //    mirrors task-reminders.ts.
    //
    //    The route moved from a local `users.role === 'admin'` read to
    //    `checkSuperAdminAccess()` on 2026-08-19. This call is unaffected --
    //    both resolve the identity from the same forwarded cookie, and the
    //    predicate change was measured against live data first (1 user holds
    //    role='admin', 0 admins are absent from admin_allowlist). Keep
    //    forwarding the cookie: without it the route sees no session and
    //    returns 401, which surfaces here as a confusing "Test send failed".
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';
    const cookieHeader = (await cookies()).toString();

    const res = await fetch(new URL('/api/admin/crm/send-email', baseUrl).toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookieHeader,
      },
      body: JSON.stringify({
        recipients: [recipient],
        subject: `[TEST] ${template.subject}`,
        body: template.body,
        format,
        // No templateId — a test must NOT bump the production usage_count.
      }),
    });

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`Test send failed (${res.status}): ${detail || 'unknown error'}`);
    }

    const result = (await res.json().catch(() => ({}))) as {
      sent?: number;
      failed?: number;
      skipped?: number;
    };
    if ((result.sent ?? 0) < 1) {
      throw new Error(
        `Test send did not deliver (sent=${result.sent ?? 0}, failed=${result.failed ?? 0}, skipped=${result.skipped ?? 0})`,
      );
    }

    return { ok: true, to: toEmail };
  } catch (error) {
    void logServerException(error, {
      action: 'crm_templates.sendTestTemplate',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
      metadata: { templateId: input.id },
    });
    // Thrown errors crossing the Server Action boundary are redacted to a
    // generic "Server Components render" message in production (Next.js
    // masks all thrown error text for security). Return the message as data
    // instead so the admin sees the real failure reason, per Next's
    // documented expected-errors pattern.
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to send test' };
  }
}
