/**
 * One email to one coach, ready to go. Resend, the sequences, direct Gmail, Gmail's own window and the preview all
 * build it here. Each used to build its own: an HTML template left one of them as raw code, and Gmail sent a Helm
 * letter without its greeting or signature.
 */
import type { TemplateFormat } from '@/app/golf/actions/crm-templates';
import { withOurBookingLink } from './booking-link';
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
  // Google can't tell us who opened its booking page. Our own link can.
  const written = withOurBookingLink(words.body, to.id);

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
  logo: process.env.HELM_LOGO_URL ?? 'https://helmsportslabs.com/helm-golf-logo-transparent.png',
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
  const { logo, founders, role, domain } = brand();
  const site = escapeHtml(domain);
  const lines = body
    .split('\n')
    .map((line) => (line.trim() === '' ? '<br/>' : `<p style="margin:0 0 12px 0;line-height:1.6;color:#44403c;font-size:15px;">${escapeHtml(line)}</p>`))
    .join('');
  const optOut = unsubscribeUrl
    ? `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#78716c;text-decoration:underline;">Unsubscribe</a>`
    : 'Don’t want these emails? Reply STOP.';

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f5f5f4;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
        <tr><td style="padding:32px 32px 0 32px;">
          <p style="margin:0 0 16px 0;font-size:15px;color:#1c1917;font-weight:600;">${escapeHtml(greeting(to))}</p>
        </td></tr>
        <tr><td style="padding:0 32px 32px 32px;">
          ${lines}
        </td></tr>
        <tr><td style="padding:0 32px 32px 32px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr><td style="border-top:1px solid #e7e5e4;padding-top:20px;">
              <table cellpadding="0" cellspacing="0"><tr>
                <td style="vertical-align:top;padding-right:14px;">
                  <img src="${escapeHtml(logo)}" alt="GolfHelm" width="44" height="36" style="display:block;border:0;" />
                </td>
                <td style="vertical-align:top;">
                  <p style="margin:0 0 2px 0;font-size:15px;color:#44403c;line-height:1.5;">Best,</p>
                  <p style="margin:0 0 2px 0;font-size:15px;color:#1c1917;font-weight:600;line-height:1.5;">${escapeHtml(founders)}</p>
                  <p style="margin:0 0 4px 0;font-size:13px;color:#78716c;line-height:1.5;">${role}</p>
                  <p style="margin:0;font-size:13px;line-height:1.5;">
                    <a href="https://${site}" style="color:#16A34A;text-decoration:none;font-weight:500;">${site}</a>
                    <span style="color:#d6d3d1;margin:0 6px;">|</span>
                    <a href="mailto:admin@${site}" style="color:#78716c;text-decoration:none;">admin@${site}</a>
                  </p>
                </td>
              </tr></table>
            </td></tr>
          </table>
        </td></tr>
      </table>
      <p style="margin:16px 0 0 0;font-size:12px;line-height:1.5;color:#78716c;">${[postalAddress && escapeHtml(postalAddress), optOut].filter(Boolean).join('<br/>')}</p>
    </td></tr>
  </table>
</body>
</html>`;
}
