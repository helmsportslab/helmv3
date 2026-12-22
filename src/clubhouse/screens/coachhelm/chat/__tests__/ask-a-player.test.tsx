import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASK_MSGS_TITLED } from '../../../../preview/fixtures-ask-answers';
import { buildTurns } from '../../../../data/coachhelm-chat-thread';
import { AskLook } from '../look';
import { AskThread } from '../Thread';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
afterEach(cleanup);

const thread = (viewer: 'coach' | 'player') =>
  render(
    <AskLook.Provider value="a">
      <AskThread viewer={viewer} messages={ASK_MSGS_TITLED} busy error={null} offline={false} timezone="America/New_York" phone={false} players={[]} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()} onNewChat={vi.fn()} evidenceFocus={null} onOpenEvidence={vi.fn()} />
    </AskLook.Provider>,
  );

describe('a player’s Ask in option A: the thread', () => {
  it('never shows a live thinking title, even if one arrives; the wait says the step it is on', () => {
    const { container } = thread('player');
    expect(container.textContent).not.toMatch(/Weighing whether slope or pace/);
    expect(screen.getByRole('group', { name: 'What CoachHelm did' }).textContent).toMatch(/\S/);
    cleanup();
    // The same messages, for a coach, do show it: the fixture is a real one.
    expect(thread('coach').container.textContent).toMatch(/Weighing whether slope or pace/);
  });

  it('holds no title at all once told not to read them', () => {
    for (const t of buildTurns(ASK_MSGS_TITLED, { busy: true, titles: false })) expect('thought' in t).toBe(false);
  });
});
