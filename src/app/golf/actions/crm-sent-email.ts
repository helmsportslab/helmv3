'use server';

/**
 * What one sent email said. The log keeps the subject and the day; the words are read from where they are kept: Gmail's
 * Sent folder, then Resend, then the template it was sent with.
 */
import { Resend } from 'resend';
import { subjectOf } from '@/lib/crm/activity-model';
import { composeEmail, type Words } from '@/lib/crm/compose-email';
import { findSentEmail, isGmailReadConfigured, readContactLogGmailId, readSentEmail } from '@/lib/crm/gmail-read';
import { htmlToText } from '@/lib/crm/html-to-text';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { createClient } from '@/lib/supabase/server';
import { logServerException } from '@/lib/server-error-logger';
import type { Json } from '@/lib/types/database';

export interface SentEmailText {
  text: string;
  /** `template`: the email itself is no longer kept anywhere, so this is its template as it reads today. */
  from: 'gmail' | 'resend' | 'template';
}

const wordsOf = ({ text, html }: { text?: string | null; html?: string | null }) => text?.trim() || (html ? htmlToText(html).trim() : '') || null;

async function fromResend(id: string): Promise<string | null> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  // Resend keeps an email for a limited time, and a key that only sends can't read. Both answer with an error.
  const { data } = await new Resend(key).emails.get(id);
  return data && wordsOf(data);
}

/** The words of an email in a coach's history. What's wrong comes back as words: production hides a thrown message. */
export async function getSentEmail(contactLogId: string): Promise<SentEmailText | { error: string }> {
  await requireAdmin();
  try {
    const client = await createClient();
    const { data: log, error } = await client
      .from('crm_contact_log')
      .select('subject, notes, contact_date, resend_message_id, metadata, crm_coaches(id, name, email, title, school, conference, division, program)')
      .eq('id', contactLogId)
      .eq('contact_type', 'email')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!log) return { error: 'This email isn’t on record any more.' };
    const coach = log.crm_coaches;

    if (log.resend_message_id) {
      const text = await fromResend(log.resend_message_id);
      if (text) return { text, from: 'resend' };
    } else if (isGmailReadConfigured()) {
      const gmailId = readContactLogGmailId(log.metadata);
      const subject = subjectOf(log);
      const found = gmailId ? await readSentEmail(gmailId) : subject ? await findSentEmail({ subject, at: log.contact_date, to: coach?.email ?? null }) : null;
      const text = found && wordsOf(found);
      if (text) return { text, from: 'gmail' };
    }

    const templateId = templateOf(log.metadata);
    if (templateId && coach) {
      const { data: template, error: templateError } = await client.from('crm_email_templates').select('subject, body, format').eq('id', templateId).maybeSingle();
      if (templateError) throw new Error(templateError.message);
      if (template) return { text: composeEmail(template as Words, { ...coach, email: coach.email ?? '' }).text, from: 'template' };
    }
    return { error: 'The words of this email aren’t kept anywhere any more.' };
  } catch (err) {
    await logServerException(err, { action: 'crm_sent_email.get', source: 'server_action', sport: 'golf', featureArea: 'crm', metadata: { contactLogId } });
    return { error: 'The email couldn’t be read. Try again.' };
  }
}

function templateOf(metadata: Json | null): string | null {
  const id = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata.template_id : null;
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
