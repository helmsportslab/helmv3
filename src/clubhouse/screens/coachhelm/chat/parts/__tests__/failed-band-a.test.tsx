import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { QcSeam } from '../../../../../shell/quick-chat/qc-seam';
import { AskLook } from '../../look';
import { TaskCard } from '../TaskCard';

const failed = (): AskProposalView =>
  ({
    key: 'k',
    tool: 'create_event',
    proposal: {
      action: 'Add to calendar',
      summary: 'Team meeting',
      facts: [],
      notifications: ['Push and email, right away'],
      affects: [],
      missing: [],
      visual: { kind: 'cal', date: '2026-12-17', start: '07:00', end: '07:30', title: 'Team meeting', where: 'Room 114', who: 'Everyone · 12 players', rsvp: false },
      editable: [],
    },
    approvalId: 'a1',
    status: 'confirmed',
    receipt: { status: 'failed', action: 'Add to calendar', summary: 'The event was not added.', created: [], notifications: [], partial_failures: [], retryable: true, idempotency_key: 'k', at: '2026-12-17T13:40:00.000Z' },
  }) as unknown as AskProposalView;

const show = (look: 'a' | undefined, onSend = vi.fn()) =>
  render(
    <QcSeam.Provider value={{ week: { days: [] } as never }}>
      <AskLook.Provider value={look}>
        <TaskCard view={failed()} onApprove={vi.fn()} onDeny={vi.fn()} onSend={onSend} />
      </AskLook.Provider>
    </QcSeam.Provider>,
  );

afterEach(cleanup);

describe('the failed event card in option A', () => {
  it('says what happened, then offers Try again and Not now', () => {
    const onSend = vi.fn();
    show('a', onSend);
    expect(document.querySelector('.dchip')?.textContent).toBe('Not added');
    expect(screen.getByText('Couldn’t add the event')).toBeTruthy();
    expect(screen.getByText('Nothing was saved and nobody was told.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('Not now tucks the buttons away and keeps the reason', () => {
    show('a');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText('Couldn’t add the event')).toBeTruthy();
  });

  it('keeps the old failed row with the flag off', () => {
    show(undefined);
    expect(document.querySelector('.dchip')?.textContent).toBe('Failed');
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
  });
});
