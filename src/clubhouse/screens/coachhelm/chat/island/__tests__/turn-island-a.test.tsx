import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskStep } from '../../../../../data/coachhelm-chat-thread';
import { AskLook } from '../../look';
import { islandModel } from '../model';
import { TurnIsland } from '../TurnIsland';
import { WORK_ROWS, workRows } from '../TurnWork';

const turn = (steps: AskStep[], thought: { text: string; seq: number | null } | null = null) => ({ role: 'assistant' as const, id: 't1', steps, thought, envelopes: [], blocks: [], note: null, answerText: '', work: null, followUps: [], active: true });
const model = (steps: AskStep[], live: boolean, hasText = false, thought: { text: string; seq: number | null } | null = null) => islandModel(turn(steps, thought), { live, hasText, waitingForCoach: false, seconds: live ? null : 2, ended: false, ordered: true });

const THINKING: AskStep[] = [
  { id: 'a', label: 'Reading 40 player rounds', done: 'Read 40 player rounds', state: 'done', detail: 'Oct 2 to Dec 12' },
  { id: 'b', label: 'Finding putt distances', done: 'Found putt distances', state: 'done', detail: '612 putts' },
  { id: 'c', label: 'Comparing 3 distance bands', state: 'active' },
  { id: 'd', label: 'Checking what moved since Monday', state: 'next' },
];
const DONE: AskStep[] = THINKING.map((s) => ({ ...s, state: 'done' as const }));
const draw = (look: 'a' | undefined, props: Partial<Parameters<typeof TurnIsland>[0]> & { model: ReturnType<typeof model> }) =>
  render(
    <AskLook.Provider value={look}>
      <TurnIsland summary="Read 40 rounds" meta="2s" words={null} open onToggle={vi.fn()} {...props} />
    </AskLook.Provider>,
  );

describe('Ask option A, step 3: asking (STATES `thinking` and `stream`)', () => {
  afterEach(cleanup);

  const mark = (c: HTMLElement) => c.querySelector('.hd .mk')?.className;
  const states = (c: HTMLElement) => [...c.querySelectorAll('.steps .st')].map((li) => li.className.match(/is-(\w+)/)?.[1]);

  it('thinking: one status, in one place: the line says the running step, the list under it says the others and what they found', () => {
    const { container } = draw('a', { model: model(THINKING, true) });
    const head = screen.getByRole('button', { name: /Comparing 3 distance bands/ });
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).not.toContain('Working on your question');
    expect(mark(container)).toContain('is-active');
    expect(states(container)).toEqual(['done', 'done', 'waiting']);
    expect(container.querySelector('.steps')?.textContent).toContain('Oct 2 to Dec 12');
    // Said once on the whole island: not again in the list, and in no strip of chips.
    expect(container.textContent!.split('Comparing 3 distance bands')).toHaveLength(2);
    expect(screen.queryByRole('list', { name: 'What CoachHelm read' })).toBeNull();
  });

  it('a live title is the line while it is the newest thing said, and the step that starts after it takes the line back', () => {
    const steps: AskStep[] = [{ id: 'a', label: 'Reading 40 player rounds', done: 'Read 40 player rounds', state: 'done', seq: 1 }, { id: 'b', label: 'Finding putt distances', state: 'active', seq: 3 }];
    const older = draw('a', { model: model(steps, true, false, { text: 'Working out which putts to look at', seq: 2 }) });
    expect(screen.getByRole('button', { name: /^Finding putt distances/ })).toBeTruthy();
    expect(older.container.textContent).not.toContain('Working out which putts');
    cleanup();
    const newer = draw('a', { model: model(steps, true, false, { text: 'Weighing slope against pace', seq: 4 }) });
    expect(screen.getByRole('button', { name: /^Weighing slope against pace/ })).toBeTruthy();
    // The running step is not named by the line now, so the list keeps it.
    expect(states(newer.container)).toEqual(['done', 'active']);
  });

  it('a live title never outlives the first words, and none at all leaves the line standing on its own', () => {
    expect(model(DONE, true, true, { text: 'Weighing slope against pace', seq: 99 }).thinking).toBe(false);
    expect(model([], true).head).toBe('Reading your question');
    expect(model([], true, false, { text: 'Working out which putts to look at', seq: 1 }).head).toBe('Working out which putts to look at');
  });

  it('streaming: once every step is done the line already says what the work came to, its ring closed, before the turn ends', () => {
    const { container } = draw('a', { model: model(DONE, true, true), open: false });
    const head = screen.getByRole('button', { name: /Read 40 rounds/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(mark(container)).toContain('is-done');
    expect(container.textContent).not.toContain('Writing the answer');
    expect(container.querySelector('.steps')).toBeNull();
  });

  it('settled: the work line is the summary and its time, and it opens the steps', () => {
    const onToggle = vi.fn();
    draw('a', { model: model(DONE, false), open: false, onToggle });
    const head = screen.getByRole('button', { name: 'Read 40 rounds, 2s' });
    fireEvent.click(head);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('a long list folds its oldest finished steps into one row that opens them, and never a step still to finish', () => {
    const many: AskStep[] = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, label: `Step ${i}`, state: i < 6 ? ('done' as const) : i === 6 ? ('active' as const) : ('next' as const) }));
    const m = model(many, true);
    const folded = workRows(m.steps, { live: true, named: m.headStep, all: false });
    expect(folded.rows.length + 1).toBe(WORK_ROWS);
    expect(folded.earlier + folded.rows.length).toBe(7);
    expect(folded.rows.map((r) => r.state)).toEqual(['done', 'done', 'waiting']);
    expect(workRows(m.steps, { live: true, named: m.headStep, all: true })).toEqual({ earlier: 0, rows: m.steps.filter((s) => s.id !== m.headStep) });
    const onShowAll = vi.fn();
    draw('a', { model: m, onShowAll });
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 earlier steps' }));
    expect(onShowAll).toHaveBeenCalledTimes(1);
    // A settled turn opened by hand shows every step.
    const over = model(many.map((s) => ({ ...s, state: 'done' as const })), false);
    expect(workRows(over.steps, { live: false, named: null, all: false }).rows).toHaveLength(8);
  });

  it('a finished step whose read can be opened is a key that says what it found', () => {
    const onOpenStep = vi.fn();
    draw('a', { model: model([{ id: 'a', label: 'Finding putt distances', done: 'Found putt distances', state: 'done', detail: '612 putts', ref: 'e2' }, THINKING[2]!], true), onOpenStep });
    fireEvent.click(screen.getByRole('button', { name: 'Found putt distances, 612 putts. Open what it found' }));
    expect(onOpenStep).toHaveBeenCalledWith('e2', 'Found putt distances');
  });

  it('today’s look is unchanged: the open panel is "Working on your question", not option A’s line', () => {
    const { container } = draw(undefined, { model: model(THINKING, true) });
    expect(screen.getByRole('button', { name: /Working on your question/ })).toBeTruthy();
    expect(container.querySelector('.ch-aka-work')).toBeNull();
  });
});
