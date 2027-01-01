import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const actions = vi.hoisted(() => ({
  setChatTone: vi.fn(async (_id: string, _tone: string) => ({ success: true }) as { success: boolean; error?: string }),
  saveCoachFact: vi.fn(),
  deleteCoachFact: vi.fn(),
}));
vi.mock('@/app/golf/actions/coachhelm-ask', () => actions);
const toasts = vi.hoisted(() => vi.fn());
vi.mock('../../../../../ui/Toast', () => ({ useToast: () => toasts }));

import type { ComponentProps } from 'react';
import { AskKnowsPanel, useAskKnows } from '../KnowsPanel';

/** The page around the sheet: it holds what was saved, and takes the panel away when the sheet closes. */
function Panel({ open = true, ...p }: Omit<ComponentProps<typeof AskKnowsPanel>, 'kept'> & { open?: boolean }) {
  const kept = useAskKnows(p.knows);
  return open ? <AskKnowsPanel {...p} kept={kept} /> : null;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const knows = { tone: 'straight' as const, facts: [], teamId: 't1' };
const radio = (name: string) => screen.queryByRole('radio', { name });

// Prod audit 2026-11-15, CHATSET-01: the tone pill moved with no chat open and nothing was saved. Interim fix, until a coach-wide
// default tone exists (a migration, Nick's call): the control is a chat's, and a save that fails says so.
describe('Ask’s tone setting', () => {
  it('shows no tone control when no chat is open', () => {
    render(<Panel knows={knows} conversationId={null} />);
    expect(radio('Detailed')).toBeNull();
  });

  it('saves the tone on the open chat', async () => {
    render(<Panel knows={knows} conversationId="c1" />);
    await userEvent.click(radio('Detailed')!);
    expect(actions.setChatTone).toHaveBeenCalledWith('c1', 'detailed');
    expect(radio('Detailed')!.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts the pill back and says so when the save fails', async () => {
    actions.setChatTone.mockResolvedValueOnce({ success: false });
    render(<Panel knows={knows} conversationId="c1" />);
    await userEvent.click(radio('Team talk')!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The tone wasn’t saved. Try again.'));
    expect(radio('Straight')!.getAttribute('aria-checked')).toBe('true');
  });
});

/** Every toast the panel raised, so a test can let one run out. */
type Raised = { title: string; signal?: AbortSignal; action?: { run: () => void }; onExpire?: () => void };
describe('What CoachHelm knows, kept by the coach', () => {
  const withFacts = { ...knows, facts: [{ id: 'f1', text: 'We practice on Tuesdays' }, { id: 'f2', text: 'Avery is hurt' }] };
  const lines = () => screen.queryAllByRole('button', { name: /^Change: / }).map((b) => b.textContent);
  const last = () => toasts.mock.calls.at(-1)![0] as Raised;

  it('CH-13954 Undo brings a removed fact back and nothing was deleted', async () => {
    render(<Panel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove: We practice on Tuesdays' }));
    expect(lines()).toEqual(['Avery is hurt']);
    act(() => last().action!.run());
    expect(lines()).toEqual(['We practice on Tuesdays', 'Avery is hurt']);
    cleanup();
    expect(actions.deleteCoachFact).not.toHaveBeenCalled();
  });

  it('a delete still on its Undo as the page closes is sent by a request that outlives the page', async () => {
    const plain = window.fetch;
    let kept = false;
    actions.deleteCoachFact.mockImplementationOnce(async () => ((kept = window.fetch !== plain), { success: true }));
    render(<Panel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove: Avery is hurt' }));
    await act(async () => void window.dispatchEvent(new Event('pagehide')));
    expect(actions.deleteCoachFact).toHaveBeenCalledTimes(1);
    expect(kept).toBe(true);
    window.dispatchEvent(new Event('pageshow'));
    expect(window.fetch).toBe(plain);
  });

  it.each([
    ['an answer', () => Promise.resolve({ success: false })],
    ['a dropped connection', () => Promise.reject(new Error('offline'))],
  ])('CH-13954 a delete that fails (%s) puts the fact back and says so', async (_n, answer) => {
    actions.deleteCoachFact.mockImplementationOnce(answer);
    render(<Panel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove: We practice on Tuesdays' }));
    act(() => last().onExpire!());
    await waitFor(() => expect(lines()).toEqual(['We practice on Tuesdays', 'Avery is hurt']));
    expect(screen.getByRole('alert').textContent).toBe('That wasn’t removed. Try again.');
  });

  it('CH-13954 closing the panel sends the delete once, and takes its Undo away', async () => {
    actions.deleteCoachFact.mockResolvedValue({ success: true });
    render(<Panel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove: Avery is hurt' }));
    expect(actions.deleteCoachFact).not.toHaveBeenCalled();
    cleanup();
    expect(actions.deleteCoachFact.mock.calls).toEqual([['f2']]);
    expect(last().signal!.aborted).toBe(true);
  });

  it.each([
    ['an answer', () => Promise.resolve({ success: false })],
    ['a dropped connection', () => Promise.reject(new Error('offline'))],
  ])('a save that fails (%s) keeps the words that were typed', async (_n, answer) => {
    actions.saveCoachFact.mockImplementationOnce(answer);
    render(<Panel knows={knows} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Tell it something' }));
    await userEvent.type(screen.getByRole('textbox'), 'Van leaves at 6');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That wasn’t saved. Try again.');
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Van leaves at 6');
  });

  it('tapping a fact changes that one', async () => {
    actions.saveCoachFact.mockResolvedValueOnce({ success: true, id: 'f1' });
    render(<Panel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Change: We practice on Tuesdays' }));
    const box = screen.getByRole('textbox') as HTMLInputElement;
    expect(box.value).toBe('We practice on Tuesdays');
    await userEvent.clear(box);
    await userEvent.type(box, 'We practice on Mondays');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(actions.saveCoachFact).toHaveBeenCalledWith({ teamId: 't1', text: 'We practice on Mondays', id: 'f1' });
    await waitFor(() => expect(lines()).toEqual(['We practice on Mondays', 'Avery is hurt']));
  });
});

describe('Closing and reopening Chat settings', () => {
  const withFacts = { ...knows, facts: [{ id: 'f1', text: 'We practice on Tuesdays' }, { id: 'f2', text: 'Avery is hurt' }] };
  const lines = () => screen.queryAllByRole('button', { name: /^Change: / }).map((b) => b.textContent);
  const sheet = (open: boolean, conversationId: string | null = null) => <Panel open={open} knows={withFacts} conversationId={conversationId} />;

  it('keeps a changed fact in its new words', async () => {
    actions.saveCoachFact.mockResolvedValueOnce({ success: true, id: 'f1' });
    const { rerender } = render(sheet(true));
    await userEvent.click(screen.getByRole('button', { name: 'Change: We practice on Tuesdays' }));
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.type(screen.getByRole('textbox'), 'We practice on Mondays');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(lines()).toEqual(['We practice on Mondays', 'Avery is hurt']));
    rerender(sheet(false));
    rerender(sheet(true));
    expect(lines()).toEqual(['We practice on Mondays', 'Avery is hurt']);
  });

  it('keeps a removed fact gone', async () => {
    actions.deleteCoachFact.mockResolvedValue({ success: true });
    const { rerender } = render(sheet(true));
    await userEvent.click(screen.getByRole('button', { name: 'Remove: Avery is hurt' }));
    rerender(sheet(false));
    await act(async () => {});
    rerender(sheet(true));
    expect(lines()).toEqual(['We practice on Tuesdays']);
  });

  it('puts a fact back and says so when the delete sent on closing failed', async () => {
    actions.deleteCoachFact.mockResolvedValue({ success: false });
    const { rerender } = render(sheet(true));
    await userEvent.click(screen.getByRole('button', { name: 'Remove: Avery is hurt' }));
    rerender(sheet(false));
    await act(async () => {});
    rerender(sheet(true));
    expect(lines()).toEqual(['We practice on Tuesdays', 'Avery is hurt']);
    expect(screen.getByRole('alert').textContent).toBe('That wasn’t removed. Try again.');
  });

  it('keeps the tone picked for the chat', async () => {
    const { rerender } = render(sheet(true, 'c1'));
    await userEvent.click(radio('Detailed')!);
    rerender(sheet(false, 'c1'));
    rerender(sheet(true, 'c1'));
    expect(radio('Detailed')!.getAttribute('aria-checked')).toBe('true');
  });
});

// Owner rule, 11 Dec 2026: "No division comparison ever". What Ask says it can see names the Tour, never a college,
// division or high-school average.
describe('What CoachHelm can see', () => {
  it('lists the Tour as the only benchmark', async () => {
    // jsdom has no modal dialog: open and close just toggle the attribute.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
    render(<Panel knows={knows} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'What CoachHelm can see' }));
    const text = (await screen.findByText(/sourced golf reference/)).textContent ?? '';
    expect(text).toMatch(/Tour/);
    expect(text).not.toMatch(/college|high-school|high school|division|level/i);
  });
});

/** Full check, 31 Dec 2026: the settings are a dialog of their own, and Escape inside them closed the whole sheet. */
describe('Escape stays with what it was pressed in', () => {
  const inSheet = (over: { onKey?: () => void; onCancel?: () => void }) => {
    render(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- stands in for the sheet around the panel
      <div onKeyDown={(e) => { if (e.key === 'Escape') over.onKey?.(); }} {...{ onCancel: over.onCancel }}>
        <Panel knows={{ ...knows, facts: [{ id: 'f1', text: 'We practice on Tuesdays' }] }} conversationId={null} />
      </div>,
    );
  };

  it('in a fact being changed it leaves the fact, not the sheet', async () => {
    const onKey = vi.fn();
    inSheet({ onKey });
    await userEvent.click(screen.getByRole('button', { name: /^Change: / }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(onKey).not.toHaveBeenCalled();
  });

  it('in “What CoachHelm can see” it closes that pop-up only', async () => {
    const onCancel = vi.fn();
    inSheet({ onCancel });
    await userEvent.click(screen.getByRole('button', { name: /What CoachHelm can see/ }));
    act(() => {
      document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true }));
    });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
