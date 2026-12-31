import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { failedEarlier } from '../../../../data/coachhelm-chat-error';
import { failedTurnNote } from '../../../../data/coachhelm-chat-thread';

/** Full check, 31 Dec 2026: an answer that failed offered Try again until the chat was opened again; then only its words were left. */
const user = { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Who is slipping?' }] } as unknown as UIMessage;
const answer = (data?: object) => ({ id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Eli' }, ...(data ? [{ type: 'data-turn-incomplete', data }] : [])] }) as unknown as UIMessage;

describe('a chat opened on an answer that failed', () => {
  it('gives the failure’s own words with a way to try again', () => {
    const note = failedTurnNote([user, answer({ kind: 'model', note: 'The answer stopped before it finished.' })]);
    expect(note).toEqual({ note: 'The answer stopped before it finished.', kind: 'model' });
    expect(failedEarlier(note)).toEqual({ message: 'The answer stopped before it finished.', recovery: 'retry' });
  });

  it('an answer that ran too long is not offered again: the same question would run too long again', () => {
    expect(failedEarlier(failedTurnNote([user, answer({ kind: 'truncated', note: 'That answer ran too long to finish.' })]))).toEqual({ message: 'That answer ran too long to finish.', recovery: 'none' });
  });

  it('a failure saved without words still says something', () => {
    expect(failedTurnNote([user, answer({ kind: 'model', note: ' ' })])).toBeTruthy();
  });

  it('nothing for an answer that finished, one the person stopped, or a failure they have since asked past', () => {
    expect(failedTurnNote([user, answer()])).toBeNull();
    expect(failedTurnNote([user, answer({ stopped: true })])).toBeNull();
    expect(failedTurnNote([user, answer({ kind: 'model', note: 'Stopped.' }), user])).toBeNull();
    expect(failedEarlier(null)).toBeNull();
  });
});
