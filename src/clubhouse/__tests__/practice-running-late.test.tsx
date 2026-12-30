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

import { pathFor, validatePlan, type StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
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
  it('shares the minutes across a rotation\u2019s turns, and moves the rest by exactly the step', () => {
    const rot = lateBlock(blocks[1]!, 10, 5);
    expect(rot).toMatchObject({ turnMin: 20, turnMins: [24, 23, 23], len: 70 });
    const p = latePreview(body, start, 1, 10, null, 5);
    expect(p.moved).toBe(10);
    expect(lateKey('rest', p.moved)).toBe('Move the rest 10 min later');
    expect(lateBlock(blocks[1]!, -5, 5)).toMatchObject({ turnMin: 20, turnMins: [18, 18, 19], len: 55 });
  });
  it('PRAC-C19: 45 minutes into three turns of 20, 15 more leaves the third turn on and the first two as they were', () => {
    const next = lateBody(body, 1, 15, 45);
    const rotStart = start.getTime() + 30 * MIN;
    for (const g of body.groups) {
      const stops = (b: typeof body) => pathFor(b, g.players[0]!, start).filter((s) => s.blockId === 'rot');
      const was = stops(body);
      const now = stops(next);
      expect(now.slice(0, 2)).toEqual(was.slice(0, 2));
      expect(now.findIndex((s) => rotStart + 45 * MIN < s.end.getTime())).toBe(2);
      expect(now[2]).toEqual({ ...was[2]!, end: new Date(was[2]!.end.getTime() + 15 * MIN) });
    }
    expect(next.variants.main.blocks[1]).toMatchObject({ turnMin: 20, turnMins: [20, 20, 35], len: 75 });
    expect(validatePlan(next).errors.filter((e) => e.blockId === 'rot')).toEqual(validatePlan(body).errors.filter((e) => e.blockId === 'rot'));
  });
  it('a second move keeps the first, and never cuts a turn under what has been played', () => {
    const once = lateBlock(blocks[1]!, 10, 5);
    expect(lateBlock(once, 5, 30)).toMatchObject({ turnMins: [24, 26, 25], len: 75 });
    expect(lateBlock(blocks[1]!, -5, 50)).toMatchObject({ turnMins: [20, 20, 15], len: 55 });
    // 18 minutes into the last turn, only 2 are left to take: less than the 5 asked, so nothing moves.
    expect(lateBlock(blocks[1]!, -5, 58)).toEqual(blocks[1]);
  });
  it('time to move between turns belongs to the turn that comes next', () => {
    const b = { ...(blocks[1] as StationsBlock), moveMin: 5, len: 70 };
    expect(lateBlock(b, 10, 22)).toMatchObject({ turnMins: [20, 25, 25], len: 80 });
  });
  it('a saved length is always one the plan can store', () => {
    for (const by of [-5, 5, 10, 15]) for (let into = 0; into <= 60; into += 1) expect(lateBlock(blocks[1]!, by, into).len % 5).toBe(0);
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
    const key = screen.getByRole('button', { name: 'Move the rest 10 min later', hidden: true });
    expect(document.querySelector('[data-ch="run-late-over"]')?.textContent).toMatch(/10 min past the practice/);
    fireEvent.click(key);
    await waitFor(() => expect(publish).toHaveBeenCalledWith({ planId: 'p1', expectedVersion: 4, notify: 'none' }));
    expect((save.mock.calls[0]![0] as { body: typeof body }).body.variants.main.blocks[1]).toMatchObject({ turnMin: 20, turnMins: [24, 23, 23], len: 70 });
    expect(moveStart).not.toHaveBeenCalled();
  });
  it('on a rain day the shift moves the rain layout and leaves the dry one as it is (PRAC-C12)', async () => {
    const dry = { blocks: [blocks[0]!] };
    const draft = { ...body, variants: { main: dry, rain: { blocks } } };
    render(<RunningLate {...base} draft={draft} variant="rain" mode="rest" index={1} now={start.getTime() + 35 * MIN} />);
    fireEvent.click(screen.getByRole('radio', { name: '+10', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Move the rest 10 min later', hidden: true }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    const sent = (save.mock.calls[0]![0] as { body: typeof draft }).body.variants;
    expect(sent.main).toEqual(dry);
    expect(sent.rain!.blocks[1]).toMatchObject({ len: 70 });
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
