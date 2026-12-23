/**
 * What to look at in an email before it goes out. Pure, so an editor can run it on every keystroke.
 *  - What the law asks of outreach (a way out, a postal address, an honest subject) FAILS when it is missing.
 *  - What makes a filter call it spam (stock phrases, shouting, links, hardly any text) WARNS.
 *  - What would read wrong to some coaches: a detail they don't have, a claim that isn't true of their conference,
 *    a greeting that comes twice. These need the format, or the people it could go to.
 * Where the fix is one thing, the check carries it.
 */
import { escapeHtml, MERGE_TOKENS, SERVER_TOKENS, tagsIn, type MergeToken } from '@/lib/crm/merge-tags';
import { addressesIn, hasPostalAddress } from '@/lib/crm/postal-address';

export type ComplianceLevel = 'pass' | 'warn' | 'fail';

/** The email with the problem gone. */
export interface Fix {
  label: string;
  subject?: string;
  body?: string;
}

/** `draft` with the fix made. */
export const withFix = <D extends { subject: string; body: string }>(draft: D, fix: Pick<Fix, 'subject' | 'body'> | undefined): D => ({
  ...draft,
  subject: fix?.subject ?? draft.subject,
  body: fix?.body ?? draft.body,
});

export interface ComplianceCheck {
  id: string;
  level: ComplianceLevel;
  label: string;
  detail: string;
  fix?: Fix;
}

/** The coaches it could go to, counted. */
export interface Audience {
  total: number;
  /** How many have nothing on file for a detail. */
  missing: Partial<Record<MergeToken, number>>;
  /** How many have a customer in their conference. */
  nearCustomers: number;
}

export interface LintInput {
  subject: string;
  body: string;
  format: 'plain' | 'html' | 'text';
  /** For someone you're already talking to, so the rules for outreach don't apply. */
  conversation?: boolean;
  /** From Settings. A Helm letter carries it by itself. */
  postalAddress?: string;
  audience?: Audience;
}

export interface ComplianceReport {
  verdict: ComplianceLevel;
  /** 0-100; fails weigh 25, warns weigh 10. */
  score: number;
  checks: ComplianceCheck[];
}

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

/** What to say to a coach who doesn't have the detail. Nothing for a last name: "Hi Coach {last_name}," is a greeting without it. */
const OTHERWISE: Partial<Record<MergeToken, string>> = {
  name: 'Coach',
  first_name: 'Coach',
  last_name: '',
  title: 'coach',
  school: 'your school',
  conference: 'your conference',
  division: 'your division',
  program: 'golf',
  current_software: 'what you use now',
  competitor: 'what you use now',
};

/** Gives each of these details words to use where there is none: `{conference}` becomes `{conference|your conference}`. */
export const withOtherwise = (tokens: readonly string[], text: string): string =>
  tokens.reduce((out, token) => {
    const words = OTHERWISE[token as MergeToken];
    return words === undefined ? out : out.replaceAll(`{${token}}`, `{${token}|${words}}`);
  }, text);

/** A line that only greets: "Hi {name}," and not "Hi Coach, a quick question". */
const GREETING = /^\s*(?:(?:hi|hello|hey|dear|good (?:morning|afternoon))\b[^\n,]{0,40}|coach [^\n,]{1,30}),?[ \t]*(?:\n|$)/i;
const SIGN_OFF = /\n[ \t]*(?:best|best regards|kind regards|regards|thanks|thank you|many thanks|sincerely|cheers|talk soon),?[ \t]*(?:\n[^\n]{0,60}){0,4}\s*$/i;
/** True on the day it was written. */
const GOES_STALE = /\b(?:since (?:we )?launch(?:ing|ed)(?: last \w+)?|(?:just|recently) launched|last (?:week|month)|this (?:fall|autumn|winter|spring|summer|semester))\b/i;
const PEOPLE = /\b(?:programs?|teams?|schools?|coaches|colleges)\b/i;
const ALREADY = /\b(?:us(?:e|es|ing|ed)|run(?:s|ning)?|switch(?:ed|ing)|join(?:ed|ing)|already|working with|on board|trust)\b/i;

