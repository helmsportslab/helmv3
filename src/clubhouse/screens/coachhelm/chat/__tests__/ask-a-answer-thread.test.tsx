import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * Ask option A, step 4 (docs/clubhouse/coachhelm-ask, SPEC "Conversation" and "Blocks"), through the real thread: a settled
 * answer is a one-sentence headline, words on the page, each figure a card of its own, and a foot of round keys. Today's
 * look keeps its leaf.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ASK_MSGS_ANSWER, ASK_MSGS_VERIFIED, ASK_PLAYERS } from '../../../../preview/fixtures-ask-thread';
import { ToastProvider } from '../../../../ui/Toast';
import { AskLook } from '../look';
import { AskThread } from '../Thread';

const show = (look?: 'a', messages = ASK_MSGS_ANSWER) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <AskLook.Provider value={look}>
            <AskThread
              messages={messages}
              busy={false}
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

describe('Ask option A, step 4: a settled answer in the real thread', () => {
  afterEach(cleanup);

  it('look a: no leaf; the first sentence is the headline, its bold phrase toned', () => {
    show('a');
    expect(document.querySelector('.ch-ak-leaf')).toBeNull();
    const lead = document.querySelector('.ch-aka-lead .ch-th-p');
    expect(lead?.textContent).toBe('Most of it is downhill putts from 4 to 6 feet.');
    expect(lead?.querySelector('strong')?.getAttribute('data-ch-tone')).toBe('gain');
  });

  it('look a: every figure is a card of its own, and the foot holds the keys', () => {
    show('a');
    const cards = document.querySelectorAll('.ch-aka-blk');
    expect(cards.length).toBe(3);
    expect(document.querySelectorAll('.ch-aka-blk .ch-aks-rank').length).toBe(1);
    const foot = document.querySelector('.ch-aka-foot');
    expect(foot?.querySelector('[aria-label="Copy"]')).toBeTruthy();
    expect(document.querySelector('.ch-ak-src')).toBeNull();
  });

  it('look a: a verified answer tags its first card', () => {
    show('a', ASK_MSGS_VERIFIED);
    const tag = document.querySelector('.ch-aka-blk .ch-aka-verified');
    expect(tag?.textContent).toContain('Verified');
    expect(document.querySelectorAll('.ch-aka-verified').length).toBe(1);
  });

  it('today’s look: the same answer is a leaf with its two-sentence lead and source foot', () => {
    show();
    expect(document.querySelector('.ch-ak-leaf')).toBeTruthy();
    expect(document.querySelector('.ch-aka-blk')).toBeNull();
    expect(document.querySelector('.ch-aka-lead')).toBeNull();
    expect(document.querySelector('.ch-ak-src')).toBeTruthy();
    expect(document.querySelector('.ch-ak-leaf .ch-th-p')?.textContent).toBe('Most of it is downhill putts from 4 to 6 feet. The team makes 58% of those, against 81% of level putts from the same distance.');
  });
});
