import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * Ask option A, step 3 (docs/clubhouse/coachhelm-ask, STATES `thinking`), through the real thread: the look reaches the turn's
 * island from Ask's provider, and the turn's own reads (`turn.reads`, built from the engine's evidence) are its chips.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ASK_MSGS_ASKING, ASK_PLAYERS } from '../../../../preview/fixtures-ask-thread';
import { ToastProvider } from '../../../../ui/Toast';
import { AskLook } from '../look';
import { AskThread } from '../Thread';

const show = (look?: 'a') =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <AskLook.Provider value={look}>
            <AskThread
              messages={ASK_MSGS_ASKING}
              busy
              error={null}
              offline={false}
              phone
              players={ASK_PLAYERS}
              onApprove={vi.fn()}
              onDeny={vi.fn()}
              onSend={vi.fn()}
              onStop={vi.fn()}
              onRetry={vi.fn()}
              onNewChat={vi.fn()}
              evidenceFocus={null}
              onOpenEvidence={vi.fn()}
            />
          </AskLook.Provider>
        </div>
      </ToastProvider>
    </LazyMotion>,
  );

describe('Ask option A, step 3: a live turn in the real thread', () => {
  afterEach(cleanup);

  it('look a: the open list is titled by the running step and the turn’s two reads are chips with their windows', () => {
    show('a');
    expect(screen.getByRole('button', { name: /Comparing 3 distance bands/ }).getAttribute('aria-expanded')).toBe('true');
    const chips = screen.getByRole('list', { name: 'What CoachHelm read' });
    // Two finished reads in white with their windows, and the step still running as a grey chip after them.
    expect(chips.querySelectorAll('li:not(.is-pending)').length).toBe(2);
    expect(chips.querySelectorAll('li.is-pending').length).toBe(1);
    expect(chips.querySelectorAll('small').length).toBe(2);
    expect(document.body.textContent).not.toContain('Working on your question');
  });

  it('today’s look: the same turn is today’s island, with no chips', () => {
    show();
    expect(screen.getByRole('button', { name: /Working on your question/ })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'What CoachHelm read' })).toBeNull();
  });
});
