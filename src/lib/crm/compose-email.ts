/**
 * One email to one coach, ready to go. Resend, the sequences, direct Gmail, Gmail's own window and the preview all
 * build it here. Each used to build its own: an HTML template left one of them as raw code, and Gmail sent a Helm
 * letter without its greeting or signature.
 */
import { LOGO_MARK } from './email-logo';
import type { TemplateFormat } from '@/app/golf/actions/crm-templates';
import { withOurBookingLink } from './booking-link';
import { withOurDemoLink } from './demo-link';
import { htmlToText } from './html-to-text';
import { escapeHtml, knownName, mergeTags, personName, type Recipient } from './merge-tags';

export interface Words {
  subject: string;
  body: string;
  format: TemplateFormat;
}

interface Options {
  /** This person's own link. Null where nothing can sign one, which is Gmail's window: there they reply STOP. */
  unsubscribeUrl?: string | null;
  /** Outreach has to carry one by law. */
  postalAddress?: string | null;
  /** Leaves a detail they don't have as `{conference}`, to be seen, where the email is still to be read by the sender. */
  keepMissing?: boolean;
}

/** Everyone at once, for one email with many people in BCC: no detail of anybody's. */
export const EVERYONE: Recipient = { id: '', email: '', name: '' };

export interface ComposedEmail {
  subject: string;
  /** The whole email in plain text. Gmail sends this for everything but an HTML template, so it reads as typed. */
  text: string;
  /** Null for a plain text email. */
  html: string | null;
}

const UNSUB_TAG = /\{unsubscribe_url\}/g;

/** An older template can hold a whole HTML page without being saved as HTML. */
export const isHtmlBody = ({ body, format }: Pick<Words, 'body' | 'format'>) => format === 'html' || /^\s*(<!DOCTYPE|<html)/i.test(body);

export function composeEmail(words: Words, to: Recipient, options: Options = {}): ComposedEmail {
  const { unsubscribeUrl, keepMissing } = options;
  // A subject is one line: a line break in a detail would end the header.
  const subject = mergeTags(words.subject, to, { keepMissing }).replace(/\s*[\r\n]+\s*/g, ' ').trim();
  const optOut = unsubscribeUrl ?? 'reply STOP';
  // Google can't tell us who opened its booking page, and the demo only knows who went in. Our own links know who looked.
  const written = withOurDemoLink(withOurBookingLink(words.body, to.id), to.id);

  if (isHtmlBody(words)) {
    const html = mergeTags(written, to, { html: true, keepMissing });
    return {
      subject,
      html: unsubscribeUrl ? html.replace(UNSUB_TAG, () => escapeHtml(optOut)) : html,
      text: htmlToText(html).replace(UNSUB_TAG, () => optOut),
    };
  }
  const body = mergeTags(written, to, { keepMissing }).replace(UNSUB_TAG, () => optOut).trim();
  if (words.format === 'text') return { subject, text: body, html: null };
  return { subject, text: letterText(body, to, options), html: letterHtml(body, to, options) };
}

// ── The Helm letter: the words between a greeting and Helm's signature. ──

const brand = () => ({
  founders: process.env.HELM_FOUNDER_LINE ?? 'Leah Potter & Nick Rini',
  role: 'Co-Founders, Helm Sports Labs',
  domain: process.env.HELM_DOMAIN ?? 'helmsportslabs.com',
});

function greeting(to: Recipient): string {
  const { last } = personName(knownName(to));
  return last ? `Coach ${last},` : 'Hi Coach,';
}

function letterText(body: string, to: Recipient, { unsubscribeUrl, postalAddress }: Options): string {
  const { founders, role, domain } = brand();
  const optOut = unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : 'Don’t want these emails? Reply STOP.';
  return [greeting(to), body, `Best,\n${founders}\n${role}\n${domain}`, [postalAddress, optOut].filter(Boolean).join('\n')].join('\n\n');
}

function letterHtml(body: string, to: Recipient, { unsubscribeUrl, postalAddress }: Options): string {
  const { founders, role, domain } = brand();
  const site = escapeHtml(domain);
  const lines = body
    .split('\n')
    .map((line) => (line.trim() === '' ? '<br/>' : `<p style="margin:0 0 12px 0;font-size:16px;line-height:25px;color:#3a3833;">${escapeHtml(line)}</p>`))
    .join('');
  const optOut = unsubscribeUrl
    ? `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#5f5b52;text-decoration:underline;">Unsubscribe</a>`
    : 'Don’t want these emails? Reply STOP.';

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#fffefb;font-family:'Instrument Sans','Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fffefb;">
    <tr><td align="center" style="padding:28px 24px 32px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
        <tr><td align="left">
          <p style="margin:0 0 16px 0;font-size:16px;line-height:25px;color:#1c1b18;">${escapeHtml(greeting(to))}</p>
          ${lines}
        </td></tr>
        <tr><td align="left" style="padding:16px 0 24px 0;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td valign="top" style="padding:3px 14px 0 0;"><img src="${LOGO_MARK}" alt="GolfHelm" width="48" height="48" style="display:block;border:0;" /></td>
            <td valign="top">
              <p style="margin:0;font-size:16px;line-height:23px;color:#1c1b18;font-weight:600;">${escapeHtml(founders)}</p>
              <p style="margin:0;font-size:14px;line-height:21px;color:#5f5b52;">${role}</p>
              <p style="margin:0;font-size:14px;line-height:21px;"><a href="https://${site}" style="color:#0b3a25;text-decoration:underline;">${site}</a></p>
            </td>
          </tr></table>
        </td></tr>
        <tr><td align="left" style="border-top:1px solid #d8d2c2;padding:14px 0 0 0;">
          <p style="margin:0;font-size:13px;line-height:20px;color:#5f5b52;">${[postalAddress && escapeHtml(postalAddress), optOut].filter(Boolean).join('<br/>')}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
