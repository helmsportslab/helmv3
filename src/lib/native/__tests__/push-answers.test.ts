// @vitest-environment jsdom
/** Accept and Reply on a notification (lib/native/push-answers.ts): which pushes get buttons, and what a button asks. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerablePush,
  parkPushAnswer,
  PUSH_ACTION,
  PUSH_ANSWER_EVENT,
  PUSH_CATEGORY,
  pushAnswerFrom,
  takePushAnswer,
} from '../push-answers';

beforeEach(() => sessionStorage.clear());

describe('answerablePush', () => {
  it('offers Accept for an event and Reply for a message, naming the item and the recipient', () => {
    expect(answerablePush('event_rsvp_reminder', { eventId: 'e1' }, 'u1')).toEqual({ category: PUSH_CATEGORY.event, data: { eventId: 'e1', forUser: 'u1' } });
    expect(answerablePush('new_message', { conversationId: 'c1' }, 'u1')).toEqual({ category: PUSH_CATEGORY.message, data: { conversationId: 'c1', forUser: 'u1' } });
  });

  it('offers nothing without the item, for other pushes, or for an id that is not one', () => {
    expect(answerablePush('event_rsvp_reminder', {}, 'u1')).toBeNull();
    expect(answerablePush('new_message', { conversationId: 'a b' }, 'u1')).toBeNull();
    expect(answerablePush('team_announcement', { eventId: 'e1', conversationId: 'c1' }, 'u1')).toBeNull();
    expect(answerablePush('new_message', { conversationId: 'c1' }, '')).toBeNull();
  });
});

describe('pushAnswerFrom', () => {
  it('reads Accept and a typed Reply', () => {
    expect(pushAnswerFrom(PUSH_ACTION.accept, undefined, { eventId: 'e1', forUser: 'u1' })).toEqual({ kind: 'accept', eventId: 'e1', forUser: 'u1' });
    expect(pushAnswerFrom(PUSH_ACTION.reply, '  On my way  ', { conversationId: 'c1', forUser: 'u1' })).toEqual({ kind: 'reply', conversationId: 'c1', forUser: 'u1', text: 'On my way' });
  });

  it('is nothing for a plain tap, an empty reply, or a push that does not say whom it was for', () => {
    expect(pushAnswerFrom('tap', undefined, { eventId: 'e1', forUser: 'u1' })).toBeNull();
    expect(pushAnswerFrom(PUSH_ACTION.reply, '   ', { conversationId: 'c1', forUser: 'u1' })).toBeNull();
    expect(pushAnswerFrom(PUSH_ACTION.accept, undefined, { eventId: 'e1' })).toBeNull();
    expect(pushAnswerFrom(PUSH_ACTION.accept, undefined, undefined)).toBeNull();
  });
});

describe('parked answers', () => {
  const answer = { kind: 'accept', eventId: 'e1', forUser: 'u1' } as const;

  it('hands an answer over once and says it is there', () => {
    const heard = vi.fn();
    window.addEventListener(PUSH_ANSWER_EVENT, heard);
    parkPushAnswer(answer);
    window.removeEventListener(PUSH_ANSWER_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(takePushAnswer()).toEqual(answer);
    expect(takePushAnswer()).toBeNull();
  });

  it('drops one nobody took for ten minutes', () => {
    parkPushAnswer(answer, 0);
    expect(takePushAnswer(10 * 60_000 + 1)).toBeNull();
  });
});

it('uses the ids the app registers', () => {
  const swift = readFileSync('ios/App/App/AppDelegate.swift', 'utf8');
  for (const id of [...Object.values(PUSH_CATEGORY), ...Object.values(PUSH_ACTION)]) expect(swift).toContain(`"${id}"`);
});
