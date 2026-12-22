import { describe, expect, it } from 'vitest';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import { failedWords, STALE_TITLE, UNCLEAR_TITLE } from '../failed-words';

const failed = (summary: string, over: Partial<ActionReceipt> = {}): ActionReceipt => ({ status: 'failed', action: 'Add to calendar', summary, created: [], notifications: [], partial_failures: [], retryable: true, at: '2026-12-22T12:00:00.000Z', ...over });
const NOBODY = 'Nothing was saved and nobody was told.';
const a = (summary: string, nothing = NOBODY, title?: string) => failedWords(failed(summary), { nothing, title, split: true });

describe('what a failed card says', () => {
  it('sets the reason in the bold line and what was not done under it, once', () => {
    expect(a('Only coaches on this team can set up tournaments. Nothing was saved and nobody was told.')).toEqual({ title: 'Only coaches on this team can set up tournaments.', rest: [NOBODY] });
    expect(a('That didn’t go through. Nothing was saved.', 'Nothing was saved.')).toEqual({ title: 'That didn’t go through.', rest: ['Nothing was saved.'] });
  });

  it('uses the card’s own words when they say the same and more, else the server’s', () => {
    expect(a('The calendar did not answer. Nothing was saved.').rest).toEqual([NOBODY]);
    expect(a('The calendar did not answer. Nothing was cancelled and nobody was told.', 'Nothing was changed.').rest).toEqual(['Nothing was cancelled and nobody was told.']);
    expect(a('With the earlier note this passes 2000 characters. Nothing was changed; shorten the new note.', 'Nothing was saved.')).toEqual({ title: 'With the earlier note this passes 2000 characters.', rest: ['Nothing was changed; shorten the new note.'] });
  });

  it('adds the line when the server’s sentence does not say it, and not when it says it part way', () => {
    expect(a('The focus area was not created. Jonah already has one on putting.', 'Nothing was saved.')).toEqual({ title: 'The focus area was not created. Jonah already has one on putting.', rest: ['Nothing was saved.'] });
    expect(a('The time on the card has passed. Nothing was changed. Ask for a later time.', 'Nothing was changed.').rest).toEqual([]);
  });

  it('keeps the server’s reason under a title of the card’s own', () => {
    expect(a('The calendar did not answer. Nothing was saved.', NOBODY, 'Couldn’t add the event')).toEqual({ title: 'Couldn’t add the event', rest: ['The calendar did not answer.', NOBODY] });
    // A reason that only repeats the title is left out.
    expect(a('That didn’t go through. Nothing was saved.', NOBODY, 'Couldn’t add the event')).toEqual({ title: 'Couldn’t add the event', rest: [NOBODY] });
  });

  it('never claims either way when nobody could check, whatever title the card has', () => {
    const said = 'The calendar did not answer. I could not check whether anything was saved: look in the Calendar before trying again.';
    for (const split of [true, false]) {
      expect(failedWords(failed(said, { outcome_unknown: true, retryable: false }), { nothing: NOBODY, title: 'Couldn’t add the event', split })).toEqual({ title: UNCLEAR_TITLE, rest: [said] });
    }
  });

  it('says a card is out of date in a few words, with what changed under it', () => {
    const stale = (summary: string) => failedWords(failed(summary, { error: 'card_out_of_date', retryable: false }), { nothing: NOBODY, title: 'Couldn’t add the event', split: true });
    expect(stale('It can no longer be confirmed. Nothing was saved.')).toEqual({ title: STALE_TITLE, rest: ['It can no longer be confirmed. Nothing was saved.'] });
    expect(stale('').rest).toEqual(['Things changed since this card was made. Ask again and it is prepared from what is true now.']);
  });

  it('in the older look the whole sentence is bold, with the line added only when it is missing', () => {
    const old = (summary: string) => failedWords(failed(summary), { nothing: 'Nothing was saved.', split: false });
    expect(old('Tasks didn’t answer.')).toEqual({ title: 'Tasks didn’t answer.', rest: ['Nothing was saved.'] });
    expect(old('Tasks didn’t answer. Nothing was saved.').rest).toEqual([]);
    expect(old('The standings changed. Nothing was confirmed and nobody was told.').rest).toEqual([]);
  });
});
