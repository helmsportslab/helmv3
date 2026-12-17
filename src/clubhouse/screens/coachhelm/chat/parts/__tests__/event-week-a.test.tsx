import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { QcSeam } from '../../../../../shell/quick-chat/qc-seam';
import { AskLook } from '../../look';
import { TaskCard } from '../TaskCard';

vi.mock('../../../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-ask', () => ({ readQuickChatWeek: vi.fn(() => Promise.resolve(null)) }));

const WEEK = {
  days: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'].map((date) => ({ date, hasEvent: date === '2026-11-05' })),
  items: [
    { title: 'Team meeting', start: '2026-11-05T07:00:00Z', end: '2026-11-05T08:00:00Z' },
    { title: 'Film', start: '2026-11-05T17:30:00Z', end: '2026-11-05T18:30:00Z' },
  ],
  timeZone: 'UTC',
};
const view = (receipt: AskProposalView['receipt'] = null): AskProposalView => ({
  key: 'k',
  tool: 'create_event',
  proposal: {
    action: 'Add to calendar',
    summary: 'Thursday practice',
    facts: [{ label: 'When', value: 'Thu, Nov 5 · 2 to 5 PM' }],
    notifications: ['Nobody is told.'],
    affects: [],
    missing: [],
    visual: { kind: 'cal', date: '2026-11-05', start: '14:00', end: '17:00', title: 'Thursday practice', where: 'Range', who: 'Not asked', rsvp: false },
  } as unknown as AskProposalView['proposal'],
  approvalId: 'a1',
  status: 'live',
  receipt,
});
const show = (look?: 'a', receipt: AskProposalView['receipt'] = null) =>
  render(
    <QcSeam.Provider value={{ week: WEEK }}>
      <AskLook.Provider value={look}>
        <TaskCard view={view(receipt)} onApprove={vi.fn()} onDeny={vi.fn()} />
      </AskLook.Provider>
    </QcSeam.Provider>,
  );

afterEach(cleanup);

describe('the calendar card in option A (BUILD step 8)', () => {
  it('draws the whole week with the day marked, the day’s events in words, and the new one as an open dashed block', () => {
    show('a');
    // The card waits as four facts; the week sits behind Details.
    expect(document.querySelector('.ch-ak-wk')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Details/ }));
    expect([...document.querySelectorAll('.ch-ak-wk .wh > span b')].map((b) => b.textContent)).toEqual(['2', '3', '4', '5', '6', '7', '8']);
    expect(document.querySelector('.ch-ak-wk .wh .on b')?.textContent).toBe('5');
    expect([...document.querySelectorAll('.ch-ak-wk .lg li')].map((li) => li.textContent?.replace(/\s+/g, ' '))).toEqual(['Team meeting 7:00 AM', 'Film 5:30 PM', 'Thursday practice 2:00 to 5:00 PM']);
    expect(document.querySelector('.ch-ak-wk .slot.is-open')).not.toBeNull();
    expect(document.querySelector('.ch-ak-wk .lg li.is-new.is-set')).toBeNull();
  });

  it('fills the block while the save is held', () => {
    show('a', { status: 'held', held_until: new Date(Date.now() + 8000).toISOString(), action: 'Add', summary: 'Added', created: [], notifications: [], partial_failures: [], idempotency_key: 'k' } as unknown as AskProposalView['receipt']);
    // The held card is the four facts and the hold band; the week is behind Details.
    fireEvent.click(screen.getByRole('button', { name: /Details/ }));
    expect(document.querySelector('.ch-ak-wk .slot.is-ev.is-landing')).not.toBeNull();
    expect(document.querySelector('.ch-ak-wk .slot.is-open')).toBeNull();
  });

  it('draws no week on the card with the flag off', () => {
    show(undefined);
    expect(document.querySelector('.ch-ak-wk')).toBeNull();
  });
});
