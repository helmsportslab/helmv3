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
import { AskThread } from '../Thread';

const show = () =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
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
        </div>
      </ToastProvider>
    </LazyMotion>,
  );

describe('Ask option A, step 3: a live turn in the real thread', () => {
  afterEach(cleanup);

  // RD-010, "Thinking": the line stands alone while it works.
  it('one status line named by the running step, no list under it, and no figure until the words are in', () => {
    show();
    const page = document.querySelector('.ch-ak-page.is-last')!;
    expect(page.querySelector('.ch-aka-work .hd .t')?.textContent).toBe('Comparing 3 distance bands');
    expect(page.querySelector('.ch-aka-work button')).toBeNull();
    // Once on the whole turn: the line. Not again in a list, a strip of chips or a header.
    expect(page.textContent!.split('Comparing 3 distance bands')).toHaveLength(2);
    expect(document.body.textContent).not.toContain('Working on your question');
    expect(screen.queryByRole('list', { name: 'What CoachHelm read' })).toBeNull();
    expect(page.querySelector('.ch-aka-work .steps')).toBeNull();
    // Before any words nothing is drawn under the work: words would land above it and push it down.
    expect(page.querySelector('.prose')).toBeNull();
    expect(page.querySelector('.ch-aka-figs')).toBeNull();
  });
});
