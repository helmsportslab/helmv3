// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';
import type { ChMsg } from '../screens/messages/model';
import type { ChMessagesApi } from '../screens/messages/MessagesView';
import type { MessagesApiCtx } from '../screens/messages/api/ctx';

/**
 * App Store 1.2 in Messages: the report sheet, the thanks/offer-to-block sheet, the block confirm and a coach's Remove
 * message (safety-sheets.tsx); which messages are hidden for the viewer (safety.ts); and the failure codes the safety
 * writes carry through `attempt` (use-safety-api.ts). The server actions are fakes.
 */

const actions = vi.hoisted(() => ({
  reportGolfMessage: vi.fn(async () => ({ success: true, reportId: 'r1' }) as { success: boolean; error?: string }),
  blockGolfUser: vi.fn(async () => ({ success: true }) as { success: boolean; error?: string }),
  unblockGolfUser: vi.fn(async () => ({ success: true }) as { success: boolean; error?: string }),
  moderateDeleteGolfMessage: vi.fn(async () => ({ success: true }) as { success: boolean; error?: string }),
  getGolfMessageSafety: vi.fn(async () => ({ available: true, blockedUserIds: [], reportedMessageIds: [] })),
}));
vi.mock('@/app/golf/actions/message-safety', () => actions);
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));

import { useSafetySheets } from '../screens/messages/overlays/safety-sheets';
import { hiddenForViewer } from '../screens/messages/safety';
import { useSafetyApi } from '../screens/messages/api/use-safety-api';

afterEach(cleanup);
beforeEach(() => {
  for (const f of Object.values(actions)) f.mockClear();
});

const msg = (over: Partial<ChMsg> = {}): ChMsg => ({
  id: 'm1',
  senderId: 'eli',
  text: 'you are useless',
  at: '2026-12-16T18:00:00.000Z',
  mine: false,
  seen: false,
  failed: null,
  edited: false,
  deleted: false,
  hasAttachments: false,
  ...over,
});

function api(over: Partial<NonNullable<ChMessagesApi['safety']>> = {}): ChMessagesApi {
  return {
    viewer: { userId: 'ava', role: 'player', name: 'Ava Lindqvist' },
    directory: [
      { userId: 'ava', name: 'Ava Lindqvist', role: 'player' },
      { userId: 'eli', name: 'Eli Brandt', role: 'player' },
    ],
    safety: {
      available: true,
      canRemove: false,
      isBlocked: () => false,
      report: vi.fn(async () => true),
      block: vi.fn(async () => true),
      unblock: vi.fn(async () => true),
      removeAsCoach: vi.fn(async () => true),
      ...over,
    },
  } as unknown as ChMessagesApi;
}

function Host({ a, m, act }: { a: ChMessagesApi; m: ChMsg; act: 'report' | 'block' | 'remove' }) {
  const s = useSafetySheets(a);
  return (
    <>
      <button type="button" onClick={() => (act === 'report' ? s.openReport(m) : act === 'block' ? s.openBlock(m.senderId) : s.openRemove(m))}>
        open
      </button>
      <span data-testid="offers">{String(s.offers(m))}</span>
      {s.render()}
    </>
  );
}

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);

describe('Report, then the offer to block', () => {
  it('CH-7506 Send stays off until a reason is picked; the note goes with it', async () => {
    const a = api();
    const user = userEvent.setup();
    render(<Host a={a} m={msg()} act="report" />);
    await user.click(screen.getByRole('button', { name: 'open' }));
    await waitFor(() => expect(code('CH-7506')).not.toBeNull());
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send.hasAttribute('disabled') || send.getAttribute('aria-disabled') === 'true').toBe(true);
    await user.click(screen.getByRole('radio', { name: /Harassment or bullying/ }));
    await user.type(screen.getByRole('textbox', { name: 'Add a note (optional)' }), 'Third time this week');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(a.safety!.report).toHaveBeenCalledWith('m1', 'harassment', 'Third time this week');
  });

  it('CH-7505 after Send: "We review reports within 24 hours" and Block Eli', async () => {
    const a = api();
    const user = userEvent.setup();
    render(<Host a={a} m={msg()} act="report" />);
    await user.click(screen.getByRole('button', { name: 'open' }));
    await user.click(screen.getByRole('radio', { name: /Spam/ }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(code('CH-7505')).not.toBeNull());
    expect(code('CH-7505')!.textContent).toMatch(/Thanks\. We review reports within 24 hours\./);
    await user.click(screen.getByRole('button', { name: 'Block Eli' }));
    await waitFor(() => expect(code('CH-7507')).not.toBeNull());
  });

  it('offers nothing on your own, a deleted or a failed message, or before the database is ready', () => {
    const { rerender } = render(<Host a={api()} m={msg({ mine: true })} act="report" />);
    expect(screen.getByTestId('offers').textContent).toBe('false');
    rerender(<Host a={api()} m={msg({ deleted: true })} act="report" />);
    expect(screen.getByTestId('offers').textContent).toBe('false');
    rerender(<Host a={api()} m={msg({ failed: 'refused' })} act="report" />);
    expect(screen.getByTestId('offers').textContent).toBe('false');
    rerender(<Host a={api({ available: false })} m={msg()} act="report" />);
    expect(screen.getByTestId('offers').textContent).toBe('false');
    rerender(<Host a={api()} m={msg()} act="report" />);
    expect(screen.getByTestId('offers').textContent).toBe('true');
  });
});

