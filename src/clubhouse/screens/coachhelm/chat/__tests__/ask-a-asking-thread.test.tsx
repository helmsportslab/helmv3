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

  it('look a: one status line named by the running step, the finished steps with what each found, and the first read’s figures already drawn', () => {
    show('a');
    const line = screen.getByRole('button', { name: /^Comparing 3 distance bands/ });
    expect(line.getAttribute('aria-expanded')).toBe('true');
    const page = document.querySelector('.ch-ak-page.is-last')!;
    // Once on the whole turn: the line. Not again in the list, a strip of chips or a header.
    expect(page.textContent!.split('Comparing 3 distance bands')).toHaveLength(2);
    expect(document.body.textContent).not.toContain('Working on your question');
    expect(screen.queryByRole('list', { name: 'What CoachHelm read' })).toBeNull();
    const rows = [...page.querySelectorAll('.ch-aka-work .steps .st')];
    expect(rows.filter((r) => r.classList.contains('is-done')).length).toBeGreaterThanOrEqual(2);
    expect(rows.filter((r) => r.querySelector('.dt')?.textContent).length).toBeGreaterThanOrEqual(2);
    // Before any words: the first read worth drawing is a card under the work, and only one.
    expect(page.querySelector('.prose')).toBeNull();
    expect(page.querySelectorAll('.ch-aka-figs > *')).toHaveLength(1);
  });

  it('today’s look: the same turn is today’s island, with no chips', () => {
    show();
    expect(screen.getByRole('button', { name: /Working on your question/ })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'What CoachHelm read' })).toBeNull();
  });
});
