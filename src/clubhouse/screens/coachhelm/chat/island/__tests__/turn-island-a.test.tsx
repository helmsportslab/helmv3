import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskStep } from '../../../../../data/coachhelm-chat-thread';
import { islandModel } from '../model';
import { TurnIsland } from '../TurnIsland';

const turn = (steps: AskStep[], thought: { text: string; seq: number | null } | null = null) => ({ role: 'assistant' as const, id: 't1', steps, thought, envelopes: [], blocks: [], note: null, answerText: '', work: null, followUps: [], active: true });
const model = (steps: AskStep[], live: boolean, hasText = false, thought: { text: string; seq: number | null } | null = null) => islandModel(turn(steps, thought), { live, hasText, waitingForCoach: false, seconds: live ? null : 2, ended: false, ordered: true });

const THINKING: AskStep[] = [
  { id: 'a', label: 'Reading 40 player rounds', done: 'Read 40 player rounds', state: 'done', detail: 'Oct 2 to Dec 12' },
  { id: 'b', label: 'Finding putt distances', done: 'Found putt distances', state: 'done', detail: '612 putts' },
  { id: 'c', label: 'Comparing 3 distance bands', state: 'active' },
  { id: 'd', label: 'Checking what moved since Monday', state: 'next' },
];
const DONE: AskStep[] = THINKING.map((s) => ({ ...s, state: 'done' as const }));
const draw = (props: Partial<Parameters<typeof TurnIsland>[0]> & { model: ReturnType<typeof model> }) =>
  render(
      <TurnIsland summary="Read 40 rounds" meta="2s" words={null} open onToggle={vi.fn()} {...props} />
    ,
  );

describe('Ask option A, step 3: asking (STATES `thinking` and `stream`)', () => {
  afterEach(cleanup);

  const mark = (c: HTMLElement) => c.querySelector('.hd .mk')?.className;
  const line = (c: HTMLElement) => c.querySelector('.hd .t')?.textContent;

  // RD-010, "Thinking": while it works the line stands alone, even if asked to be open.
  it('thinking: one status line saying the running step, with no list, no key and no count under it', () => {
    const { container } = draw({ model: model(THINKING, true) });
    expect(line(container)).toBe('Comparing 3 distance bands');
    expect(container.textContent).not.toContain('Working on your question');
    expect(mark(container)).toContain('is-active');
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('.steps')).toBeNull();
    expect(container.textContent).not.toContain('earlier steps');
    // The highlight is an empty veil over the words: the words are in the document once.
    expect(container.textContent!.split('Comparing 3 distance bands')).toHaveLength(2);
    expect(container.querySelector('.hd .t .hl')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.hd .t .hl')?.textContent).toBe('');
  });

  it('a live title is the line while it is the newest thing said, and the step that starts after it takes the line back', () => {
    const steps: AskStep[] = [{ id: 'a', label: 'Reading 40 player rounds', done: 'Read 40 player rounds', state: 'done', seq: 1 }, { id: 'b', label: 'Finding putt distances', state: 'active', seq: 3 }];
    const older = draw({ model: model(steps, true, false, { text: 'Working out which putts to look at', seq: 2 }) });
    expect(line(older.container)).toBe('Finding putt distances');
    cleanup();
    const newer = draw({ model: model(steps, true, false, { text: 'Weighing slope against pace', seq: 4 }) });
    expect(line(newer.container)).toBe('Weighing slope against pace');
  });

  it('a live title never outlives the first words, and none at all leaves the line standing on its own', () => {
    expect(model(DONE, true, true, { text: 'Weighing slope against pace', seq: 99 }).thinking).toBe(false);
    expect(model([], true).head).toBe('Reading your question');
    expect(model([], true, false, { text: 'Working out which putts to look at', seq: 1 }).head).toBe('Working out which putts to look at');
  });

  it('streaming: once every step is done the line already says what the work came to, its ring closed, before the turn ends', () => {
    const { container } = draw({ model: model(DONE, true, true), open: false });
    const head = screen.getByRole('button', { name: /Read 40 rounds/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(mark(container)).toContain('is-done');
    expect(container.textContent).not.toContain('Writing the answer');
    expect(container.querySelector('.steps')).toBeNull();
  });

  it('settled: the work line is the summary and its time, and it opens the steps', () => {
    const onToggle = vi.fn();
    draw({ model: model(DONE, false), open: false, onToggle });
    const head = screen.getByRole('button', { name: 'Read 40 rounds, 2s' });
    fireEvent.click(head);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('once the answer is there a tap opens every step', () => {
    const many: AskStep[] = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, label: `Step ${i}`, state: 'done' as const }));
    const { container } = draw({ model: model(many, false) });
    expect(container.querySelectorAll('.steps .st')).toHaveLength(8);
    expect(container.querySelector('.hd .t .hl')).toBeNull();
  });

  it('a finished step whose read can be opened is a key that says what it found', () => {
    const onOpenStep = vi.fn();
    draw({ model: model([{ id: 'a', label: 'Finding putt distances', done: 'Found putt distances', state: 'done', detail: '612 putts', ref: 'e2' }], false), onOpenStep });
    fireEvent.click(screen.getByRole('button', { name: 'Found putt distances, 612 putts. Open what it found' }));
    expect(onOpenStep).toHaveBeenCalledWith('e2', 'Found putt distances');
  });
});
