import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * Thumbs on an answer (ask-measure, 11 Dec 2026): beside Copy on a settled answer; a thumb saves at once and offers its
 * reasons as ruled rows; a reason saves and folds them; the same thumb again takes the rating back; a rating that did not
 * save goes back and says so; one the server cannot store yet stays. And a follow-up chip says which one it was.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ASK_THREAD_STATES } from '../../../../preview/fixtures-ask-thread';
import { ToastProvider } from '../../../../ui/Toast';
import { AskThread, type AskThreadProps } from '../Thread';
import type { RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';

const wrap = (node: ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);
const messages = ASK_THREAD_STATES.answer!.messages;
const answerId = messages.filter((m) => m.role === 'assistant').at(-1)!.id;
const thread = (over: Partial<AskThreadProps> = {}) => (
  <AskThread messages={messages} busy={false} error={null} offline={false} phone={false} players={[]} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()} onNewChat={vi.fn()} evidenceFocus={null} onOpenEvidence={vi.fn()} {...over} />
);
const up = () => screen.getByRole('button', { name: 'Good answer' });
const down = () => screen.getByRole('button', { name: 'Bad answer' });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

afterEach(cleanup);

describe('thumbs on an answer', () => {
  it('none without a way to save them (quick chat, an older screen)', () => {
    render(wrap(thread()));
    expect(screen.queryByRole('button', { name: 'Good answer' })).toBeNull();
  });

  it('a thumb saves at once and offers its reasons; a reason saves and folds them; the same thumb again takes it back', async () => {
    const rate = vi.fn<RateAnswer>(async () => 'saved');
    render(wrap(thread({ rating: { rate, ratings: {} } })));
    expect(up().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(down());
    await settle();
    expect(rate).toHaveBeenLastCalledWith({ messageId: answerId, rating: 'down', reason: null });
    expect(down().getAttribute('aria-pressed')).toBe('true');
    const why = screen.getByRole('list', { name: 'What was wrong' });
    expect([...why.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Wrong numbers', 'Didn’t answer my question', 'Too long', 'Chart was unclear']);
    fireEvent.click(screen.getByRole('button', { name: 'Too long' }));
    await settle();
    expect(rate).toHaveBeenLastCalledWith({ messageId: answerId, rating: 'down', reason: 'too_long' });
    expect(screen.queryByRole('list', { name: 'What was wrong' })).toBeNull();
    fireEvent.click(down());
    await settle();
    expect(rate).toHaveBeenLastCalledWith({ messageId: answerId, rating: null, reason: null });
    expect(down().getAttribute('aria-pressed')).toBe('false');
  });

  it('rows on their way out: taking the rating back fades them, and a thumb pressed meanwhile keeps its own', async () => {
    const ends: Array<() => void> = [];
    const animate = vi.fn(() => {
      const a = { onfinish: null as null | (() => void), oncancel: null };
      ends.push(() => a.onfinish?.());
      return a;
    });
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
    try {
      render(wrap(thread({ rating: { rate: vi.fn<RateAnswer>(async () => 'saved'), ratings: {} } })));
      fireEvent.click(up());
      await settle();
      ends.length = 0;
      fireEvent.click(up());
      await settle();
      expect(up().getAttribute('aria-pressed')).toBe('false');
      expect(screen.getByRole('list', { name: 'What was good', hidden: true })).toBeTruthy();
      fireEvent.click(down());
      await settle();
      act(() => ends.forEach((end) => end()));
      expect(screen.getByRole('list', { name: 'What was wrong' })).toBeTruthy();
      ends.length = 0;
      fireEvent.click(screen.getByRole('button', { name: 'Too long' }));
      expect(document.activeElement).toBe(down());
      act(() => ends.forEach((end) => end()));
      expect(screen.queryByRole('list', { name: 'What was wrong', hidden: true })).toBeNull();
    } finally {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    }
  });

  it('shows the rating it already has', () => {
    render(wrap(thread({ rating: { rate: vi.fn<RateAnswer>(async () => 'saved'), ratings: { [answerId]: { rating: 'up', reason: 'great' } } } })));
    expect(up().getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('list', { name: 'What was good' })).toBeNull();
  });

  it('a rating that did not save goes back and says so; one the server cannot store yet stays', async () => {
    const rate = vi.fn<RateAnswer>(async () => 'failed');
    render(wrap(thread({ rating: { rate, ratings: {} } })));
    fireEvent.click(up());
    await settle();
    expect(up().getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('That rating wasn’t saved')).toBeTruthy();
    cleanup();
    render(wrap(thread({ rating: { rate: vi.fn<RateAnswer>(async () => 'unavailable'), ratings: {} } })));
    fireEvent.click(up());
    await settle();
    expect(up().getAttribute('aria-pressed')).toBe('true');
  });
});

describe('a follow-up chip', () => {
  it('sends its words and says which chip it was', () => {
    const onSend = vi.fn();
    render(wrap(thread({ messages: ASK_THREAD_STATES.chips!.messages, onSend })));
    const chips = [...document.querySelectorAll<HTMLButtonElement>('.ch-ak-th .chips .chip')];
    expect(chips.length).toBeGreaterThan(0);
    const last = chips.length - 1;
    fireEvent.click(chips[last]!);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]![1]).toEqual({ chip: last });
    expect(typeof onSend.mock.calls[0]![0]).toBe('string');
  });
});
