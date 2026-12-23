import { composeEmail, isHtmlBody, type Words } from '@/lib/crm/compose-email';
import { htmlToText } from '@/lib/crm/html-to-text';
import { mergeTags } from '@/lib/crm/merge-tags';
import type { Coach } from '../../crm-config';
import { recipientOf } from './recipients';

const GREETS = /^(?:hi|hello|hey|dear|good (?:morning|afternoon)|coach)\b/i;

/** How an email opens for each coach, "Hi Coach Reed,". Its first line where it greets nobody. */
export function greetingIn(words: Words): (coach: Coach) => string {
  // Helm writes the greeting of its own letter.
  if (words.format === 'plain' && !isHtmlBody(words)) return (coach) => composeEmail({ ...words, body: '' }, recipientOf(coach)).text.split('\n')[0]!;
  const lines = (isHtmlBody(words) ? htmlToText(words.body) : words.body).split('\n').map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => GREETS.test(l)) ?? lines[0] ?? '';
  return (coach) => mergeTags(line, recipientOf(coach));
}
