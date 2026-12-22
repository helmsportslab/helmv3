import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { AskLook } from '../../look';
import { TaskCard } from '../TaskCard';

vi.mock('../../../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

const view = (): AskProposalView => ({
  key: 'k',
  tool: 'create_focus_area',
  proposal: {
    action: 'Create focus area',
    summary: 'Give Jonah Okafor a focus area on downhill putts.',
    facts: [{ label: 'Player', value: 'Jonah Okafor' }],
    notifications: ['Jonah gets a notification.'],
    affects: [{ kind: 'player', label: 'Jonah Okafor' }],
    missing: [],
  } as unknown as AskProposalView['proposal'],
  approvalId: 'a1',
  status: 'live',
  receipt: null,
});
const show = (look?: 'a') =>
  render(
    <AskLook.Provider value={look}>
      <TaskCard view={view()} onApprove={vi.fn()} onDeny={vi.fn()} />
    </AskLook.Provider>,
  );
const card = () => document.querySelector<HTMLElement>('.ch-ak-task')!;

afterEach(cleanup);

describe('the task card in option A (BUILD step 5)', () => {
  it('heads the card with its own tile and one quiet line for who it reaches', () => {
    show('a');
    expect(card().querySelector('.hd .ch-akt-tile svg')).not.toBeNull();
    expect(card().querySelector('.hd .tt b')?.textContent).toBe('New focus');
    expect(card().querySelector('.hd .ch-akt-sub')?.textContent).toBeTruthy();
  });

  it('keeps the verb button and the quiet Not now, nothing called Confirm or OK', () => {
    show('a');
    expect(card().querySelector('[data-ch-ask-confirm]')?.textContent).toBe('Assign focus');
    expect(card().querySelector('[data-ch-ask-cancel]')?.textContent).toBe('Not now');
  });

  it('puts the verb before Not now in the page, as it is drawn, so the keyboard meets them in that order', () => {
    show('a');
    const [first, second] = [card().querySelector('[data-ch-ask-confirm]')!, card().querySelector('[data-ch-ask-cancel]')!];
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('names itself with a heading, so a reader can move from card to card', () => {
    show('a');
    expect(card().querySelector('.tt [role="heading"][aria-level="3"]')?.textContent).toBeTruthy();
  });

  it('draws exactly as today with the flag off', () => {
    show(undefined);
    expect(card().querySelector('.ch-akt-tile')).toBeNull();
    expect(card().querySelector('.ch-akt-sub')).toBeNull();
  });
});
