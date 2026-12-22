import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import { isOutOfDate, isUnclear } from '../cards/truth';

/** The bold line of a card whose write may have landed and could not be looked for. */
export const UNCLEAR_TITLE = 'Not sure this went through';
/** And of a card that can never go through while a new one can. */
export const STALE_TITLE = 'This card is out of date';
const STALE_WORDS = 'Things changed since this card was made. Ask again and it is prepared from what is true now.';

/** The last sentence of a reason, when it says what was not done: "The calendar did not answer. Nothing was saved." */
const LAST_NOTHING = /^([\s\S]*?)\s*\b(Nothing (?:was|changed|went)\b[^.!?]*[.!?])\s*$/;
const SAYS_NOTHING = /\bnothing (?:was|changed|went)\b|\bnobody was told\b/i;
/** A reason that says no more than a title such as "Couldn’t add the event" already does. */
const NO_REASON = /^That didn[’']t (?:go through|send|publish)\.?$/i;

/**
 * What a failed card says: one bold line, then the sentences of one quiet line.
 *
 * The server's sentence is the reason and usually ends by saying what was not done. In option A (`split`) the reason is what a coach
 * reads first, so it takes the bold line, and what was not done goes under it: in the card's own words when they say the same and more
 * ("Nothing was saved and nobody was told."), else in the server's. A card with a title of its own keeps the reason under it. It is
 * never said twice (RD-006 I-12), and never at all when nobody could check: then the server's sentence says where to look.
 */
export function failedWords(receipt: ActionReceipt, own: { nothing: string; title?: string; split: boolean }): { title: string; rest: string[] } {
  const said = receipt.summary.trim();
  // The server's sentence says what changed; the bold line is short, so the card reads at a glance.
  if (isOutOfDate(receipt)) return { title: STALE_TITLE, rest: [said || STALE_WORDS] };
  if (isUnclear(receipt)) return { title: UNCLEAR_TITLE, rest: said ? [said] : [] };
  if (!own.split) return { title: said, rest: SAYS_NOTHING.test(said) ? [] : [own.nothing] };
  const parts = LAST_NOTHING.exec(said);
  const why = parts ? parts[1]!.trim() : said;
  const tail = parts?.[2] ?? null;
  const nothing = tail ? (own.nothing.startsWith(tail.slice(0, -1)) ? own.nothing : tail) : SAYS_NOTHING.test(said) ? null : own.nothing;
  if (own.title) return { title: own.title, rest: [NO_REASON.test(why) ? '' : why, nothing ?? ''].filter(Boolean) };
  return why ? { title: why, rest: nothing ? [nothing] : [] } : { title: nothing ?? said, rest: [] };
}
