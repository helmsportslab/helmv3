// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { capTask } from '../../../../../preview/fixtures-chat-capabilities';
import { AskLook } from '../../look';
import { ApproveAll, batchPlan, type WaitingCard } from '..';
import { batchWords, stoppedWords, type BatchCount } from '../ApproveAll';
import { batchPhaseOf } from '../shell';

afterEach(cleanup);

const card = (tool: string, over: Partial<WaitingCard> = {}): WaitingCard => {
  const cap = capTask(tool)!;
  return { key: tool, tool, proposal: cap.proposal, ...over };
};
const FOUR = [card('create_event'), card('create_team_announcement'), card('create_goal'), card('lock_lineup')];

describe('approve all · which cards it may confirm together', () => {
  it('never includes a card that cannot be undone: a lineup lock is confirmed on its own', () => {
    const plan = batchPlan(FOUR);
    expect(plan.go.map((g) => g.key)).toEqual(['create_event', 'create_team_announcement', 'create_goal']);
    expect(plan.left).toEqual([{ key: 'lock_lineup', head: expect.any(String), why: 'no_undo' }]);
  });

  it('leaves out a card with a detail missing and a card with an edit open, and says why', () => {
    const missing = card('create_event');
    const plan = batchPlan([{ ...missing, proposal: { ...missing.proposal, missing: ['Start time'] } }, card('create_team_announcement', { editing: true }), card('create_goal'), card('create_task')]);
    expect(plan.left.map((l) => l.why)).toEqual(['missing', 'editing']);
    expect(plan.go.map((g) => g.key)).toEqual(['create_goal', 'create_task']);
  });

  it('keeps the order the cards were proposed in, which is the order the server confirms them in', () => {
    expect(batchPlan([card('create_goal'), card('create_event')]).go.map((g) => g.key)).toEqual(['create_goal', 'create_event']);
  });

  it('counts each person once across the cards that send', () => {
    const a = card('create_team_announcement');
    const both = batchPlan([a, { ...a, key: 'again' }]);
    expect(both.people).toBe(batchPlan([a]).people);
    expect(both.says).toMatch(/^2 actions\. 2 send to \d+ (person|people)\.$/);
  });
});

