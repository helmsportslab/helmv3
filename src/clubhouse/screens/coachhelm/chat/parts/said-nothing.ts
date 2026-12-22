/**
 * RD-006 I-12: a message that already ends by saying what was not done ("Lost the connection. Nothing was saved.") needs no second
 * line saying the same thing. The turn notice's test; a failed card has more to weigh, and its words are in `failed-words.ts`.
 */
const ENDS_SAYING_NOTHING_HAPPENED = /\bNothing was (?:saved|changed|sent|created|posted)\.\s*$/;

export const saysNothingHappened = (text: string | null | undefined): boolean => !!text && ENDS_SAYING_NOTHING_HAPPENED.test(text);
