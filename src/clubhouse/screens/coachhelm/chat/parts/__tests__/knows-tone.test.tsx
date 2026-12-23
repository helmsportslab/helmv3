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

import { AskKnowsPanel } from '../KnowsPanel';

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
    render(<AskKnowsPanel knows={knows} conversationId={null} />);
    expect(radio('Detailed')).toBeNull();
  });

  it('saves the tone on the open chat', async () => {
    render(<AskKnowsPanel knows={knows} conversationId="c1" />);
    await userEvent.click(radio('Detailed')!);
    expect(actions.setChatTone).toHaveBeenCalledWith('c1', 'detailed');
    expect(radio('Detailed')!.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts the pill back and says so when the save fails', async () => {
    actions.setChatTone.mockResolvedValueOnce({ success: false });
    render(<AskKnowsPanel knows={knows} conversationId="c1" />);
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
    render(<AskKnowsPanel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove: We practice on Tuesdays' }));
    expect(lines()).toEqual(['Avery is hurt']);
    act(() => last().action!.run());
    expect(lines()).toEqual(['We practice on Tuesdays', 'Avery is hurt']);
    cleanup();
    expect(actions.deleteCoachFact).not.toHaveBeenCalled();
  });

  it.each([
    ['an answer', () => Promise.resolve({ success: false })],
    ['a dropped connection', () => Promise.reject(new Error('offline'))],
  ])('CH-13954 a delete that fails (%s) puts the fact back and says so', async (_n, answer) => {
    actions.deleteCoachFact.mockImplementationOnce(answer);
    render(<AskKnowsPanel knows={withFacts} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove: We practice on Tuesdays' }));
    act(() => last().onExpire!());
    await waitFor(() => expect(lines()).toEqual(['We practice on Tuesdays', 'Avery is hurt']));
    expect(screen.getByRole('alert').textContent).toBe('That wasn’t removed. Try again.');
  });

  it('CH-13954 closing the panel sends the delete once, and takes its Undo away', async () => {
    actions.deleteCoachFact.mockResolvedValue({ success: true });
    render(<AskKnowsPanel knows={withFacts} conversationId={null} />);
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
    render(<AskKnowsPanel knows={knows} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Tell it something' }));
    await userEvent.type(screen.getByRole('textbox'), 'Van leaves at 6');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That wasn’t saved. Try again.');
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Van leaves at 6');
  });

  it('tapping a fact changes that one', async () => {
    actions.saveCoachFact.mockResolvedValueOnce({ success: true, id: 'f1' });
    render(<AskKnowsPanel knows={withFacts} conversationId={null} />);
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

// Owner rule, 11 Dec 2026: "No division comparison ever". What Ask says it can see names the Tour, never a college,
// division or high-school average.
describe('What CoachHelm can see', () => {
  it('lists the Tour as the only benchmark', async () => {
    // jsdom has no modal dialog: open and close just toggle the attribute.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
    render(<AskKnowsPanel knows={knows} conversationId={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'What CoachHelm can see' }));
    const text = (await screen.findByText(/sourced golf reference/)).textContent ?? '';
    expect(text).toMatch(/Tour/);
    expect(text).not.toMatch(/college|high-school|high school|division|level/i);
  });
});
