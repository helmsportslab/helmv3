import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskStep, AskTurnRead } from '../../../../../data/coachhelm-chat-thread';
import { AskLook } from '../../look';
import { islandModel } from '../model';
import { readChipParts, TurnIsland } from '../TurnIsland';

const turn = (steps: AskStep[]) => ({ role: 'assistant' as const, id: 't1', steps, envelopes: [], blocks: [], note: null, answerText: '', work: null, followUps: [], active: true });
const model = (steps: AskStep[], live: boolean, hasText = false) => islandModel(turn(steps), { live, hasText, waitingForCoach: false, seconds: live ? null : 2, ended: false, ordered: true });

const THINKING: AskStep[] = [
  { id: 'a', label: 'Reading 40 player rounds', done: 'Read 40 player rounds', state: 'done', detail: 'Oct 2 to Dec 12' },
  { id: 'b', label: 'Finding putt distances', done: 'Found putt distances', state: 'done', detail: '612 putts' },
  { id: 'c', label: 'Comparing 3 distance bands', state: 'active' },
  { id: 'd', label: 'Checking what moved since Monday', state: 'next' },
];
const DONE: AskStep[] = THINKING.map((s) => ({ ...s, state: 'done' as const }));
const READS = [
  { ref: 'r1', tool: 'get_team_overview', name: 'Team stats', chip: 'Team stats · Oct 2 to Dec 12' },
  { ref: 'r2', tool: 'get_putting_distance_profile', name: 'Putt distances', chip: 'Putt distances' },
] as unknown as AskTurnRead[];

const draw = (look: 'a' | undefined, props: Partial<Parameters<typeof TurnIsland>[0]> & { model: ReturnType<typeof model> }) =>
  render(
    <AskLook.Provider value={look}>
      <TurnIsland summary="Read 40 rounds" meta="2s" words={null} open onToggle={vi.fn()} reads={READS} {...props} />
    </AskLook.Provider>,
  );

describe('Ask option A, step 3: asking (STATES `thinking` and `stream`)', () => {
  afterEach(cleanup);

  it('a read chip is its name and the window from its chip; a chip that is only its name has no window', () => {
    expect(readChipParts({ name: 'Team stats', chip: 'Team stats · Oct 2 to Dec 12' })).toEqual({ name: 'Team stats', detail: 'Oct 2 to Dec 12' });
    expect(readChipParts({ name: 'Putt distances', chip: 'Putt distances' })).toEqual({ name: 'Putt distances', detail: null });
  });

  it('thinking: the list is titled by what it is doing now, the steps hang under it with their meta, and the reads are chips', () => {
    const { container } = draw('a', { model: model(THINKING, true) });
    const head = screen.getByRole('button', { name: /Comparing 3 distance bands/ });
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).not.toContain('Working on your question');
    expect(head.querySelector('.mk')?.className).toContain('is-active');
    const rows = [...container.querySelectorAll('.steps .st')].map((li) => li.className.match(/is-(\w+)/)?.[1]);
    expect(rows).toEqual(['done', 'done', 'active', 'waiting']);
    expect(container.querySelector('.steps')?.textContent).toContain('Oct 2 to Dec 12');
    const chips = screen.getByRole('list', { name: 'What CoachHelm read' });
    expect([...chips.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Team statsOct 2 to Dec 12', 'Putt distances', 'Comparing 3 distance bands']);
    // The step still running is a grey chip after the reads it has finished, and it is not read out twice.
    const pending = chips.querySelector('li.is-pending');
    expect(pending?.textContent).toBe('Comparing 3 distance bands');
    expect(pending?.getAttribute('aria-hidden')).toBe('true');
    expect(chips.querySelectorAll('li.is-pending')).toHaveLength(1);
  });

  it('streaming: once every step is done the line already says what the work came to, its ring closed, before the turn ends', () => {
    const { container } = draw('a', { model: model(DONE, true, true), open: false });
    const head = screen.getByRole('button', { name: /Read 40 rounds/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.querySelector('.mk')?.className).toContain('is-done');
    expect(container.textContent).not.toContain('Writing the answer');
    expect(container.querySelector('.ch-aka-reads')).toBeNull();
  });

  it('settled: the work line is the summary and its time, and it opens the steps', () => {
    const onToggle = vi.fn();
    draw('a', { model: model(DONE, false), open: false, onToggle });
    const head = screen.getByRole('button', { name: /Read 40 rounds/ });
    expect(head.textContent).toContain('2s');
    fireEvent.click(head);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('today’s look is unchanged: the open panel is "Working on your question" and draws no read chips', () => {
    const { container } = draw(undefined, { model: model(THINKING, true) });
    expect(screen.getByRole('button', { name: /Working on your question/ })).toBeTruthy();
    expect(container.querySelector('.ch-aka-reads')).toBeNull();
  });
});
