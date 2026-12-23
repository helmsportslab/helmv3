import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn() }));

// A plain function despite its name (no React hook inside): called directly, outside a component.
import { useThreadApi as threadApiOf } from '../use-thread-api';
import type { MessagesApiCtx } from '../ctx';

/**
 * Bugs from the Messages tab scout (2026-12-03): an offline text send skipped attempt() and read "Couldn't confirm it
 * sent" over a CH-7005 toast; a Try again tapped offline toasted "Sending again" and then CH-1903. `attempt` below keeps
 * Messages.tsx's contract (offline: the CH-1903 notice and `fn` never runs); the full screen runs the real one in
 * src/clubhouse/__tests__/messages.test.tsx.
 */
const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
afterEach(() => setOnline(true));

function harness() {
  const toast = vi.fn();
  const fail = vi.fn();
  const attempt = vi.fn(async (_surface: string, copy: { failed: string }, fn: () => Promise<boolean | void>) => {
    if (navigator.onLine === false) {
      toast({ tone: 'error', title: `${copy.failed}: you’re offline`, code: 'CH-1903' });
      return false;
    }
    return (await fn()) !== false;
  });
  const msgs = { sendMessage: vi.fn(async (): Promise<true | 'queued'> => true), retryMessage: vi.fn(async () => true), discardFailedMessage: vi.fn(), sendWaitingNow: vi.fn(async () => undefined) };
  const ctx = {
    data: { teamId: 't' }, attachmentRecovery: new Map(), attempt, autoOpened: null, chMsgs: [], classOn: false, convTeamId: null,
    drafts: new Map(), fail, getPendingAttachmentSend: vi.fn(), msgs, safety: { state: { status: 'ready' } }, privateTyping: { typingUserIds: [], send: vi.fn() },
    retryPendingAttachmentSend: vi.fn(), select: vi.fn(), selectedId: 'c1', sendMessageWithAttachments: vi.fn(), teamClass: {}, toast,
  } as unknown as MessagesApiCtx;
  return { api: threadApiOf(ctx), toast, fail, attempt, msgs };
}

const codes = (toast: ReturnType<typeof vi.fn>) => toast.mock.calls.map(([t]) => (t as { code?: string }).code ?? (t as { title: string }).title);

describe('send', () => {
  it('MSG-1 offline: the hook keeps it waiting for signal, and nothing is said (no toast, no attempt)', async () => {
    const h = harness();
    h.msgs.sendMessage.mockResolvedValueOnce('queued');
    setOnline(false);
    expect(await h.api.send('Bus at 6')).toBe('queued');
    expect(h.msgs.sendMessage).toHaveBeenCalledTimes(1);
    expect(h.attempt).not.toHaveBeenCalled();
    expect(h.toast).not.toHaveBeenCalled();
    expect(h.fail).not.toHaveBeenCalled();
  });

  it('offline when the outbox could not keep it: the hook marks it Not delivered, and the one message is CH-1903', async () => {
    const h = harness();
    h.msgs.sendMessage.mockRejectedValueOnce(new Error('Not sent: this device is offline'));
    setOnline(false);
    expect(await h.api.send('Bus at 6')).toBe(false);
    expect(h.msgs.sendMessage).toHaveBeenCalledTimes(1);
    expect(h.msgs.sendMessage).toHaveBeenCalledWith('Bus at 6');
    expect(h.attempt).toHaveBeenCalledTimes(1);
    expect(codes(h.toast)).toEqual(['CH-1903']);
    expect(h.fail).not.toHaveBeenCalled();
  });

  it('online: runs inside attempt(), and a transport failure is CH-7005 once (no second toast from attempt)', async () => {
    const h = harness();
    h.msgs.sendMessage.mockRejectedValueOnce(new TypeError('Load failed'));
    expect(await h.api.send('Bus at 6', 'parent-1')).toBe(false);
    expect(h.msgs.sendMessage).toHaveBeenCalledWith('Bus at 6', 'parent-1');
    expect(h.attempt).toHaveBeenCalledTimes(1);
    expect(h.fail).toHaveBeenCalledTimes(1);
    expect(h.fail.mock.calls[0]?.[4]).toBe('CH-7005');
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('online: a refusal is CH-7004; a delivered send is true', async () => {
    const h = harness();
    h.msgs.sendMessage.mockRejectedValueOnce(new Error('Denied'));
    expect(await h.api.send('One')).toBe(false);
    expect(h.fail.mock.calls[0]?.[4]).toBe('CH-7004');
    expect(await h.api.send('Two', null, { notifyAnyway: true })).toBe(true);
    expect(h.msgs.sendMessage).toHaveBeenLastCalledWith('Two', null, { notifyAnyway: true });
  });
});

describe('retry', () => {
  it('offline: only CH-1903, no "Sending again", nothing re-sent', async () => {
    const h = harness();
    setOnline(false);
    h.api.retry('m1');
    await vi.waitFor(() => expect(h.toast).toHaveBeenCalled());
    expect(codes(h.toast)).toEqual(['CH-1903']);
    expect(h.msgs.retryMessage).not.toHaveBeenCalled();
  });

  it('online: the hook re-sends, with no "Sending again" toast (MSG-3: the bubble says Sending…)', async () => {
    const h = harness();
    h.api.retry('m1');
    await vi.waitFor(() => expect(h.msgs.retryMessage).toHaveBeenCalledWith('m1'));
    expect(h.toast).not.toHaveBeenCalled();
  });
});

describe('send now (MSG-1)', () => {
  it('online it drains the outbox; offline it is CH-1903 and sends nothing', async () => {
    const h = harness();
    h.api.sendWaiting?.();
    await vi.waitFor(() => expect(h.msgs.sendWaitingNow).toHaveBeenCalledTimes(1));
    setOnline(false);
    h.api.sendWaiting?.();
    await vi.waitFor(() => expect(h.toast).toHaveBeenCalled());
    expect(codes(h.toast)).toEqual(['CH-1903']);
    expect(h.msgs.sendWaitingNow).toHaveBeenCalledTimes(1);
  });
});
