import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { QcSeam } from '../../../../../shell/quick-chat/qc-seam';
import { TaskCard } from '../TaskCard';

const view = (): AskProposalView =>
  ({
    key: 'k',
    tool: 'publish_practice_plan',
    proposal: {
      action: 'Publish to 11',
      summary: 'Thursday practice',
      publish: {
        heading: 'Publish Thursday’s plan',
        coins: [{ name: 'Sam Moore' }, { name: 'Jonah Okafor' }, { name: 'Eli Brandt' }],
        coinsMore: 8,
        tellsLine: '11 players, Coach Reyes',
        folder: 'Practice plans',
        teamChat: true,
        sample: { player: 'Jonah', title: 'Thursday practice, 2:00 PM', body: 'You start on the practice green.' },
      },
      facts: [],
      notifications: [],
      affects: [],
      missing: [],
      idempotency_key: 'pub',
    },
    approvalId: 'a1',
    status: 'live',
    receipt: null,
  }) as unknown as AskProposalView;

const show = () =>
  render(
    <QcSeam.Provider value={{ week: { days: [] } as never }}>
        <TaskCard view={view()} onApprove={vi.fn()} onDeny={vi.fn()} />
    </QcSeam.Provider>,
  );

afterEach(cleanup);

describe('the publish card in option A', () => {
  it('names the plan, says where it posts, and leads with who hears it and what they see', () => {
    show();
    expect(screen.getByText('Publish Thursday’s plan')).toBeTruthy();
    expect(screen.getByText('Posts in Team chat and Practice plans')).toBeTruthy();
    expect(screen.getByText('11 players, Coach Reyes')).toBeTruthy();
    expect(screen.getByText('Team only')).toBeTruthy();
    expect(screen.getByText('What Jonah sees in Team chat')).toBeTruthy();
    expect(document.querySelector('.ch-akc-pubA__more')?.textContent).toBe('+8');
  });
});