describe('Block and Remove', () => {
  it('CH-7507 the block confirm says what happens, then blocks', async () => {
    const a = api();
    const user = userEvent.setup();
    render(<Host a={a} m={msg()} act="block" />);
    await user.click(screen.getByRole('button', { name: 'open' }));
    await waitFor(() => expect(code('CH-7507')).not.toBeNull());
    expect(code('CH-7507')!.textContent).toMatch(/Eli can’t start a new conversation with you\. Eli isn’t told\./);
    await user.click(screen.getByRole('button', { name: 'Block Eli' }));
    expect(a.safety!.block).toHaveBeenCalledWith('eli', 'Eli Brandt');
  });

  it('CH-7508 a coach confirms Remove message', async () => {
    const a = api({ canRemove: true });
    const user = userEvent.setup();
    render(<Host a={a} m={msg()} act="remove" />);
    await user.click(screen.getByRole('button', { name: 'open' }));
    await waitFor(() => expect(code('CH-7508')).not.toBeNull());
    await user.click(screen.getByRole('button', { name: 'Remove message' }));
    expect(a.safety!.removeAsCoach).toHaveBeenCalledWith('m1');
  });
});

describe('who sees what (safety.ts)', () => {
  const state = { blocked: new Set(['eli']), reported: new Set(['m9']) };
  it('hides a blocked sender and a reported message, never your own', () => {
    expect(hiddenForViewer({ id: 'm1', senderId: 'eli', mine: false }, state)).toBe(true);
    expect(hiddenForViewer({ id: 'm9', senderId: 'dana', mine: false }, state)).toBe(true);
    expect(hiddenForViewer({ id: 'm2', senderId: 'dana', mine: false }, state)).toBe(false);
    expect(hiddenForViewer({ id: 'm9', senderId: 'ava', mine: true }, state)).toBe(false);
  });
});

describe('failure codes the writes carry (use-safety-api.ts)', () => {
  function ctx() {
    const attempt = vi.fn(async (_name: string, _copy: { code?: string }, run: () => Promise<void>) => {
      try {
        await run();
        return true;
      } catch {
        return false;
      }
    });
    const c = {
      attempt,
      data: { role: 'coach' },
      msgs: { refetch: vi.fn(async () => {}) },
      refetch: vi.fn(async () => {}),
      safety: { state: { available: true, blocked: new Set<string>(), reported: new Set<string>() }, setBlocked: vi.fn(), addReported: vi.fn() },
      toast: vi.fn(),
    } as unknown as MessagesApiCtx;
    return { c, attempt };
  }
  it('CH-7032 a report that fails; CH-7033 a block or unblock that fails; CH-7034 a Remove that fails', async () => {
    const { c, attempt } = ctx();
    const s = useSafetyApi(c).safety!;
    actions.reportGolfMessage.mockResolvedValueOnce({ success: false, error: 'Offline' });
    expect(await s.report('m1', 'spam', '')).toBe(false);
    actions.blockGolfUser.mockResolvedValueOnce({ success: false, error: 'Offline' });
    expect(await s.block('eli', 'Eli Brandt')).toBe(false);
    actions.unblockGolfUser.mockResolvedValueOnce({ success: false, error: 'Offline' });
    expect(await s.unblock('eli', 'Eli Brandt')).toBe(false);
    actions.moderateDeleteGolfMessage.mockResolvedValueOnce({ success: false, error: 'Only a coach of this team can remove messages' });
    expect(await s.removeAsCoach('m1')).toBe(false);
    expect(attempt.mock.calls.map((call) => call[1].code)).toEqual(['CH-7032', 'CH-7033', 'CH-7033', 'CH-7034']);
  });
  it('a report that goes through hides the message for the reporter', async () => {
    const { c } = ctx();
    const s = useSafetyApi(c).safety!;
    expect(await s.report('m1', 'hate', 'note')).toBe(true);
    expect(actions.reportGolfMessage).toHaveBeenCalledWith('m1', 'hate', 'note');
    expect(c.safety.addReported).toHaveBeenCalledWith('m1');
  });
});