/** Adds a line at the end: in a page of HTML, inside it. */
function withLine(body: string, isHtml: boolean, line: string, html = line): string {
  if (!isHtml) return `${body.trimEnd()}\n\n${line}`;
  const p = `<p style="margin:16px 0 0;font-size:12px;color:#78716c;">${html}</p>`;
  const end = body.toLowerCase().lastIndexOf('</body>');
  return end < 0 ? `${body}\n${p}` : `${body.slice(0, end)}${p}\n${body.slice(end)}`;
}

export function lintTemplate(input: LintInput): ComplianceReport {
  const { subject, format, conversation = false, postalAddress = '', audience } = input;
  const isHtml = format === 'html';
  /** Helm ends a letter with a way out and, once it is saved in Settings, the address. */
  const isLetter = format === 'plain';
  const bodyText = isHtml ? htmlToText(input.body) : input.body;
  const combined = `${subject}\n${bodyText}`;
  const checks: ComplianceCheck[] = [];
  const written = input.body.trim().length > 0;

  // ── CAN-SPAM: opt-out path ────────────────────────────────────────────────
  const hasOptOut =
    /unsubscribe|opt[- ]?out|stop receiving|no longer (wish|want) to (receive|hear)|don[’']t want these emails|(reply|write)\s+(with\s+)?["“']?(stop|no)\b/i.test(
      combined,
    ) || /\{unsubscribe_url\}/.test(input.body);
  checks.push(
    hasOptOut || isLetter || conversation
      ? check(
          'opt-out',
          'pass',
          'Way to unsubscribe',
          hasOptOut ? 'There’s a way to stop these emails.' : isLetter ? 'Helm puts one under its signature.' : 'You’re already talking, so they can just tell you.',
        )
      : {
          ...check('opt-out', 'fail', 'Way to unsubscribe', 'The law asks for a way to stop these emails. Link {unsubscribe_url}, or write "Reply STOP".'),
          ...(written && {
            fix: { label: 'Add one', body: withLine(input.body, isHtml, 'If you’d rather not hear from me, reply STOP.', '<a href="{unsubscribe_url}" style="color:#78716c;">Unsubscribe</a>') },
          }),
        },
  );

  // ── CAN-SPAM: physical postal address ─────────────────────────────────────
  const others = postalAddress ? addressesIn(input.body).filter((a) => a !== postalAddress) : [];
  const asWritten = isHtml ? escapeHtml(postalAddress) : postalAddress;
  const hasAddress = (postalAddress !== '' && combined.includes(postalAddress)) || hasPostalAddress(combined);
  const letterHasIt = isLetter && postalAddress !== '';
  checks.push(
    others.length > 0
      ? {
          ...check('address', 'warn', 'Postal address', `It says ${others.map((a) => `“${a}”`).join(' and ')}, and Settings says “${postalAddress}”.`),
          fix: { label: 'Use the one in Settings', body: others.reduce((out, a) => out.replaceAll(a, asWritten), input.body) },
        }
    : hasAddress || letterHasIt || conversation
      ? check(
          'address',
          'pass',
          'Postal address',
          hasAddress ? 'Your postal address is there.' : letterHasIt ? 'Helm puts yours under its signature.' : 'Only outreach needs one.',
        )
      : {
          ...check(
            'address',
            'fail',
            'Postal address',
            `The law asks for your postal address in every sales email.${postalAddress ? '' : ' Save yours in Settings and Helm can add it.'}`,
          ),
          ...(written && postalAddress && {
            fix: { label: 'Add mine', body: withLine(input.body, isHtml, asWritten) },
          }),
        },
  );

  // ── CAN-SPAM: non-deceptive subject ───────────────────────────────────────
  const fakeThread = !conversation && /^\s*(re|fwd?):/i.test(subject);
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
  const tags = [...combined.matchAll(/\{([^{}\n]{1,80})\}/g)].map((m) => ({ whole: m[0], token: m[1]!.split('|')[0]! }));
  const unknownTags = [...new Set(tags.filter((t) => !KNOWN_MERGE_TAGS.has(t.token)).map((t) => t.whole))];
  checks.push(
    unknownTags.length === 0
      ? check('merge-tags', 'pass', 'Filled-in details', tags.length ? 'Every {detail} can be filled in.' : 'Nothing to fill in.')
      : check('merge-tags', 'fail', 'Filled-in details', `Coaches would see ${unknownTags.length === 1 ? 'this' : 'these'} as written: ${unknownTags.join(', ')}.`),
  );

  // ── What some coaches would read wrong ────────────────────────────────────
  if (audience && audience.total > 0) {
    const bare = [...new Set(tagsIn(`${subject}\n${input.body}`).filter((t) => t.otherwise === null).map((t) => t.token))] as MergeToken[];
    const gaps = bare.filter((token) => (audience.missing[token] ?? 0) > 0);
    if (gaps.length > 0) {
      const fixable = gaps.some((token) => OTHERWISE[token] !== undefined);
      checks.push({
        ...check(
          'gaps',
          'warn',
          'Details some coaches don’t have',
          `${gaps.map((t) => `${audience.missing[t]!.toLocaleString()} have no ${t.replace(/_/g, ' ')}`).join(', ')}, of ${audience.total.toLocaleString()} coaches. Their email would have a blank there.`,
        ),
        ...(fixable && { fix: { label: 'Add words for them', subject: withOtherwise(gaps, subject), body: withOtherwise(gaps, input.body) } }),
      });
    } else if (bare.length > 0) {
      checks.push(check('gaps', 'pass', 'Details some coaches don’t have', 'Every coach has the details it uses.'));
    }
    const claim = bodyText.split(/[.!?\n]/).find((line) => /\{conference/.test(line) && PEOPLE.test(line) && ALREADY.test(line));
    if (claim && audience.nearCustomers < audience.total) {
      checks.push(
        check(
          'conference-claim',
          'warn',
          'True for everyone it goes to',
          `“${claim.trim().slice(0, 80)}” is only true for ${audience.nearCustomers.toLocaleString()} of ${audience.total.toLocaleString()} coaches: nobody else has a customer in their conference.`,
        ),
      );
    }
  }
  if (isLetter && (GREETING.test(input.body) || SIGN_OFF.test(input.body))) {
    const twice = [GREETING.test(input.body) && 'greeting', SIGN_OFF.test(input.body) && 'sign-off'].filter(Boolean).join(' and ');
    checks.push({
      ...check('twice', 'warn', 'Said twice', `Helm’s letter has its own greeting and signature, so coaches would read your ${twice} as well.`),
      fix: { label: 'Take mine out', body: input.body.replace(GREETING, '').replace(SIGN_OFF, '').trim() },
    });
  }
  const stale = combined.match(GOES_STALE)?.[0];
  if (stale) checks.push(check('stale', 'warn', 'Goes out of date', `“${stale}” is wrong by the time a later coach reads it.`));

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
  } else if (wordCount < 35 && !conversation) {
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

  // ── Links in plain writing ────────────────────────────────────────────────
  if (!isHtml) {
    const links = input.body.match(/https?:\/\/\S+/gi) ?? [];
    const short = links.find((l) => /\/\/(bit\.ly|tinyurl\.com|goo\.gl|t\.co|ow\.ly|rebrand\.ly)\//i.test(l));
    checks.push(
      short || links.length > 3
        ? check('links', 'warn', 'Links', short ? 'A shortened link hides where it goes, which filters distrust. Use the real one.' : `${links.length} links. One or two is plenty in an email you typed.`)
        : check('links', 'pass', 'Links', links.length === 0 ? 'No links.' : `${links.length} in total.`),
    );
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
