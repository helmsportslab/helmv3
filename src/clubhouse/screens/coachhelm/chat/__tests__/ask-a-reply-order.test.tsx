import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import type { UIMessage } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * The order a reply arrives in (docs/clubhouse/coachhelm-ask/MOTION.md, "Asking"): the work, the words, then its figures, each
 * under what is already there. A figure that came first was pushed down by the words written above it (Nick, 22 Dec 2026).
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ASK_COMPOSITION, ASK_EV_JONAH_TREND, ASK_PLAYERS } from '../../../../preview/fixtures-ask-thread';
import { ToastProvider } from '../../../../ui/Toast';
import { AskLook } from '../look';
import { setRevealMode } from '../reveal';
import { AskThread } from '../Thread';

const READ = { type: 'data-evidence', id: 'evidence-1', data: { tool: 'get_player_trend', ref: 'e1', envelope: ASK_EV_JONAH_TREND } };
const VISUAL = { type: 'data-visual-composition', id: 'v1', data: ASK_COMPOSITION };
const words = (text: string) => ({ type: 'text', text });
const asked = { id: 'u1', role: 'user', parts: [words('Draw me where Jonah loses strokes')] };
const reply = (...parts: object[]) => [asked, { id: 'a1', role: 'assistant', parts }] as unknown as UIMessage[];

const thread = (messages: UIMessage[], busy: boolean) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <AskLook.Provider value="a">
        <AskThread messages={messages} busy={busy} error={null} offline={false} phone players={ASK_PLAYERS} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()} onNewChat={vi.fn()} evidenceFocus={null} onOpenEvidence={vi.fn()} />
      </AskLook.Provider>
    </ToastProvider>
  </LazyMotion>
);
/** Every figure on the page, wherever it is drawn. */
const figures = () => document.querySelectorAll('.ch-aka-blk').length;

describe('Ask: the order a reply arrives in', () => {
  afterEach(() => {
    cleanup();
    setRevealMode('smooth');
  });

  it('a visual made before the words waits for them, then arrives once, under them', () => {
    setRevealMode('burst');
    const view = render(thread(reply(READ), true));
    expect(figures()).toBe(0);
    view.rerender(thread(reply(READ, VISUAL), true));
    expect(figures()).toBe(0);
    view.rerender(thread(reply(READ, VISUAL, words('Approach costs him')), true));
    expect(figures()).toBe(0);
    view.rerender(thread(reply(READ, words('Approach costs him'), VISUAL, words(' a stroke a round.')), true));
    expect(figures()).toBe(0);
    view.rerender(thread(reply(READ, VISUAL, words('Approach costs him a stroke a round.')), false));
    expect(figures()).toBe(1);
    const figs = document.querySelector('.ch-aka-figs')!;
    expect(figs.classList.contains('is-arriving')).toBe(true);
    expect(document.querySelector('.prose')!.compareDocumentPosition(figs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a figure that is there stays there when the turn runs on, and a chat opened again draws it still', () => {
    const done = reply(READ, VISUAL, words('Approach costs him a stroke a round.'));
    const view = render(thread(done, false));
    expect(figures()).toBe(1);
    expect(document.querySelector('.ch-aka-figs.is-arriving')).toBeNull();
    view.rerender(thread(done, true));
    expect(figures()).toBe(1);
  });
});
