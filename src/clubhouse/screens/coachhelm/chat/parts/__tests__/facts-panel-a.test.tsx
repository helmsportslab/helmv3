import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { QcSeam } from '../../../../../shell/quick-chat/qc-seam';
import { AskLook } from '../../look';
import { TaskCard } from '../TaskCard';

const view = (): AskProposalView => ({
  key: 'k',
  tool: 'create_event',
  proposal: {
    action: 'Add to calendar',
    summary: 'Team meeting',
    facts: [],
    notifications: [],
    affects: [],
    missing: [],
    visual: { kind: 'cal', date: '2026-12-17', start: '07:00', end: '07:30', title: 'Team meeting', where: 'Room 114', who: 'Everyone · 12 players', rsvp: false },
    editable: [
      { key: 'date', label: 'Day', type: 'date', value: '2026-12-17', required: true },
      { key: 'start', label: 'Starts', type: 'time', value: '07:00', required: true },
      { key: 'location', label: 'Place', type: 'text', value: 'Room 114', required: false },
    ],
  } as unknown as AskProposalView['proposal'],
  approvalId: 'a1',
  status: 'live',
  receipt: null,
});
const show = (look?: 'a') =>
  render(
    <QcSeam.Provider value={{ week: { days: [] } as never }}>
      <AskLook.Provider value={look}>
        <TaskCard view={view()} onApprove={vi.fn()} onDeny={vi.fn()} onEdit={vi.fn()} />
      </AskLook.Provider>
    </QcSeam.Provider>,
  );

afterEach(cleanup);

describe('the event card as four facts in option A', () => {
  it('lists When, Where and Who, with Edit on the rows that can change', () => {
    show('a');
    const rows = [...document.querySelectorAll('.ch-akc-panel__row dt')].map((d) => d.textContent);
    expect(rows).toEqual(['When', 'Where', 'Who']);
    expect(screen.getByRole('button', { name: 'Edit when' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit where' })).toBeTruthy();
    expect(document.querySelectorAll('.ch-akc-panel__edit')).toHaveLength(2);
  });

  it('opens the edit form from Where, and leaves the panel', () => {
    show('a');
    fireEvent.click(screen.getByRole('button', { name: 'Edit where' }));
    expect(document.querySelector('.ch-akc-panel')).toBeNull();
  });

  it('keeps the old rows with the flag off', () => {
    show(undefined);
    expect(document.querySelector('.ch-akc-panel')).toBeNull();
  });
});
