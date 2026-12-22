/**
 * Deterministic spam-compliance linting for CRM email templates.
 *
 * Pure + synchronous so the template editor can re-lint on every keystroke.
 * Two kinds of checks:
 *  - CAN-SPAM structural requirements (unsubscribe path, postal address,
 *    non-deceptive subject) — these FAIL when missing.
 *  - Deliverability heuristics (trigger vocabulary, caps/exclamation density,
 *    link balance, thin content) — these WARN; they hurt inbox placement but
 *    aren't legal requirements.
 *
 * Merge tags ({first_name} etc.) are validated against the known tag set —
 * an unknown tag FAILS because it would render as literal braces in a send.
 */

export type ComplianceLevel = 'pass' | 'warn' | 'fail';

export interface ComplianceCheck {
  id: string;
  level: ComplianceLevel;
  label: string;
  detail: string;
}

export interface ComplianceReport {
  verdict: ComplianceLevel;
  /** 0-100; fails weigh 25, warns weigh 10. */
  score: number;
  checks: ComplianceCheck[];
}

import { MERGE_TOKENS, SERVER_TOKENS } from '@/lib/crm/merge-tags';

/** Every tag the send pipeline resolves — canonical client tokens plus the
    server-resolved ones ({unsubscribe_url} becomes the real link on send). */
export const KNOWN_MERGE_TAGS: ReadonlySet<string> = new Set<string>([
  ...MERGE_TOKENS,
  ...SERVER_TOKENS,
]);

const SPAM_TRIGGER_PATTERNS: Array<{ re: RegExp; phrase: string }> = [
  { re: /\bact now\b/i, phrase: 'act now' },
  { re: /\blimited[- ]time\b/i, phrase: 'limited time' },
  { re: /\b100% (free|guaranteed)\b/i, phrase: '100% free/guaranteed' },
  { re: /\brisk[- ]free\b/i, phrase: 'risk-free' },
  { re: /\bno obligation\b/i, phrase: 'no obligation' },
  { re: /\bwinner\b/i, phrase: 'winner' },
  { re: /\bcash bonus\b/i, phrase: 'cash bonus' },
  { re: /\$\$\$/, phrase: '$$$' },
  { re: /\bclick here\b/i, phrase: 'click here' },
  { re: /\burgent\b/i, phrase: 'urgent' },
  { re: /\bbuy now\b/i, phrase: 'buy now' },
  { re: /\bfree trial\b/i, phrase: 'free trial' },
  { re: /\bdouble your\b/i, phrase: 'double your' },
  { re: /\bmake money\b/i, phrase: 'make money' },
  { re: /\bexclusive deal\b/i, phrase: 'exclusive deal' },
];

