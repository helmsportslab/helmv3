import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PP_PLAN_PART } from '../preview/fixtures-practice-plan';

const save = vi.fn();
const publish = vi.fn();
const moveStart = vi.fn();
const toast = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: (...a: unknown[]) => save(...a) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: (...a: unknown[]) => publish(...a) }));
vi.mock('@/app/golf/actions/practice-schedule', () => ({ movePracticeStart: (...a: unknown[]) => moveStart(...a) }));
vi.mock('../ui/Toast', () => ({ useToast: () => toast }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import { lateBlock, lateBody, lateKey, latePreview, overBy, startPreview, startSteps, stepLabel } from '../screens/practice/run-late';
import { ChClockProvider } from '../lib/use-clock';
import { RunningLate } from '../screens/practice/RunningLate';
import { PlanRun, shiftOffered } from '../screens/practice/PlanRun';

/** PRAC-2 (owner pick A, 3 Dec 2026): Running late, one sheet that shows the new times before it moves anything. */
const body = PP_PLAN_PART.draft.body; // Warm-up 30, Putting rotation 3 × 20, Move 10, Holes 60, Pressure finish 15, Wrap 5
const MIN = 60_000;
const start = new Date('2026-12-03T19:00:00Z');
const blocks = body.variants.main.blocks;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  save.mockReset().mockResolvedValue({ success: true, version: 4 });
  publish.mockReset().mockResolvedValue({ success: true });
  moveStart.mockReset().mockResolvedValue({ success: true, start: '2026-12-03T19:10:00.000Z' });
  toast.mockReset();
});

describe('the rest of practice, moved', () => {
  it('grows or shrinks only the block under way, by any of the steps', () => {
    for (const by of [-5, 5, 10, 15]) {
      const next = lateBody(body, 0, by).variants.main.blocks;
      expect(next[0]!.len).toBe(30 + by);
      expect(next.slice(1)).toEqual(blocks.slice(1));
    }
  });
  it('moves a rotation by whole minutes a turn, and says the real total', () => {
    const rot = lateBlock(blocks[1]!, 10);
    expect(rot).toMatchObject({ turnMin: 23, len: 69 }); // 10 over 3 turns is 3 a turn: 9 minutes, not 10
    const p = latePreview(body, start, 1, 10, null);
    expect(p.moved).toBe(9);
    expect(lateKey('rest', p.moved)).toBe('Move the rest 9 min later');
    expect(lateBlock(blocks[1]!, -5)).toMatchObject({ turnMin: 18, len: 54 }); // −5 over 3 is −2 a turn
  });
  it('never takes a block under 5 minutes, and says so when nothing moves', () => {
    const wrap = blocks.length - 1; // 5 minutes
    const p = latePreview(body, start, wrap, -5, null);
    expect(p.moved).toBe(0);
    expect(lateKey('rest', 0)).toBe('Nothing to move');
  });
  it('shows the block under way by its new end, and every block after it at its new start beside the old', () => {
    const p = latePreview(body, start, 1, 15, null);
    expect(p.rows[0]).toMatchObject({ id: 'rot', current: { end: new Date(start.getTime() + 105 * MIN), wasEnd: new Date(start.getTime() + 90 * MIN) } });
    expect(p.rows.slice(1).map((r) => [r.id, (r.at.getTime() - r.was.getTime()) / MIN])).toEqual([
      ['move', 15],
      ['holes', 15],
      ['finish', 15],
      ['wrap', 15],
    ]);
    expect(p.end.getTime() - p.wasEnd.getTime()).toBe(15 * MIN);
  });
  it('warns when the plan now runs past the practice, and never blocks it (R10)', () => {
    const eventEnd = new Date(start.getTime() + 180 * MIN);
    expect(latePreview(body, start, 0, 10, eventEnd).over).toBe(10);
    expect(latePreview(body, start, 0, -5, eventEnd).over).toBeNull();
    expect(overBy(new Date(0), null)).toBeNull();
  });
});

