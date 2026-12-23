import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkSuperAdminAccess } from '@/lib/admin/require-super-admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { logServerError } from '@/lib/server-error-logger';
import { composeEmail } from '@/lib/crm/compose-email';
import { lacksCompetitor, NO_COMPETITOR, withCompetitor } from '@/lib/crm/competitor-tag';
import { startOfCrmDay } from '@/lib/crm/crm-day';
import type { Recipient } from '@/lib/crm/merge-tags';
import { readCrmSettings } from '@/lib/crm/settings';
import { buildUnsubUrl, canSignUnsubLinks, NO_UNSUB_KEY } from '@/lib/crm/unsubscribe-token';
import { buildOutreachExtras } from '@/lib/crm/outreach-headers';
import { describeError } from '@/lib/utils/describe-error';

interface SendEmailRequest {
  recipients: Recipient[];
  subject: string;
  body?: string;
  logOnly?: boolean;
  templateId?: string;
  /** plain (the default) is a Helm letter, html the template's own page, text an email with no HTML at all.
   *  Each is built in src/lib/crm/compose-email.ts. */
  format?: 'plain' | 'html' | 'text';
}

/** Emails Helm sends in a day. */
const DAILY_LIMIT = 500;

export async function POST(request: Request) {
  let userId: string | null = null;
  let userEmail: string | null = null;

  try {
    // Auth gate -- THE canonical super-admin gate, not a local re-implementation.
    //
    // This route sends real outreach email, up to 100 recipients per call, from
    // the company's own domain. It used to authorize on `users.role === 'admin'`,
    // which made it a THIRD authorization authority alongside the two that
    // `require-super-admin.ts` was written to reconcile after the 2026-07-29
    // incident (the `SUPER_ADMIN_USER_IDS` env var and the `admin_allowlist`
    // table had silently diverged in production).
    //
    // `users.role` is not the same predicate as `public.is_super_admin()`. A row
    // can carry role='admin' without being in the allowlist, and a mass-mail
    // endpoint is the last place that difference should be discovered.
    //
    // Measured BEFORE changing this, because tightening an auth gate on a tool
    // the founder actually uses is how you lock him out of it:
    //   users with role='admin'                  : 1
    //   admin_allowlist rows                     : 2
    //   role='admin' AND NOT in admin_allowlist  : 0
    // So no account loses access. One allowlisted account that lacks
    // role='admin' GAINS access -- which is correct rather than incidental: the
    // allowlist is the database's own definition of super-admin, and that
    // account already holds full admin-console access including event resolution.
    //
    // `checkSuperAdminAccess()` rather than `requireSuperAdmin()` because this is
    // a route handler; the probe is the documented non-throwing variant and maps
    // cleanly onto the 401/403 split this endpoint already returned.
    const access = await checkSuperAdminAccess();
    if (!access.allowed) {
      return access.reason === 'unauthenticated'
        ? NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        : NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    userId = access.context.userId;
    userEmail = access.context.email || null;

    // Non-null local for the downstream write sites. `userId` above is the
    // function-scoped `string | null` used by the error logger, so it does not
    // narrow at those points.
    const actorId = access.context.userId;

    const supabase = await createClient();

    const { recipients, subject, body, logOnly, templateId, format } = (await request.json()) as SendEmailRequest;

    if (!recipients?.length || !subject?.trim()) {
      return NextResponse.json({ error: 'Missing required fields: recipients, subject' }, { status: 400 });
    }

    if (recipients.length > 100) {
      return NextResponse.json({ error: 'Maximum 100 recipients per batch' }, { status: 400 });
    }

    // ── Log-only mode (used when sending via Gmail — just record the contact) ──
    if (logOnly) {
      const now = new Date().toISOString();
      const loggingFailures: Array<{ recipientId: string; recipientEmail: string; message: string }> = [];

      for (const recipient of recipients) {
        try {
          // Supabase returns its errors instead of throwing them. Unread, a row that never saved counted as logged.
          const { error: logError } = await supabase.from('crm_contact_log').insert({
            coach_id: recipient.id,
            contact_type: 'email',
            subject,
            notes: `Sent via Gmail (BCC): "${subject}"`,
            created_by: actorId,
          });
          if (logError) throw new Error(logError.message);
          // Auto-advance new_lead → contacted on first outreach
          const { error: dateError } = await supabase.from('crm_coaches').update({
            last_contacted_at: now,
            updated_at: now,
          }).eq('id', recipient.id);
          if (dateError) throw new Error(dateError.message);
          const { error: stageError } = await supabase.from('crm_coaches').update({
            status: 'contacted',
          }).eq('id', recipient.id).eq('status', 'new_lead');
          if (stageError) throw new Error(stageError.message);
        } catch (error) {
          loggingFailures.push({
            recipientId: recipient.id,
            recipientEmail: recipient.email,
            message: error instanceof Error ? error.message : String(error),
          });
          // Continue logging others even if one fails
        }
      }

      if (loggingFailures.length > 0) {
        await logServerError(`CRM log-only email logging partially failed for ${loggingFailures.length} recipient(s)`, {
          action: 'crmSendEmailApi.logOnly',
          source: 'route_handler',
          featureArea: 'admin_crm',
          route: '/api/admin/crm/send-email',
          userId,
          userEmail,
          extra: {
            subject,
            totalRecipients: recipients.length,
            failedCount: loggingFailures.length,
            failures: loggingFailures.slice(0, 10),
          },
        }, 'warning');
      }

      return NextResponse.json({
        logged: recipients.length - loggingFailures.length,
        failed: loggingFailures.map((f) => f.recipientEmail),
      });
    }

    // ── Send mode (individual branded emails via Resend) ──
    if (!body?.trim()) {
      return NextResponse.json({ error: 'Message body is required for sending' }, { status: 400 });
    }

    if (!canSignUnsubLinks()) return NextResponse.json({ error: NO_UNSUB_KEY }, { status: 503 });

    // ── Daily limit check ──
    const today = startOfCrmDay();
    const cannotCheck = async (what: string, message: string) => {
      await logServerError(`CRM send-email could not read the ${what}: ${message}`, {
        action: 'crmSendEmailApi.cannotCheck',
        source: 'route_handler',
        featureArea: 'admin_crm',
        route: '/api/admin/crm/send-email',
        userId,
        userEmail,
        extra: { recipientCount: recipients.length },
      });
      return NextResponse.json({ error: `Nothing was sent, because the ${what} couldn’t be checked. Try again in a minute.` }, { status: 503 });
    };
    const { count: dailyCount, error: dailyError } = await supabase
      .from('crm_contact_log')
      .select('*', { count: 'exact', head: true })
      .not('resend_message_id', 'is', null)
      .gte('contact_date', today.toISOString());

    if (dailyError) return await cannotCheck('day’s email count', dailyError.message);
    const room = DAILY_LIMIT - (dailyCount ?? 0);
    if (recipients.length > room) {
      return NextResponse.json({ error: room > 0 ? `Helm sends ${DAILY_LIMIT} emails a day, and it has ${room} left. Send to ${room} or fewer, or wait until tomorrow.` : `Helm has sent its ${DAILY_LIMIT} emails for the day. Try again tomorrow.` }, { status: 429 });
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      await logServerError('CRM send-email route is missing RESEND_API_KEY', {
        action: 'crmSendEmailApi.missingApiKey',
        source: 'route_handler',
        featureArea: 'admin_crm',
        route: '/api/admin/crm/send-email',
        userId,
        userEmail,
        extra: {
          recipientCount: recipients.length,
          subject,
        },
      }, 'critical');
      return NextResponse.json({ error: 'Email service not configured' }, { status: 500 });
    }

    // ── Fetch email_status for all recipients to skip bounced ──
    const recipientIds = recipients.map(r => r.id);
    const { data: coachStatuses, error: coachError } = await supabase
      .from('crm_coaches')
      .select('id, email_status')
      .in('id', recipientIds) as { data: Array<{ id: string; email_status: string | null }> | null; error: { message: string } | null };
    if (coachError) return await cannotCheck('coaches', coachError.message);

    // Map of coach id → email status. Reject any recipient that doesn't exist in crm_coaches.
    const statusMap = new Map<string, string>();
    const foundIds = new Set<string>();
    for (const cs of coachStatuses ?? []) {
      statusMap.set(cs.id, cs.email_status ?? 'valid');
      foundIds.add(cs.id);
    }

    // Verify all recipients exist in the database to prevent sending to orphaned/invalid IDs.
    // A test send (sendTestTemplate) uses a synthetic `test-<uuid>` id by design — it is
    // never a real crm_coaches row (see the isTestSend handling below) — so it's exempt.
    const missingRecipients = recipients.filter(r => !foundIds.has(r.id) && !r.id.startsWith('test-'));
    if (missingRecipients.length > 0) {
      return NextResponse.json(
        {
          error: `${missingRecipients.length} recipient(s) not found in crm_coaches`,
          details: missingRecipients.map(r => ({ id: r.id, email: r.email })),
        },
        { status: 400 },
      );
    }

    // ── Also skip any address on the suppression list ──
    // crm_email_suppressions is the authoritative do-not-contact source. An address
    // can be suppressed (hard_bounce/complained/unsubscribed) without crm_coaches.
    // email_status reflecting it — e.g. an unlinked webhook event (coach_id null), an
    // Audiences unsubscribe, or an email shared across multiple coach rows. Checking
    // only email_status would re-mail those, the exact harm suppression prevents.
    const recipientEmailsLower = recipients.map(r => r.email.toLowerCase());
    const { data: suppRows, error: suppError } = await supabase
      .from('crm_email_suppressions')
      .select('email')
      .in('email', recipientEmailsLower) as { data: Array<{ email: string }> | null; error: { message: string } | null };
    // A list that can't be read is not an empty list: send to nobody.
    if (suppError) return await cannotCheck('do-not-email list', suppError.message);
    const suppressedEmails = new Set((suppRows ?? []).map(s => (s.email ?? '').toLowerCase()));

    let postalAddress: string;
    try {
      ({ postalAddress } = await readCrmSettings(supabase));
    } catch (error) {
      return await cannotCheck('sender details', describeError(error));
    }

    // Read here, whatever the browser sent: a coach must never be told they use something that isn't settled.
    let named: Recipient[];
    try {
      const read = await withCompetitor(supabase, { subject, body }, recipients);
      // A test goes out with the made-up details it was sent with.
      named = recipients.map((r, i) => (r.id.startsWith('test-') ? r : read[i]!));
    } catch (error) {
      return await cannotCheck('list of what schools use', describeError(error));
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    const failedRecipients: Array<{ recipientId: string; recipientEmail: string; message: string }> = [];
    const skippedRecipients: Array<{ recipientId: string; recipientEmail: string; reason: string }> = [];
    const unlogged: Array<{ recipientId: string; recipientEmail: string; message: string }> = [];
    // Flat detail rows the BulkEmailModal "Show details" panel reads off data.details.
    const details: Array<{ name: string; email: string; status: 'sent' | 'skipped' | 'failed'; reason?: string }> = [];

    const fromAddress = process.env.HELM_FROM_EMAIL ?? 'Helm Sports Labs <admin@helmsportslabs.com>';

    // ── Build the batch: one email object per NON-skipped recipient ──
    // `included[i]` (the recipient) stays index-aligned with `batchEmails[i]`
    // (the payload) and with the batch response `data[i].id`, so we can map a
    // Resend message id back to the right coach for the contact-log + status promotion.
    type BatchEmail = {
      from: string;
      to: string[];
      subject: string;
      reply_to?: string;
      headers: Record<string, string>;
      tags: { name: string; value: string }[];
      text: string;
      html?: string;
    };
    const included: Array<{ recipient: Recipient; subject: string }> = [];
    const batchEmails: BatchEmail[] = [];

    for (const recipient of named) {
      // Skip bounced/complained coaches AND anyone on the suppression list.
      const emailStatus = statusMap.get(recipient.id) ?? 'valid';
      const isSuppressed = suppressedEmails.has(recipient.email.toLowerCase());
      const unnamed = lacksCompetitor({ subject, body }, recipient);
      if (emailStatus !== 'valid' || isSuppressed || unnamed) {
        skipped++;
        const reason = emailStatus !== 'valid'
          ? `email_status: ${emailStatus}`
          : isSuppressed ? 'suppressed (do-not-contact list)' : NO_COMPETITOR;
        skippedRecipients.push({
          recipientId: recipient.id,
          recipientEmail: recipient.email,
          reason,
        });
        details.push({ name: recipient.name, email: recipient.email, status: 'skipped', reason });
        continue;
      }

      const composed = composeEmail({ subject, body, format: format ?? 'plain' }, recipient, {
        unsubscribeUrl: buildUnsubUrl(recipient.id),
        postalAddress,
      });
      const extras = buildOutreachExtras({
        coachId: recipient.id,
        format: format ?? 'plain',
        campaign: 'crm_bulk',
        division: recipient.division,
      });
      const email: BatchEmail = {
        from: fromAddress,
        to: [recipient.email],
        subject: composed.subject,
        reply_to: extras.reply_to,
        headers: extras.headers,
        tags: extras.tags,
        text: composed.text,
        ...(composed.html !== null && { html: composed.html }),
      };

      included.push({ recipient, subject: composed.subject });
      batchEmails.push(email);
    }

    // ── Single Resend BATCH call for every included recipient (max 100) ──
    // Records the per-recipient outcome: a successful batch maps data[i].id back
    // to included[i]; a non-200 batch / network error records every included
    // recipient as failed (closes G2, G13).
    if (included.length > 0) {
      let batchData: Array<{ id?: string }> | null = null;
      let batchErrorMessage: string | null = null;

      try {
        const res = await fetch('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            // Provider-side exactly-once for the whole batch: survives a crash/retry
            // between POST-success and the DB writes below. Keyed on the emails
            // themselves: the same batch twice in a day goes once, and a different
            // email to the same coach that day is a different batch. (Keyed on who it
            // was for, Resend refused the second email as a conflict.)
            // A test send (synthetic `test-<uuid>` recipient) is a deliberate repeat
            // action — the admin clicking "Test" twice on the same template on the
            // same day must send twice, not dedupe against the first — so it gets a
            // millisecond-precision key instead of the day-scoped bulk key.
            'Idempotency-Key': included[0]!.recipient.id.startsWith('test-')
              ? `crm-test-${actorId}-${included[0]!.recipient.id}-${Date.now()}`
              : `crm-bulk-${actorId}-${today.getTime()}-${createHash('sha256').update(JSON.stringify(batchEmails)).digest('hex').slice(0, 32)}`,
          },
          body: JSON.stringify(batchEmails),
        });

        if (res.ok) {
          const json = (await res.json().catch(() => null)) as { data?: Array<{ id?: string }> } | null;
          batchData = Array.isArray(json?.data) ? json!.data : null;
          if (!batchData) {
            batchErrorMessage = 'Resend batch returned an unexpected response shape';
          }
        } else {
          batchErrorMessage = (await res.text().catch(() => '')).slice(0, 500) || `Resend batch returned ${res.status}`;
        }
      } catch (error) {
        batchErrorMessage = error instanceof Error ? error.message : String(error);
      }

      const sendNow = new Date().toISOString();

      for (let i = 0; i < included.length; i++) {
        const { recipient, subject: personalizedSubject } = included[i]!;
        const resendId = batchData ? batchData[i]?.id : undefined;

        if (resendId) {
          sent++;
          details.push({ name: recipient.name, email: recipient.email, status: 'sent' });
          // A test send (sendTestTemplate) uses a synthetic `test-<uuid>` recipient id
          // that is NOT a real coach — never log it, promote a status, or it would
          // create an orphan/misattributed contact-log row.
          const isTestSend = recipient.id.startsWith('test-');
          if (!isTestSend) {
            // Structured attribution in `metadata` jsonb (added by migration
            // 20260617180000); the daily-cap counter still keys on resend_message_id.
            const { error: logError } = await supabase.from('crm_contact_log').insert({
              coach_id: recipient.id,
              contact_type: 'email',
              subject: personalizedSubject,
              notes: `Bulk email: "${personalizedSubject}"`,
              resend_message_id: resendId,
              created_by: actorId,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              metadata: { campaign: 'crm_bulk', template_id: templateId ?? null } as any,
            });
            const { error: dateError } = await supabase.from('crm_coaches').update({
              last_contacted_at: sendNow,
              updated_at: sendNow,
            }).eq('id', recipient.id);
            // Auto-advance new_lead → contacted on first outreach
            const { error: stageError } = await supabase.from('crm_coaches').update({
              status: 'contacted',
            }).eq('id', recipient.id).eq('status', 'new_lead');
            // The email is out, so this is not a failed send. But it isn't on record, and someone should know.
            const missed = logError ?? dateError ?? stageError;
            if (missed) unlogged.push({ recipientId: recipient.id, recipientEmail: recipient.email, message: missed.message });
          }
        } else {
          failed++;
          const message = batchErrorMessage ?? 'Resend batch did not return an id for this recipient';
          failedRecipients.push({
            recipientId: recipient.id,
            recipientEmail: recipient.email,
            message,
          });
          details.push({ name: recipient.name, email: recipient.email, status: 'failed', reason: message });
        }
      }
    }

    // ── Track template usage: count EMAILS SENT (not send-clicks) + last use ──
    if (templateId && sent > 0) {
      try {
        const { data: tpl } = (await fromUntyped(supabase, 'crm_email_templates')
          .select('usage_count')
          .eq('id', templateId)
          .single()) as { data: { usage_count: number | null } | null };

        if (tpl) {
          await fromUntyped(supabase, 'crm_email_templates')
            .update({
              usage_count: (tpl.usage_count ?? 0) + sent,
              last_used_at: new Date().toISOString(),
            })
            .eq('id', templateId);
        }
      } catch {
        // Non-critical — don't fail the response
      }
    }

    if (failed > 0) {
      await logServerError(`CRM send-email route failed for ${failed} of ${recipients.length} recipient(s)`, {
        action: 'crmSendEmailApi.send',
        source: 'route_handler',
        featureArea: 'admin_crm',
        route: '/api/admin/crm/send-email',
        userId,
        userEmail,
        extra: {
          subject,
          sent,
          failed,
          skipped,
          totalRecipients: recipients.length,
          failures: failedRecipients.slice(0, 10),
          skippedRecipients: skippedRecipients.slice(0, 10),
        },
      }, failed === recipients.length ? 'critical' : 'warning');
    }

    if (unlogged.length > 0) {
      await logServerError(`CRM send-email route sent ${unlogged.length} email(s) that aren't fully on record`, {
        action: 'crmSendEmailApi.unlogged',
        source: 'route_handler',
        featureArea: 'admin_crm',
        route: '/api/admin/crm/send-email',
        userId,
        userEmail,
        extra: { subject, unlogged: unlogged.slice(0, 10) },
      });
    }

    // `details` is the flat, per-recipient outcome array the BulkEmailModal "Show
    // details" panel reads off data.details — returning it makes that panel go live
    // (closes G11). The {sent,failed,skipped,total} aggregate counts are preserved.
    return NextResponse.json({ sent, failed, skipped, total: recipients.length, details, unlogged: unlogged.length });
  } catch (error) {
    await logServerError(`CRM send-email route failed: ${describeError(error)}`, {
      action: 'crmSendEmailApi',
      source: 'route_handler',
      featureArea: 'admin_crm',
      route: '/api/admin/crm/send-email',
      userId,
      userEmail,
      extra: {
        stack: error instanceof Error ? error.stack : undefined,
      },
    }, 'critical');
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