/**
 * Strip HTML to comparable text for WORD COUNTING (crude but deterministic —
 * no DOM needed). NOT a sanitizer: the output is never rendered, only counted.
 * End tags tolerate whitespace (`</script >`), and the catch-all tag strip
 * below removes any fragment the block patterns miss.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function check(
  id: string,
  level: ComplianceLevel,
  label: string,
  detail: string,
): ComplianceCheck {
  return { id, level, label, detail };
}

export function lintTemplate(input: {
  subject: string;
  body: string;
  format: 'plain' | 'html' | 'text';
}): ComplianceReport {
  const { subject, format } = input;
  const isHtml = format === 'html';
  const bodyText = isHtml ? htmlToText(input.body) : input.body;
  const combined = `${subject}\n${bodyText}`;
  const checks: ComplianceCheck[] = [];

  // ── CAN-SPAM: opt-out path ────────────────────────────────────────────────
  const hasOptOut =
    /unsubscribe|opt[- ]?out|stop receiving|no longer (wish|want) to (receive|hear)|reply\s+(with\s+)?["“']?(stop|no)\b/i.test(
      combined,
    );
  checks.push(
    hasOptOut
      ? check('opt-out', 'pass', 'Way to unsubscribe', 'There’s a way to stop these emails.')
      : check(
          'opt-out',
          'fail',
          'Way to unsubscribe',
          'The law asks for a way to stop these emails. Link {unsubscribe_url}, or write "Reply STOP".',
        ),
  );

  // ── CAN-SPAM: physical postal address ─────────────────────────────────────
  const hasAddress =
    /\b\d{1,6}\s+[A-Za-z0-9.'\- ]{3,40}\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|suite|ste|floor)\b/i.test(
      combined,
    ) || /\b[A-Z][a-z]+,?\s+(?:[A-Z]{2})\s+\d{5}(?:-\d{4})?\b/.test(combined);
  checks.push(
    hasAddress
      ? check('address', 'pass', 'Postal address', 'Your postal address is there.')
      : check(
          'address',
          'fail',
          'Postal address',
          'The law asks for your postal address in every sales email.',
        ),
  );

  // ── CAN-SPAM: non-deceptive subject ───────────────────────────────────────
  const fakeThread = /^\s*(re|fwd?):/i.test(subject);
  checks.push(
    fakeThread
      ? check(
          'subject-honesty',
          'fail',
          'Honest subject',
          '"Re:" or "Fwd:" on a first email pretends you already talked. The law forbids misleading subjects.',
        )
      : check('subject-honesty', 'pass', 'Honest subject', 'It doesn’t pretend to be a reply.'),
  );

  // ── Merge-tag hygiene ─────────────────────────────────────────────────────
  const tags = [...combined.matchAll(/\{([a-z0-9_]+)\}/gi)].map((m) => m[1]!.toLowerCase());
  const unknownTags = [...new Set(tags.filter((t) => !KNOWN_MERGE_TAGS.has(t)))];
  checks.push(
    unknownTags.length === 0
      ? check('merge-tags', 'pass', 'Filled-in details', tags.length ? 'Every {detail} can be filled in.' : 'Nothing to fill in.')
      : check(
          'merge-tags',
          'fail',
          'Filled-in details',
          `Coaches would see these as written: ${unknownTags.map((t) => `{${t}}`).join(', ')}.`,
        ),
  );

  // ── Subject length ────────────────────────────────────────────────────────
  if (!subject.trim()) {
    checks.push(check('subject-length', 'fail', 'Subject length', 'There’s no subject yet.'));
  } else if (subject.length > 70) {
    checks.push(
      check(
        'subject-length',
        'warn',
        'Subject length',
        `${subject.length} characters. Past 70, inboxes cut it off and filters trust it less.`,
      ),
    );
  } else {
    checks.push(check('subject-length', 'pass', 'Subject length', `${subject.length} characters.`));
  }

  // ── Trigger vocabulary ────────────────────────────────────────────────────
  const hits = SPAM_TRIGGER_PATTERNS.filter(({ re }) => re.test(combined)).map((h) => h.phrase);
  checks.push(
    hits.length === 0
      ? check('trigger-words', 'pass', 'Spammy phrases', 'None of the usual ones.')
      : check(
          'trigger-words',
          hits.length >= 3 ? 'fail' : 'warn',
          'Spammy phrases',
          `Found: ${hits.join(', ')}.`,
        ),
  );

  // ── Caps / exclamation density ────────────────────────────────────────────
  const letters = combined.replace(/[^A-Za-z]/g, '');
  const capsRatio = letters.length >= 20 ? combined.replace(/[^A-Z]/g, '').length / letters.length : 0;
  const exclamations = (combined.match(/!/g) ?? []).length;
  if (capsRatio > 0.3 || exclamations >= 4) {
    checks.push(
      check(
        'shouting',
        'warn',
        'Capitals and exclamation marks',
        `${Math.round(capsRatio * 100)}% capitals and ${exclamations} exclamation marks. Filters read that as shouting.`,
      ),
    );
  } else {
    checks.push(check('shouting', 'pass', 'Capitals and exclamation marks', 'Reads like normal writing.'));
  }

  // ── Body substance ────────────────────────────────────────────────────────
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  if (wordCount === 0) {
    checks.push(check('substance', 'fail', 'Length', 'There’s no message yet.'));
  } else if (wordCount < 35) {
    checks.push(
      check(
        'substance',
        'warn',
        'Length',
        `${wordCount} words. Very short emails look like spam and rarely get an answer.`,
      ),
    );
  } else {
    checks.push(check('substance', 'pass', 'Length', `${wordCount} words.`));
  }

  // ── HTML-specific: link balance + insecure links + image-only ─────────────
  if (isHtml) {
    const links = [...input.body.matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi)].map((m) => m[1]!);
    const insecure = links.filter((href) => /^http:\/\//i.test(href));
    checks.push(
      insecure.length === 0
        ? check('link-security', 'pass', 'Safe links', links.length ? 'All links are https.' : 'No links.')
        : check(
            'link-security',
            'warn',
            'Safe links',
            `${insecure.length === 1 ? 'One link starts' : `${insecure.length} links start`} with http, not https. Filters distrust those.`,
          ),
    );

    if (links.length > 0 && wordCount / links.length < 15) {
      checks.push(
        check(
          'link-balance',
          'warn',
          'Number of links',
          `${links.length} links in ${wordCount} words. Emails full of links do worse.`,
        ),
      );
    } else {
      checks.push(check('link-balance', 'pass', 'Number of links', `${links.length} in total.`));
    }

    const hasImages = /<img\s/i.test(input.body);
    if (hasImages && wordCount < 25) {
      checks.push(
        check(
          'image-only',
          'warn',
          'Pictures and text',
          'Mostly pictures and hardly any text, which is how spam often looks.',
        ),
      );
    } else {
      checks.push(check('image-only', 'pass', 'Pictures and text', 'Enough text beside the pictures.'));
    }
  }

  // ── Verdict + score ───────────────────────────────────────────────────────
  const fails = checks.filter((c) => c.level === 'fail').length;
  const warns = checks.filter((c) => c.level === 'warn').length;
  const verdict: ComplianceLevel = fails > 0 ? 'fail' : warns > 0 ? 'warn' : 'pass';
  const score = Math.max(0, 100 - fails * 25 - warns * 10);

  return { verdict, score, checks };
}