describe('the start, moved', () => {
  it('moves every block with the start, by exactly the step', () => {
    const p = startPreview(body, start, 10);
    expect(p.moved).toBe(10);
    expect(p.rows).toHaveLength(blocks.length);
    expect(p.rows.every((r) => r.at.getTime() - r.was.getTime() === 10 * MIN)).toBe(true);
  });
  it('offers no step that puts the start at or before now', () => {
    expect(startSteps(start, start.getTime() - 30 * MIN)).toEqual([-5, 5, 10, 15]);
    expect(startSteps(start, start.getTime() - 4 * MIN)).toEqual([5, 10, 15]);
  });
  it('labels the steps with a true minus', () => {
    expect([-5, 5].map(stepLabel)).toEqual(['−5', '+5']);
  });
});

describe('Running late', () => {
  const base = { open: true, onClose: vi.fn(), planId: 'p1', title: 'Plan', version: 3, body, start, zone: 'UTC', eventEnd: new Date(start.getTime() + 180 * MIN) };
  it('during practice: the key says the real minutes, Tell players is off, and one save and one publish move it', async () => {
    render(<RunningLate {...base} mode="rest" index={1} now={start.getTime() + 35 * MIN} />);
    expect(screen.getByRole('switch', { name: 'Tell players', hidden: true })).toHaveProperty('checked', false);
    fireEvent.click(screen.getByRole('radio', { name: '+10', hidden: true }));
    const key = screen.getByRole('button', { name: 'Move the rest 9 min later', hidden: true });
    expect(document.querySelector('[data-ch="run-late-over"]')?.textContent).toMatch(/9 min past the practice/);
    fireEvent.click(key);
    await waitFor(() => expect(publish).toHaveBeenCalledWith({ planId: 'p1', expectedVersion: 4, notify: 'none' }));
    expect((save.mock.calls[0]![0] as { body: typeof body }).body.variants.main.blocks[1]).toMatchObject({ turnMin: 23 });
    expect(moveStart).not.toHaveBeenCalled();
  });
  it('before practice: moves the start through the calendar, telling players only when asked, and saves no plan', async () => {
    render(<RunningLate {...base} mode="start" index={0} now={start.getTime() - 60 * MIN} />);
    fireEvent.click(screen.getByRole('radio', { name: '+10', hidden: true }));
    fireEvent.click(screen.getByRole('switch', { name: 'Tell players', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: /^Start at /, hidden: true }));
    await waitFor(() => expect(moveStart).toHaveBeenCalledWith({ planId: 'p1', by: 10, from: start.toISOString(), notify: true }));
    expect(save).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });
  it('reads in 24 hours for a coach who chose them (settings-33)', () => {
    render(
      <ChClockProvider clock="24">
        <RunningLate {...base} mode="start" index={0} now={start.getTime() - 60 * MIN} />
      </ChClockProvider>,
    );
    fireEvent.click(screen.getByRole('radio', { name: '+10', hidden: true }));
    expect(screen.getByRole('button', { name: 'Start at 19:10', hidden: true })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d [AP]M/);
  });
  it('CH-17021: says why when the start could not move', async () => {
    moveStart.mockResolvedValue({ success: false, error: 'The start changed since you opened Run. Nothing moved.', code: 'CH-17021' });
    render(<RunningLate {...base} mode="start" index={0} now={start.getTime() - 60 * MIN} />);
    fireEvent.click(screen.getByRole('button', { name: /^Start at /, hidden: true }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ tone: 'error', code: 'CH-17021', title: 'The start changed since you opened Run. Nothing moved.' }));
  });
});

describe('Run offers the sheet', () => {
  const total = blocks.reduce((n, b) => n + b.len, 0);
  const props = { planId: 'p1', title: 'Plan', version: 3, body, zone: 'UTC' };
  it('before practice it offers Move the start, which unpublished edits do not hold', () => {
    // Run's clock is the device's from mount, so the practice is set against it.
    const now = Date.now();
    const soon = new Date(now + 30 * MIN);
    expect(shiftOffered('before', now, soon, total)).toBe('start');
    render(<PlanRun {...props} edited start={soon} serverNow={now} />);
    const key = screen.getByRole('button', { name: 'Move the start' }) as HTMLButtonElement;
    expect(key.disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'Move the rest' })).toBeNull();
  });
  it('during practice it offers Move the rest, and nothing after', () => {
    expect(shiftOffered('live', start.getTime() + 35 * MIN, start, total)).toBe('rest');
    expect(shiftOffered('after', start.getTime() + 200 * MIN, start, total)).toBeNull();
  });
});
