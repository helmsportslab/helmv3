import { cleanup, render, screen } from '@testing-library/react';
import type { UIMessage } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));

import { stoppedTurnOf } from '../../../../data/coachhelm-chat-thread';
import { TurnNotice } from '../parts/TurnNotice';
import { TURN_ERROR_COPY } from '@/lib/coachhelm/v3/chat/turn-error';

afterEach(cleanup);

/**
 * Audit 2026-12-02: a fault is one plain sentence with Try again only where it can help (finding 3, decision C3), and a chat
 * reopened on a turn that was cut off offers Try again on it (finding 4).
 */
// The operator fault's own words, from the lib that sends them (C3), so this file carries no straight apostrophes of its own.
const FAULT = TURN_ERROR_COPY.unavailable;
const changed = { changedNothing: true, unconfirmedWrite: false };
const noop = () => {};

describe('the turn notice', () => {
  it('a fault only Helm can fix is its sentence alone: no Try again, and "Nothing was changed." said once', () => {
    render(<TurnNotice end={{ kind: 'failed', notice: { message: FAULT, recovery: 'none' } }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
    expect(screen.getByRole('alert').querySelector('.t')?.textContent).toBe(FAULT);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('alert').textContent!.match(/Nothing was changed/g)).toHaveLength(1);
  });

  it('a fault a second try can cure offers Try again', () => {
    render(<TurnNotice end={{ kind: 'failed', notice: { message: 'CoachHelm is busy right now. Give it a minute, then try again.', recovery: 'retry' } }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('a turn cut off on an earlier visit says to ask again, with Try again', () => {
    render(<TurnNotice end={{ kind: 'stopped', restored: true }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
    expect(screen.getByRole('status').querySelector('.t')?.textContent).toBe('Ask it again for the whole answer.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('one the coach stopped on an earlier visit, with its words above, says how it ended in its own words', () => {
    render(<TurnNotice end={{ kind: 'stopped', restored: true, note: 'Stopped before it finished.' }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
    expect(screen.getByRole('status').textContent).toContain('Stopped before it finished.');
    // Said of this visit's Stop only: whether an earlier one saved anything is not known here.
    expect(screen.getByRole('status').textContent).not.toContain('Nothing was saved.');
  });
});

const user = (id: string, text: string) => ({ id, role: 'user', parts: [{ type: 'text', text }] }) as unknown as UIMessage;
const cut = (id: string, data: Record<string, unknown>) => ({ id, role: 'assistant', parts: [{ type: 'data-turn-incomplete', id: 'turn-verdict', data }] }) as unknown as UIMessage;

describe('stoppedTurnOf', () => {
  it('names the cut-off last turn and the question it was answering', () => {
    expect(stoppedTurnOf([user('u1', 'How is Cole putting?'), cut('a1', { note: 'Stopped before it finished.' })])).toEqual({ turnId: 'a1', question: 'How is Cole putting?' });
  });
  it('is null for a turn that failed with a kind (its own notice says what to do), and for a finished one', () => {
    expect(stoppedTurnOf([user('u1', 'q'), cut('a1', { note: 'x', kind: 'model' })])).toBeNull();
    expect(stoppedTurnOf([user('u1', 'q'), { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Fine.' }] } as unknown as UIMessage])).toBeNull();
    expect(stoppedTurnOf([])).toBeNull();
  });
});

describe('a saved note in an answer (C5)', () => {
  it('becomes the note block the answer draws as "Saved a note" with Undo; a malformed part draws nothing', async () => {
    const { buildAssistantTurn } = await import('../../../../data/coachhelm-chat-thread');
    const msg = (data: unknown) => ({ id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Noted.' }, { type: 'data-coach-note', id: 'n-1', data }] }) as unknown as UIMessage;
    const turn = buildAssistantTurn(msg({ op: 'saved', note_id: 'f1', text: 'Cole works on lag putting' }), { isLast: true, busy: false });
    expect(turn.blocks.find((b) => b.kind === 'note')).toEqual({ kind: 'note', key: 'note-n-1', note: { op: 'saved', note_id: 'f1', text: 'Cole works on lag putting' } });
    const bad = buildAssistantTurn(msg({ op: 'saved', text: '' }), { isLast: true, busy: false });
    expect(bad.blocks.some((b) => b.kind === 'note')).toBe(false);
  });
});
