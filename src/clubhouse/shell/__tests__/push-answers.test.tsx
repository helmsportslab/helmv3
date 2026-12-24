/** Accept and Reply from a notification, done with the signed-in person's own writes (PushAnswers.tsx). */
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ respond: vi.fn(async () => ({ success: true })), drain: vi.fn(async () => 'done') }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: server.respond }));
vi.mock('@/hooks/golf/use-golf-messages', () => ({ drainMessageOutbox: server.drain }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../ui/Toast', () => ({ useToast: () => toast, useDelayedToast: () => () => () => {} }));

import { PushAnswers } from '../PushAnswers';
import { parkPushAnswer } from '@/lib/native/push-answers';
import { readOutbox } from '@/lib/golf/message-outbox';

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  server.respond.mockClear();
  server.drain.mockClear();
  toast.mockClear();
});

describe('PushAnswers', () => {
  it('accepts the event, for an answer that was waiting when the shell mounted', async () => {
    parkPushAnswer({ kind: 'accept', eventId: 'e1', forUser: 'u1' });
    render(<PushAnswers userId="u1" />);
    await settle();
    expect(server.respond).toHaveBeenCalledWith('e1', 'accepted');
  });

  it('sends a reply through the outbox, for one that arrives with the app open', async () => {
    render(<PushAnswers userId="u1" />);
    act(() => parkPushAnswer({ kind: 'reply', conversationId: 'c1', forUser: 'u1', text: 'On my way' }));
    await settle();
    expect(server.drain).toHaveBeenCalledWith('u1');
    expect(readOutbox('u1', 'c1').map((e) => e.content)).toEqual(['On my way']);
  });

  it('does nothing for a notification sent to someone else', async () => {
    parkPushAnswer({ kind: 'reply', conversationId: 'c1', forUser: 'someone-else', text: 'Hi' });
    render(<PushAnswers userId="u1" />);
    await settle();
    expect(server.drain).not.toHaveBeenCalled();
    expect(readOutbox('u1', 'c1')).toEqual([]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nothing was sent' }));
  });
});
