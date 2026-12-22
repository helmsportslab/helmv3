/**
 * What an answer says in its sender's own words, and whether it asks us to stop. Our emails say "reply STOP", and mail
 * apps with an unsubscribe button send us a message with that as its subject.
 */

/** Where the email being answered starts: "On Monday … wrote:", Outlook's "From: … Sent: …", or a line quoted with ">". */
const ANSWERED = /^[ \t]*(?:On\b[^\n]{3,200}(?:\n[^\n]{0,200})?\bwrote:|-{2,} ?(?:Original Message|Forwarded message) ?-{2,}|\*?From:\*?[^\n]+\n+[ \t]*\*?(?:Sent|Date|To):|>)/im;

/** An answer without the email under it. `rest` is that email. */
export function ownWords(text: string | null): { own: string; rest: string } {
  const all = (text ?? '').replace(/\r\n?/g, '\n').trim();
  const at = all.search(ANSWERED);
  if (at < 0) return { own: all, rest: '' };
  // Trimmed first, so the pattern ends in one thing only. Two that both match a space take minutes on a long run of them.
  const above = all.slice(0, at).trimEnd().replace(/\n[ \t]*_{5,}$/, '').trim();
  if (above) return { own: above, rest: all.slice(at) };
  // Written underneath instead.
  const under = all.replace(ANSWERED, '>').split('\n').filter((line) => !/^\s*>/.test(line)).join('\n').trim();
  return under ? { own: under, rest: all } : { own: all, rest: '' };
}

/** A whole line that says only this: "STOP", "Please remove me." */
const ONLY = /^(?:please,? )?(?:stop|unsubscribe|remove|opt[ -]?out)(?: (?:stop|me|us|please|now|all|e-?mails?|thanks|thank you))*[ .!]*$/i;

const ASKS = new RegExp(
  [
    String.raw`\bunsubscribe (?:me|us|my)\b`,
    String.raw`\b(?:remove|take) (?:me|us|my (?:name|e-?mail|address|info|information))(?: address)? (?:off|from)\b.{0,40}\b(?:lists?|e-?mails?|mailings?|database)\b`,
    String.raw`\bstop (?:e-?mailing|contacting|messaging|writing(?: to)?)(?: me| us)?(?:[ ,.!]*(?:$|[.!])| (?:please|again|any ?more|about))`,
    String.raw`\bstop sending (?:me|us|these|this|them|e-?mails?)\b`,
    String.raw`\b(?:do not|don['’]?t|never) (?:e-?mail|contact|message|write to) (?:me|us)(?: again| any ?more| further| about this)?\s*(?:[.!]|\n\n|$)`,
    String.raw`\bno (?:more|further) e-?mails?\b`,
    String.raw`\bopt (?:me|us) out\b`,
    String.raw`\bI(?:['’]d| would)? (?:like|want|wish) to (?:opt[ -]?out|unsubscribe)\b`,
  ].join('|'),
  'i',
);

/** "Please don't stop emailing me" is the opposite. */
const DONT_STOP = /\b(?:don['’]?t|do not|never) stop\b/gi;

/** Nobody asks this far down, and anybody can send a message of any length. */
const MOST_READ = 64 * 1024;

/**
 * Whether someone asks us to stop writing to them. Only their own words count, because the email they answered says
 * "reply STOP" itself. `text` null looks at the subject alone, which is right for mail a machine wrote.
 */
export function asksToStop({ subject, text }: { subject: string | null; text: string | null }): boolean {
  if (ONLY.test((subject ?? '').replace(/^(?:\s*re:)+/i, '').trim())) return true;
  const { own } = ownWords(text && text.slice(0, MOST_READ));
  // "STOP" on top, or under a greeting. Further down it can be a link in a signature.
  return own.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 2).some((line) => ONLY.test(line)) || ASKS.test(own.replace(DONT_STOP, ' '));
}
