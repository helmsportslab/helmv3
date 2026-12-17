// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../../__tests__/dialog-polyfill';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { QcSeam } from '../../../../../shell/quick-chat/qc-seam';
import { AskLook } from '../../look';
import { TaskCard } from '../TaskCard';

vi.mock('../../../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-ask', () => ({ readQuickChatWeek: vi.fn(() => Promise.resolve(null)) }));

const WEEK = { days: [{ date: '2026-11-05', hasEvent: true }], items: [{ title: 'Film', start: '2026-11-05T17:30:00Z', end: '2026-11-05T18:30:00Z' }], timeZone: 'UTC' };
const view = (start: string, end: string, revision: number): AskProposalView => ({
  key: 'k',
  tool: 'create_event',
  proposal: {
    action: 'Add to calendar',
    summary: 'Thursday practice',
    facts: [{ label: 'When', value: `Thu, Nov 5 · ${start} to ${end}` }],
    notifications: ['Nobody is told.'],
    affects: [],
    missing: [],
    idempotency_key: 'key',
    revision,
    visual: { kind: 'cal', date: '2026-11-05', start, end, title: 'Thursday practice', where: null, who: 'Not asked', rsvp: false },
    editable: [
      { key: 'date', label: 'When', type: 'date', value: '2026-11-05', required: true },
      { key: 'start', label: 'Starts', type: 'time', value: start, required: true },
      { key: 'end', label: 'Ends', type: 'time', value: end, required: false },
    ],
  } as unknown as AskProposalView['proposal'],
  approvalId: 'a1',
  status: 'live',
  receipt: null,
});
const tree = (look: 'a' | undefined, v: AskProposalView, onEdit = vi.fn()) => (
  <QcSeam.Provider value={{ week: WEEK }}>
    <AskLook.Provider value={look}>
      <TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} onEdit={onEdit} />
    </AskLook.Provider>
  </QcSeam.Provider>
);

afterEach(cleanup);

describe('changing the time on the card in option A (BUILD step 9)', () => {
  it('sends the changed times, and sets "Was" under the new time once the card has re-planned', () => {
    const onEdit = vi.fn();
    const { rerender } = render(tree('a', view('14:00', '17:00', 0), onEdit));
    expect(document.querySelector('.ch-aka-was')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change time' }));
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '3:00 PM' } });
    fireEvent.blur(screen.getByLabelText('Starts'));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onEdit).toHaveBeenCalledWith('a1', { start: '15:00', end: '18:00' });
    // Until the server answers, the card is as it was.
    expect(document.querySelector('.ch-aka-was')).toBeNull();
    expect(document.querySelector('.ch-akc-glow')).toBeNull();
    rerender(tree('a', view('15:00', '18:00', 1), onEdit));
    expect(document.querySelector('.ch-aka-was')?.textContent).toBe('Was 2 to 5 PM');
    // The card glows once (step 11): a ring, hidden from the accessibility tree, only after the re-plan.
    expect(document.querySelector('.ch-akc-glow')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('offers no time key with the flag off', () => {
    render(tree(undefined, view('14:00', '17:00', 0)));
    expect(screen.queryByRole('button', { name: 'Change time' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(document.querySelector('.ch-akc-glow')).toBeNull();
  });
});
