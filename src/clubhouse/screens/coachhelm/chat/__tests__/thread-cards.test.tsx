import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * The thread hands its task cards what their built behaviours need (CAPABILITIES 0.8, 0.9): the way to edit a waiting card,
 * the server's word on that edit, and the one safe "approve all" under several cards in a turn.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ASK_CARD_STATES } from '../../../../preview/fixtures-ask-cards';
import { capTask } from '../../../../preview/fixtures-chat-capabilities';
import { ASK_MSGS_ACTION } from '../../../../preview/fixtures-ask-thread';
import { ToastProvider } from '../../../../ui/Toast';
import { AskLook } from '../look';
import { AskThread, type AskThreadProps } from '../Thread';

const wrap = (node: ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);
const thread = (over: Partial<AskThreadProps> = {}) => (
  <AskThread messages={ASK_CARD_STATES.several!.messages} busy={false} error={null} offline={false} phone={false} players={[]} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()} onNewChat={vi.fn()} evidenceFocus={null} onOpenEvidence={vi.fn()} {...over} />
);
const keyOf = (tool: string) => capTask(tool)!.proposal.idempotency_key;
const cards = () => [...document.querySelectorAll<HTMLElement>('.ch-ak-task')];

afterEach(cleanup);

describe('several cards in one turn', () => {
  it('draws each card, and under the last one the bar that approves the safe ones together', () => {
    const onApproveAll = vi.fn();
    render(wrap(thread({ onApproveAll })));
    expect(cards().length).toBe(3);
    // The lock cannot be undone, so it is never in a batch: two of the three go together.
    expect(screen.getByText('Approve 2 of 3 together')).toBeTruthy();
    expect(screen.getByText('Not included: it cannot be undone, so it is confirmed on its own.')).toBeTruthy();
    expect(document.querySelector('.ch-akc-deck > .ch-ak-task + .ch-akc-all')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve these 2' }));
    expect(onApproveAll).toHaveBeenCalledWith([keyOf('create_event'), keyOf('create_task')]);
  });

  it('offers no bar when the shell cannot approve several (each card is decided on its own), and none for one card', () => {
    render(wrap(thread()));
    expect(cards().length).toBe(3);
    expect(document.querySelector('.ch-akc-all')).toBeNull();
    cleanup();
    render(wrap(thread({ messages: ASK_MSGS_ACTION, onApproveAll: vi.fn() })));
    expect(cards().length).toBe(1);
    expect(document.querySelector('.ch-akc-all, .ch-akc-deck')).toBeNull();
  });

  it('leaves a card out of the batch while its edit form is open: what is on screen is not what would be confirmed', () => {
    render(wrap(thread({ onApproveAll: vi.fn(), onEditCard: vi.fn() })));
    fireEvent.click(cards()[0]!.querySelector<HTMLButtonElement>('[data-ch-card-edit]')!);
    // One card left that could go, and one card is decided on the card: no bar.
    expect(document.querySelector('.ch-akc-all')).toBeNull();
  });
});

describe('cards approved together, in option A', () => {
  const [event, task] = [keyOf('create_event'), keyOf('create_task')];
  type Part = { type: string; approval?: { id: string } };
  /** The two cards that can go together, each with the receipt it has by now. */
  const two = (receipts: Record<string, Record<string, unknown>> = {}) => {
    const lock = keyOf('lock_lineup');
    return ASK_CARD_STATES.several!.messages.map((m) => {
      if (m.role !== 'assistant') return m;
      const parts = (m.parts as unknown as Array<Part & { id?: string }>).filter((p) => p.approval?.id !== lock && p.id !== `proposal-${lock}`);
      const answered = parts.map((p) => (p.approval && receipts[p.approval.id] ? { ...p, state: 'approval-responded', approval: { ...p.approval, approved: true } } : p));
      return { ...m, parts: [...answered, ...Object.entries(receipts).map(([key, data]) => ({ type: 'data-action-receipt', id: `receipt-${key}`, data }))] };
    }) as unknown as AskThreadProps['messages'];
  };
  const receipt = (status: string, over: Record<string, unknown> = {}) => ({ status, action: 'x', summary: 'It is in.', created: [], notifications: [], partial_failures: [], retryable: false, at: '2026-12-22T12:00:00.000Z', ...over });
  const held = () => receipt('held', { held_until: new Date(Date.now() + 8000).toISOString() });
  const look = (over: Partial<AskThreadProps>) => wrap(<AskLook.Provider value="a">{thread({ onApproveAll: vi.fn(), ...over })}</AskLook.Provider>);
  const bar = () => document.querySelector<HTMLElement>('.ch-akc-all')!;
  /** Every key on the cards that would take a press. */
  const live = () => [...document.querySelectorAll<HTMLButtonElement>('.ch-ak-task .btns button')].filter((b) => !b.disabled).map((b) => b.textContent);

  it('once they are sent no card takes a press of its own: it could not change what happens. A lost request gives the keys back', () => {
    const { rerender } = render(look({ messages: two() }));
    expect(live()).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    expect(live()).toEqual([]);
    expect(document.querySelectorAll('.ch-ak-task[data-phase="confirming"]')).toHaveLength(2);
    expect(bar().dataset.phase).toBe('confirming');
    rerender(look({ messages: two(), busy: false }));
    expect(live()).toHaveLength(4);
    expect(bar().dataset.phase).toBe('waiting');
  });

  it('a later request of another kind does not make a card that waits again read as sent', () => {
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    rerender(look({ messages: two(), busy: false }));
    rerender(look({ messages: two(), busy: true }));
    expect(document.querySelectorAll('.ch-ak-task[data-phase="confirming"]')).toHaveLength(0);
  });

  it('the first number drawn is the hold’s own', () => {
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    rerender(look({ messages: two({ [event]: held(), [task]: held() }), busy: true }));
    expect(bar().querySelector('b')?.textContent).toBe('Both save in 8 seconds');
  });

  it('one undone and one saved ends as that, and never goes back to "Approving"', () => {
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    rerender(look({ messages: two({ [event]: held(), [task]: held() }), busy: true }));
    rerender(look({ messages: two({ [event]: receipt('cancelled'), [task]: held() }), busy: true }));
    expect(bar().querySelector('b')?.textContent).toBe('1 of 2 saves in 8 seconds');
    rerender(look({ messages: two({ [event]: receipt('cancelled'), [task]: receipt('completed') }), busy: true }));
    expect(bar().querySelector('b')?.textContent).toBe('1 saved, 1 undone');
    expect(bar().querySelector('button')).toBeNull();
  });

  it('stopped: the bar says which card stopped it and what became of the other', () => {
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    rerender(look({ messages: two({ [event]: held(), [task]: held() }), busy: true }));
    const refused = { ...receipt('failed', { summary: 'It is already there. Nothing was saved.' }), retryable: false };
    rerender(look({ messages: two({ [event]: receipt('completed'), [task]: refused }), busy: false }));
    expect(bar().dataset.phase).toBe('stopped');
    expect(bar().querySelector('b')?.textContent).toBe('Stopped at the second card');
    expect(bar().querySelector('span:not(.ck)')?.textContent).toBe('That card says why. 1 saved.');
  });

  it('stopped with a card still to come: that card is given back whole, and the bar counts it', () => {
    // The third card of the fixture cannot be undone, so it never joins a batch; a copy of the second stands in for it here.
    const third = `${task}-third`;
    const three = (receipts: Record<string, Record<string, unknown>> = {}) =>
      two(receipts).map((m) => {
        if (m.role !== 'assistant') return m;
        const parts = m.parts as unknown as Array<Part & { id?: string; toolCallId?: string; data?: { idempotency_key?: string }; state?: string }>;
        const copies = parts
          .filter((p) => p.approval?.id === task || p.id === `proposal-${task}`)
          .map((p) =>
            p.approval
              ? { ...p, toolCallId: `${p.toolCallId}-third`, state: receipts[third] ? 'approval-responded' : 'approval-requested', approval: { id: third, ...(receipts[third] ? { approved: true } : {}) } }
              : { ...p, id: `proposal-${third}`, data: { ...p.data, idempotency_key: third } },
          );
        return { ...m, parts: [...parts, ...copies] };
      }) as unknown as AskThreadProps['messages'];
    const { rerender } = render(look({ messages: three() }));
    expect(cards()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Approve all 3' }));
    rerender(look({ messages: three(), busy: true }));
    rerender(look({ messages: three({ [event]: held(), [task]: held(), [third]: held() }), busy: true }));
    expect(bar().querySelector('b')?.textContent).toBe('All 3 save in 8 seconds');
    rerender(look({ messages: three({ [event]: receipt('completed'), [task]: receipt('failed') }), busy: false }));
    expect([...cards()].map((c) => (c as HTMLElement).dataset.phase)).toEqual(['saved', 'failed', 'proposed']);
    expect(bar().querySelector('b')?.textContent).toBe('Stopped at the second card');
    expect(bar().querySelector('span:not(.ck)')?.textContent).toBe('That card says why. 1 saved, 1 still waiting.');
  });

  it('undone from the bar: focus goes to the bar that says so, and no card pulls the page to itself', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    scrolled.mockClear();
    rerender(look({ messages: two({ [event]: held(), [task]: held() }), busy: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo both' }));
    expect(bar().querySelector('b')?.textContent).toBe('Undoing…');
    // No clock says a number any more, in the bar or on a card: nothing is about to be saved.
    expect(document.querySelectorAll('.receipt.is-hold')).toHaveLength(2);
    expect(document.querySelectorAll('.cd .n')).toHaveLength(0);
    await waitFor(() => expect(bar().querySelector('b')?.textContent).toBe('Undone. Neither was saved'));
    // Focus moves in an effect after the words are drawn, so it is waited for too.
    await waitFor(() => expect(document.activeElement).toBe(bar()));
    expect(scrolled).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  /** The two cards once the coach pressed Stop before the hold began: confirmed, and nobody has said yet what came of them. */
  const onTheirWay = () => two().map((m) => (m.role !== 'assistant' ? m : { ...m, parts: (m.parts as unknown as Part[]).map((p) => (p.approval ? { ...p, state: 'approval-responded', approval: { ...p.approval, approved: true } } : p)) })) as unknown as AskThreadProps['messages'];

  it('Stop before the hold begins: the bar stays, with nothing to press, until the server says how they ended', () => {
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    // The message box is the coach's again at once, and the server is taking the cards back.
    rerender(look({ messages: onTheirWay(), busy: false }));
    expect(bar().dataset.phase).toBe('confirming');
    expect(live()).toEqual([]);
    rerender(look({ messages: two({ [event]: receipt('cancelled'), [task]: receipt('cancelled') }), busy: false }));
    expect(bar().querySelector('b')?.textContent).toBe('Undone. Neither was saved');
  });

  it('and when the server never heard them, they wait for the coach again, with the bar offering both', () => {
    const { rerender } = render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    rerender(look({ messages: two(), busy: true }));
    rerender(look({ messages: onTheirWay(), busy: false }));
    rerender(look({ messages: two(), busy: false }));
    expect(bar().dataset.phase).toBe('waiting');
    expect(live()).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Approve both' })).toBeTruthy();
  });

  it('"Review one by one" starts at the first of these cards, with its Confirm in hand', () => {
    render(look({ messages: two() }));
    fireEvent.click(screen.getByRole('button', { name: 'Review one by one' }));
    expect(document.activeElement).toBe(cards()[0]!.querySelector('.btns .ch-btn--primary'));
  });
});

describe('edit mode in the thread', () => {
  it('a card offers Edit only when the thread is given the way to send it, and sends the approval id', () => {
    render(wrap(thread()));
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    cleanup();
    const onEditCard = vi.fn();
    render(wrap(thread({ onEditCard })));
    // The lock declares nothing editable, so two of the three offer it.
    expect(screen.getAllByRole('button', { name: 'Edit' }).length).toBe(2);
    fireEvent.click(cards()[1]!.querySelector<HTMLButtonElement>('[data-ch-card-edit]')!);
    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: 'Post your Ridgeline round tonight' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEditCard).toHaveBeenCalledWith(keyOf('create_task'), { title: 'Post your Ridgeline round tonight' });
  });

  it('shows the server\'s refusal of that edit on the card it was about', () => {
    const onEditCard = vi.fn();
    const base = ASK_CARD_STATES.several!.messages;
    const { rerender } = render(wrap(thread({ onEditCard })));
    fireEvent.click(cards()[1]!.querySelector<HTMLButtonElement>('[data-ch-card-edit]')!);
    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    const refused = base.map((m) => (m.role === 'assistant' ? { ...m, parts: [...m.parts, { type: 'data-card-revision', id: `revision-${keyOf('create_task')}`, data: { key: keyOf('create_task'), accepted: false, kind: 'invalid', reason: 'Task: Say what to post.' } }] } : m)) as AskThreadProps['messages'];
    rerender(wrap(thread({ onEditCard, messages: refused })));
    expect(cards()[1]!.querySelector('[role="alert"]')?.textContent).toContain('Task: Say what to post.');
    expect(cards()[0]!.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('quick chat mounts the same thread, compact', () => {
  it('has Edit on the card and the bar under several cards, as Ask has', () => {
    const onApproveAll = vi.fn();
    const onEditCard = vi.fn();
    render(wrap(thread({ density: 'compact', phone: true, onApproveAll, onEditCard })));
    expect(cards().length).toBe(3);
    expect(screen.getAllByRole('button', { name: 'Edit' }).length).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'Approve these 2' }));
    expect(onApproveAll).toHaveBeenCalledWith([keyOf('create_event'), keyOf('create_task')]);
    fireEvent.click(cards()[1]!.querySelector<HTMLButtonElement>('[data-ch-card-edit]')!);
    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: 'Post your Ridgeline round tonight' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEditCard).toHaveBeenCalledWith(keyOf('create_task'), { title: 'Post your Ridgeline round tonight' });
  });
});
