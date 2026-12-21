/**
 * CoachHelm chat: the one line a coach reads while the model thinks.
 *
 * With `thinking.display: 'titles'` the API streams short titles of what the model is working on. They are written to be
 * shown, but by a model that has our instructions in front of it, so a title is dropped when it is about our own workings
 * and not about golf: the line before it simply stays. A title is never kept: it is the state of a wait, not a record.
 */

/** One row, whose words change. The turn drops it before it is stored. */
export const TITLE_ROW_ID = 'thinking-title';
const TITLE_MAX_CHARS = 90;

/** Our workings: the prompt, the rules of writing, tools, code and ids. Not "rules" alone: golf has some. */
const WORKINGS = /\b(?:system|instructions?|prompts?|polic(?:y|ies)|formatting|sentences?|wording|tools?|functions?|schemas?|json|api|ids?|app_note|users?|assistant)\b|[_`{}[\]<>]|[0-9a-f]{8}-/i;

/** A title as the coach may see it, or null to leave the line as it was. */
export function titleForScreen(raw: string): string | null {
  const title = raw.replace(/\s+/g, ' ').trim().replace(/[.…:]+$/, '');
  return !title || title.length > TITLE_MAX_CHARS || WORKINGS.test(title) ? null : title;
}
