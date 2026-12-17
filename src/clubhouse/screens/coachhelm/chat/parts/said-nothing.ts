/**
 * RD-006 I-12: a message that already ends by saying what was not done ("Lost the connection. Nothing was saved.") needs no second
 * line saying the same thing. One shared test for the turn notice and the failed receipt, so the Ask page and quick chat agree.
 */
const ENDS_SAYING_NOTHING_HAPPENED = /\bNothing was (?:saved|changed|sent|created|posted)\.\s*$/;

export const saysNothingHappened = (text: string | null | undefined): boolean => !!text && ENDS_SAYING_NOTHING_HAPPENED.test(text);
