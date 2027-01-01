// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-ask', () => ({ readQuickChatWeek: vi.fn(() => Promise.resolve(null)), saveCoachFact: vi.fn(), deleteCoachFact: vi.fn() }));

import { Receipt } from '../parts/ConfirmCard';
import { saysNothingHappened } from '../parts/said-nothing';
import { TurnNotice } from '../parts/TurnNotice';

afterEach(cleanup);

/**
 * RD-006 I-12: "Nothing was saved. Nothing was changed." and "Nothing was saved." twice in one card. A message that already ends
 * by saying what was not done is not followed by a line saying it again, in the turn notice and in the failed receipt (the Ask
 * page's own rows too: both are shared).
 */
const noop = () => {};
const changed = { changedNothing: true, unconfirmedWrite: false };
const count = (text: string | null, sentence: RegExp) => (text ?? '').match(sentence)?.length ?? 0;

describe('saysNothingHappened', () => {
  it.each(['Lost the connection. Nothing was saved.', 'Nothing was changed.', 'Tasks didn’t answer. Nothing was sent.\n', 'It stopped. Nothing was created.', 'Nothing was posted.'])('%j ends by saying it', (said) => {
    expect(saysNothingHappened(said)).toBe(true);
  });
  it.each(['Lost the connection.', 'Undone. Nothing was saved, and nobody was told.', 'Nothing was saved, so try again.', '', null, undefined])('%j does not', (said) => {
    expect(saysNothingHappened(said)).toBe(false);
  });
});

describe('the turn notice says what was not changed once', () => {
  it('a message ending "Nothing was saved." gets no second line', () => {
    render(<TurnNotice end={{ kind: 'failed', notice: { message: 'Lost the connection. Nothing was saved.', recovery: 'retry' } }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
    const text = screen.getByRole('alert').textContent;
    expect(count(text, /Nothing was/g)).toBe(1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('every sentence of that family counts as already said', () => {
    for (const said of ['Nothing was changed.', 'Nothing was sent.', 'Nothing was created.', 'Nothing was posted.']) {
      render(<TurnNotice end={{ kind: 'failed', notice: { message: `It stopped. ${said}`, recovery: 'retry' } }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
      expect(count(screen.getByRole('alert').textContent, /Nothing was/g)).toBe(1);
      cleanup();
    }
  });

  it('a message that does not say it still gets the line, once', () => {
    render(<TurnNotice end={{ kind: 'failed', notice: { message: 'The answer stopped before it finished.', recovery: 'retry' } }} offline={false} changed={changed} onRetry={noop} onNewChat={noop} />);
    expect(screen.getByRole('alert').querySelector('.s')?.textContent).toBe('Nothing was changed.');
    expect(count(screen.getByRole('alert').textContent, /Nothing was/g)).toBe(1);
  });
});

const failed = (summary: string) => ({ status: 'failed', action: 'Add task', summary, created: [], notifications: [], partial_failures: [], idempotency_key: 'k', retryable: true, at: new Date().toISOString() }) as unknown as ActionReceipt;

describe('the failed receipt says what was not saved once', () => {
  it('a summary ending "Nothing was saved." gets no second line', () => {
    const { container } = render(<Receipt receipt={failed('Tasks didn’t answer. Nothing was saved.')} idempotencyKey="k" />);
    expect(count(container.textContent, /Nothing was saved/g)).toBe(1);
  });

  it('a summary that does not say it still gets the line, once', () => {
    const { container } = render(<Receipt receipt={failed('Tasks didn’t answer.')} idempotencyKey="k" />);
    expect(container.querySelector('.sub')?.textContent).toBe('Nothing was saved.');
    expect(count(container.textContent, /Nothing was saved/g)).toBe(1);
  });

  it('the plan’s own line ("Nothing was sent.") follows the same rule', () => {
    const { container } = render(<Receipt receipt={failed('The plan didn’t go out.')} idempotencyKey="k" failedLine="Nothing was sent." />);
    expect(count(container.textContent, /Nothing was sent/g)).toBe(1);
    const { container: said } = render(<Receipt receipt={failed('The plan didn’t go out. Nothing was sent.')} idempotencyKey="k" failedLine="Nothing was sent." />);
    expect(count(said.textContent, /Nothing was sent/g)).toBe(1);
  });
});

/** Full check, 31 Dec 2026: "6 players told · push and in_app and email" for two players, told three ways each. */
describe('the receipt says who was told once each, in plain words', () => {
  const sent = (notifications: object[]) => ({ ...failed('Bus time is sent.'), status: 'completed', notifications }) as unknown as ActionReceipt;

  it('two players told by push, in the app and by email are two players', () => {
    const to = ['Eli Brandt', 'Maya Ortiz'];
    const { container } = render(<Receipt receipt={sent(['push', 'in_app', 'email'].map((channel) => ({ channel, recipients: 2, status: 'sent', to })))} idempotencyKey="k" />);
    expect(container.textContent).toContain('2 players told · push, in the app, email');
    expect(container.textContent).not.toMatch(/6 players|in_app/);
  });

  it('different players on each way are all counted', () => {
    const { container } = render(<Receipt receipt={sent([{ channel: 'push', recipients: 1, status: 'sent', to: ['Eli Brandt'] }, { channel: 'email', recipients: 2, status: 'sent', to: ['Maya Ortiz', 'Jonah Okafor'] }])} idempotencyKey="k" />);
    expect(container.textContent).toContain('3 players told');
  });
});