describe('approve all · the bar', () => {
  it('is not drawn for one card: that is the card’s own Confirm', () => {
    const { container } = render(<ApproveAll cards={[card('create_event'), card('lock_lineup')]} />);
    expect(container.firstChild).toBeNull();
  });

  it('names what it will approve and what it leaves, and hands back only those keys', () => {
    const onApproveAll = vi.fn();
    render(<ApproveAll cards={FOUR} onApproveAll={onApproveAll} />);
    expect(screen.getByText('Approve 3 of 4 together')).toBeTruthy();
    expect(screen.getByText('Not included: it cannot be undone, so it is confirmed on its own.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve these 3' }));
    expect(onApproveAll).toHaveBeenCalledWith(['create_event', 'create_team_announcement', 'create_goal']);
  });

  it('holds all of them in one window with one Undo', () => {
    const onUndoAll = vi.fn();
    render(<ApproveAll cards={FOUR} phase="held" seconds={6} onUndoAll={onUndoAll} />);
    expect(screen.getByText('Not saved yet. All 3 save in 6 seconds.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo all 3' }));
    expect(onUndoAll).toHaveBeenCalledWith(['create_event', 'create_team_announcement', 'create_goal']);
  });

  it('says where a batch stopped and that the rest wait again', () => {
    render(<ApproveAll cards={FOUR} phase="stopped" stoppedAt={{ head: 'Team announcement', place: 2, reopened: 1 }} />);
    expect(screen.getByText(/Stopped at “Team announcement”/)).toBeTruthy();
    expect(screen.getByText(/nothing after it was tried\. 1 card is waiting for you again\./)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('approve all in option A (the design’s "Approve both")', () => {
  const two = [card('create_event'), card('create_team_announcement')];
  const draw = (look: 'a' | undefined, cards: WaitingCard[], onApproveAll = vi.fn()) =>
    render(
      <AskLook.Provider value={look}>
        <ApproveAll cards={cards} onApproveAll={onApproveAll} />
      </AskLook.Provider>,
    );

  it('says "Approve both", one Undo for 8 seconds, and offers reading them one by one', () => {
    const onApproveAll = vi.fn();
    const { container } = draw('a', two, onApproveAll);
    expect(screen.getByText('One Undo covers both for 8 seconds')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Review one by one' })).toBeTruthy();
    expect(container.querySelector('.ch-akc-all__list')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve both' }));
    expect(onApproveAll).toHaveBeenCalledWith(['create_event', 'create_team_announcement']);
  });

  it('still lists what is left out, and keeps the long copy, when one card goes alone', () => {
    const { container } = draw('a', [...two, card('lock_lineup')]);
    expect(screen.queryByRole('button', { name: 'Review one by one' })).toBeNull();
    expect(container.querySelector('.ch-akc-all__list')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Approve these 2' })).toBeTruthy();
  });

  const at = (over: Partial<BatchCount>): BatchCount => ({ held: 0, saved: 0, partly: 0, failed: 0, undone: 0, waiting: 0, ...over });

  it.each([
    ['held', 2, at({ held: 2 }), 6, 'Both save in 6 seconds', 'Undo both'],
    ['held', 3, at({ held: 3 }), 1, 'All 3 save in 1 second', 'Undo all 3'],
    // One was taken back on its own card: what is left is said, not "both".
    ['held', 2, at({ held: 1, undone: 1 }), 5, '1 of 2 saves in 5 seconds', 'Undo'],
    ['held', 3, at({ held: 2, undone: 1 }), 5, '2 of 3 save in 5 seconds', 'Undo these 2'],
    // The ring has ended and the server is at work: nothing is claimed.
    ['held', 2, at({ held: 2 }), 0, 'Saving…', 'Undo both'],
    ['saved', 2, at({ saved: 2 }), 0, 'Both saved', null],
    ['saved', 2, at({ saved: 1, undone: 1 }), 0, '1 saved, 1 undone', null],
    ['saved', 3, at({ saved: 1, partly: 1, waiting: 1 }), 0, '1 saved, 1 partly saved, 1 still waiting', null],
    ['undone', 2, at({ undone: 2 }), 0, 'Undone. Neither was saved', null],
    ['undone', 3, at({ undone: 3 }), 0, 'Undone. None of the 3 was saved', null],
  ] as const)('says where the cards are (%s of %i)', (phase, n, count, seconds, title, undo) => {
    expect(batchWords(phase, n, count, seconds)).toMatchObject({ title, undo });
  });

  it('stopped: names the card by its place, since several can be a "New drill", and counts what became of the others', () => {
    expect(stoppedWords(at({ saved: 1, failed: 1, waiting: 1 }), 2)).toEqual({ title: 'Stopped at the second card', sub: 'That card says why. 1 saved, 1 still waiting.' });
    // Nothing came before it and nothing after: there is nothing to count.
    expect(stoppedWords(at({ failed: 1 }), 1).sub).toBe('That card says why.');
    // Nobody could check it: the bar does not say it was not saved.
    expect(stoppedWords(at({ saved: 1, failed: 1 }), 2, true)).toEqual({ title: 'Not sure the second card went through', sub: 'That card says where to look. 1 saved.' });
  });

  it('a batch is over once every card is: one undone and one saved is not still being approved', () => {
    expect(batchPhaseOf(['undone', 'saved'], false)).toBe('saved');
    expect(batchPhaseOf(['undone', 'held'], false)).toBe('held');
    expect(batchPhaseOf(['undone', 'undone'], false)).toBe('undone');
    expect(batchPhaseOf(['partly', 'saved'], false)).toBe('saved');
    expect(batchPhaseOf([null, null], false)).toBe('confirming');
    // The server has answered and one card was never run (another request has it): the bar does not wait for it.
    expect(batchPhaseOf(['saved', null], true)).toBe('saved');
    expect(batchPhaseOf(['saved', 'failed', null], true)).toBe('stopped');
  });

  it('while the cards are sent both keys stay where they were, and neither takes a press', () => {
    const onApproveAll = vi.fn();
    const { container } = render(
      <AskLook.Provider value="a">
        <ApproveAll cards={two} phase="confirming" onApproveAll={onApproveAll} />
      </AskLook.Provider>,
    );
    const [review, approve] = [...container.querySelectorAll<HTMLButtonElement>('.ch-akc-all__keys button')];
    expect(review!.disabled).toBe(true);
    expect(approve!.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(approve!);
    expect(onApproveAll).not.toHaveBeenCalled();
  });

  it('held: one ring and one Undo, which takes no press once the ring has ended', () => {
    const onUndoAll = vi.fn();
    const bar = (seconds: number) => (
      <AskLook.Provider value="a">
        <ApproveAll cards={two} phase="held" until={new Date(Date.now() + 6000).toISOString()} seconds={seconds} onUndoAll={onUndoAll} />
      </AskLook.Provider>
    );
    const { container, rerender } = render(bar(6));
    expect(container.querySelector('.cd .n')?.textContent).toBe('6');
    fireEvent.click(screen.getByRole('button', { name: 'Undo both' }));
    expect(onUndoAll).toHaveBeenCalledTimes(1);
    rerender(bar(0));
    expect(screen.getByText('Saving…')).toBeTruthy();
    expect(container.textContent).not.toContain('0');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo both' }).disabled).toBe(true);
  });

  it('today’s look keeps its own words', () => {
    draw(undefined, two);
    expect(screen.getByRole('button', { name: 'Approve all 2' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Review one by one' })).toBeNull();
  });
});
