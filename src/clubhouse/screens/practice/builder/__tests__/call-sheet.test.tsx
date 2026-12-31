import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrillRef, PlanBlock, PlanLayout, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';

/**
 * The call sheet's card (RD-001): rows with their clocks, the session bar, problem and late lines, Add a block on both widths, reorder by
 * key, by button and by drag, CoachHelm's suggestions and the empty state. Presentation only, so every test hands it a layout and reads
 * what it says back through the callbacks.
 */
const room = vi.hoisted(() => ({ phone: true, mode: 'full' as 'full' | 'fade' | 'off' }));
const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));
vi.mock('../../../../lib/reduced-motion', async (orig) => ({
  ...(await orig<typeof import('../../../../lib/reduced-motion')>()),
  useChReducedMotion: () => room.mode !== 'full',
  useChMotionMode: () => room.mode,
  chMotionModeNow: () => room.mode,
}));

import { CallSheet } from '../CallSheet';
import type { Ghost } from '../builder-model';
import { problemsByBlock, type RowProblem } from '../call-sheet-model';

const ZONE = 'America/New_York';
// Thursday 5 Nov 2026, 2:00 PM to 5:00 PM Eastern (EST, UTC-5).
const START = new Date('2026-11-05T19:00:00Z');
const END = new Date('2026-11-05T22:00:00Z');
const LADDER: DrillRef = { src: 'team', id: 'ladder' };
const DRILLS = new Map([['team:ladder', 'Lag ladder 20 to 40 ft']]);

const base = { coach: null, note: '' };
const warmup: PlanBlock = { ...base, id: 'r0', kind: 'team', title: 'Warm-up', len: 30, place: 'Range', drill: null };
const rotation: StationsBlock = {
  ...base,
  id: 'r1',
  kind: 'stations',
  title: 'Putting rotation',
  len: 60,
  stations: [
    { id: 's1', place: 'Short putts', coach: null, drill: null, note: '' },
    { id: 's2', place: 'Lag green', coach: null, drill: LADDER, note: '' },
    { id: 's3', place: 'Chipping area', coach: null, drill: null, note: '' },
  ],
  groupIds: ['g1', 'g2', 'g3'],
  turnMin: 20,
  moveMin: 0,
  turns: 3,
  grid: null,
};
const travel: PlanBlock = { ...base, id: 'r2', kind: 'break', title: 'Move to the course', len: 10, place: 'Cart barn' };
const holes: PlanBlock = { ...base, id: 'r3', kind: 'course', title: 'Scoring holes', len: 60, holeFrom: 1, holeTo: 6, format: 'stroke', pairings: [], qualifierId: null };
const LAYOUT: PlanLayout = { blocks: [warmup, rotation, travel, holes] };

const kindOf = (d: DrillRef | null | undefined) => (d ? 'skill' : 'plain');
const drillName = (d: DrillRef | null | undefined) => (d ? (DRILLS.get(`${d.src}:${d.id}`) ?? null) : null);

type Props = ComponentProps<typeof CallSheet>;
function props(over: Partial<Props> = {}): Props {
  return {
    layout: LAYOUT,
    eventStart: START,
    eventEnd: END,
    zone: ZONE,
    kindOf,
    drillName,
    problems: new Map(),
    desktop: false,
    onOpen: vi.fn(),
    onAdd: vi.fn(),
    onMove: vi.fn(),
    onExtend: vi.fn(),
    onOpenTime: vi.fn(),
    ...over,
  };
}
const ui = (p: Props) => (
  <LazyMotion features={domAnimation}>
    <div className="ch-root" data-ui="clubhouse">
      <CallSheet {...p} />
    </div>
  </LazyMotion>
);
const show = (over: Partial<Props> = {}) => {
  const p = props(over);
  const view = render(ui(p));
  return { p, ...view };
};
const row = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)!;
const main = (id: string) => row(id).querySelector<HTMLButtonElement>('.ch-prb-card-row__main')!;

class FakePointer extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
  }
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  if (typeof window.PointerEvent === 'undefined') (window as unknown as { PointerEvent: typeof FakePointer }).PointerEvent = FakePointer;
});
beforeEach(() => {
  room.phone = true;
  room.mode = 'full';
  haptic.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.documentElement.style.removeProperty('--ch-type-scale');
});

describe('rows and times', () => {
  it('draws one row a block, each with its start clock and its length under it, from the practice start', () => {
    show();
    const names = [...document.querySelectorAll('.ch-prb-card-name')].map((n) => n.textContent);
    expect(names).toEqual(['Warm-up', 'Putting rotation', 'Move to the course', 'Scoring holes']);
    const clocks = [...document.querySelectorAll('.ch-prb-card-when')].map((w) => [w.querySelector('.ch-prb-card-when__t')!.textContent, w.querySelector('.ch-prb-card-when__l')!.textContent]);
    expect(clocks).toEqual([
      ['2:00', '30\u00a0min'],
      ['2:30', '1\u00a0h'],
      ['3:30', '10\u00a0min'],
      ['3:40', '1\u00a0h'],
    ]);
  });

  it('puts a block in its tone: its drill’s kind, plain with no drill, and the kinds the bar already knows', () => {
    show({ kindOf: (d) => (d ? 'pressure' : 'plain') });
    const tone = (id: string) => row(id).querySelector('.ch-prb-card-dot')!.getAttribute('data-tone');
    // Team with no drill, a break: plain. Stations: skill. Course: random (blockTone, not the lookup).
    expect([tone('r0'), tone('r1'), tone('r2'), tone('r3')]).toEqual(['plain', 'skill', 'plain', 'random']);
  });

  it('takes a team drill’s tone from its drill and names it under the place', () => {
    const drilled: PlanBlock = { ...warmup, drill: LADDER };
    show({ layout: { blocks: [drilled] } });
    expect(row('r0').querySelector('.ch-prb-card-dot')!.getAttribute('data-tone')).toBe('skill');
    expect(row('r0').textContent).toContain('Lag ladder 20 to 40 ft');
  });

  it('writes a stations block’s lines: a letter tile, the place in bold, then its drill', () => {
    show();
    const lines = [...row('r1').querySelectorAll('.ch-prb-card-station')];
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.querySelector('.ch-prb-card-tile')!.textContent)).toEqual(['A', 'B', 'C']);
    expect(lines.map((l) => l.querySelector('b')!.textContent)).toEqual(['Short putts', 'Lag green', 'Chipping area']);
    expect(lines[1]!.textContent).toContain('Lag green, Lag ladder 20 to 40 ft');
    expect(lines[0]!.textContent).not.toContain(',');
    expect(row('r1').textContent).toContain('3 stations, 20\u00a0min turns');
  });

  it('opens the block that was tapped', () => {
    const { p } = show();
    fireEvent.click(main('r2'));
    expect(p.onOpen).toHaveBeenCalledWith('r2');
  });

  it('keeps the whole name in the accessible name however many lines it takes', () => {
    const long = 'Putting rotation with the whole squad, then a long talk about what we learned on the greens today and what is next';
    show({ layout: { blocks: [{ ...warmup, title: long }] } });
    expect(screen.getByRole('button', { name: new RegExp(`^2:00, 30 min\\. ${long}`) })).toBeTruthy();
  });

  it('marks the selected row for desktop, and a row to flash for 1.2 s after Show', () => {
    vi.useFakeTimers();
    const { rerender, p } = show({ selectedId: 'r1' });
    expect(main('r1').getAttribute('aria-current')).toBe('true');
    expect(row('r1').hasAttribute('data-selected')).toBe(true);
    expect(row('r0').hasAttribute('data-selected')).toBe(false);
    rerender(ui({ ...p, flashId: 'r2' }));
    expect(row('r2').hasAttribute('data-flash')).toBe(true);
    act(() => void vi.advanceTimersByTime(1199));
    expect(row('r2').hasAttribute('data-flash')).toBe(true);
    act(() => void vi.advanceTimersByTime(2));
    expect(row('r2').hasAttribute('data-flash')).toBe(false);
  });
});

describe('the session bar', () => {
  it('says what is left of the window, when practice ends, and draws the hours under the bar', () => {
    show();
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('20\u00a0min left');
    expect(document.querySelector('.ch-prb-card-bar__ends')!.textContent).toBe('Ends 5:00 PM');
    expect([...document.querySelectorAll('.ch-prb-card-ticks span')].map((t) => t.textContent!.replace(/\u00a0/g, ' '))).toEqual(['2:00', '3:00', '4:00', '5:00 PM']);
    expect(screen.getByRole('img', { name: /4 blocks, 2 h 40/ })).toBeTruthy();
    expect(document.querySelector('.ch-prb-card-bar__end')).toBeNull();
  });

  it('draws a stretch for each block in its tone, then the open time', () => {
    show();
    const segs = [...document.querySelectorAll('.ch-prb-card-track i')].map((i) => [i.getAttribute('data-seg'), i.getAttribute('data-tone')]);
    expect(segs).toEqual([
      ['r0', 'plain'],
      ['r1', 'skill'],
      ['r2', 'plain'],
      ['r3', 'random'],
      ['open', 'open'],
    ]);
  });

  it('reads "On time" when it fits to the minute', () => {
    show({ layout: { blocks: [warmup, { ...rotation, len: 150 }] } });
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('On time');
  });

  it('past the end it says so in words, draws the marker and underlines what lies beyond', () => {
    show({ layout: { blocks: [warmup, rotation, travel, { ...holes, len: 100 }] } });
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('20\u00a0min over');
    expect(document.querySelector('.ch-prb-card-bar')!.hasAttribute('data-over')).toBe(true);
    expect(document.querySelector('.ch-prb-card-bar__end')).not.toBeNull();
    // 200 min on the bar, practice ends at 180: the marker stands at 90%.
    expect((document.querySelector('.ch-prb-card-bar__end') as HTMLElement).style.left).toBe('90%');
    expect(document.querySelector('.ch-prb-card-ticks')!.textContent!.replace(/\u00a0/g, ' ')).toContain('5:20 PM');
  });

  it('with no end on the calendar says what is planned and draws no "Ends" line', () => {
    show({ eventEnd: null });
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('2\u00a0h 40\u00a0min planned');
    expect(document.querySelector('.ch-prb-card-bar__ends')).toBeNull();
  });

  it('desktop writes the name under each stretch wider than 80px, and the phone writes none', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.seg === 'r2' ? 40 : this.dataset.seg ? 200 : 0;
    });
    const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.seg ? ['r0', 'r1', 'r2', 'r3', 'open'].indexOf(this.dataset.seg) * 100 : 0;
    });
    const { unmount } = show({ desktop: true });
    expect([...document.querySelectorAll('.ch-prb-card-names span')].map((n) => n.textContent)).toEqual(['Warm-up', 'Putting rotation', 'Scoring holes']);
    unmount();
    show({ desktop: false });
    expect(document.querySelector('.ch-prb-card-names')).toBeNull();
    width.mockRestore();
    left.mockRestore();
  });

  it('drops the hours between the ends at the largest Text Sizes, and stacks time over the name', () => {
    document.documentElement.style.setProperty('--ch-type-scale', '1.6');
    show();
    expect(document.querySelector('.ch-prb-card')!.hasAttribute('data-stacked')).toBe(true);
    expect([...document.querySelectorAll('.ch-prb-card-ticks span')].map((t) => t.getAttribute('data-edge'))).toEqual(['start', 'end']);
  });

  it('keeps the hours and the left column at the default and XXL Text Size', () => {
    document.documentElement.style.setProperty('--ch-type-scale', '1.3');
    show();
    expect(document.querySelector('.ch-prb-card')!.hasAttribute('data-stacked')).toBe(false);
    expect(document.querySelectorAll('.ch-prb-card-ticks span')).toHaveLength(4);
  });
});

describe('problem lines', () => {
  const ERR: RowProblem = { code: 'CH-17102', message: 'Eli Brooks is at two places at 2:30 PM.', level: 'error' };
  const WARN: RowProblem = { code: 'CH-17105', message: 'Mia isn’t in a group.', level: 'warning' };

  it('draws each problem under the row with an icon and words, and ends the row’s name with how many', () => {
    show({ problems: new Map([['r1', [ERR]], ['r2', [ERR, WARN]]]) });
    const line = row('r1').querySelector('.ch-prb-card-prob')!;
    expect(line.getAttribute('data-level')).toBe('error');
    expect(line.querySelector('svg')).not.toBeNull();
    expect(line.textContent).toBe('Eli Brooks is at two places at 2:30 PM.');
    expect(screen.getByRole('button', { name: /^2:30, 1 h\. Putting rotation .*Eli Brooks is at two places at 2:30 PM\. 1 problem$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Move to the course .* 2 problems$/ })).toBeTruthy();
    expect(row('r2').querySelectorAll('.ch-prb-card-prob')).toHaveLength(2);
    expect(row('r2').querySelector('[data-level="warning"]')).not.toBeNull();
    // A row with none says nothing about problems.
    expect(main('r0').textContent).not.toMatch(/problem/);
  });

  it('leaves out a whole-plan problem: it has no row to go under', () => {
    show({ problems: new Map([['session', [WARN]]]) });
    expect(document.querySelectorAll('.ch-prb-card-prob')).toHaveLength(0);
  });

  it('draws what problemsByBlock hands it', () => {
    const by = problemsByBlock({ errors: [{ code: 'CH-17101', message: 'Group A is at two stations at 2:40 PM.', blockId: 'r1' }], warnings: [{ code: 'CH-17105', message: 'Ava isn’t in a group.' }] });
    show({ problems: by });
    expect(row('r1').textContent).toContain('Group A is at two stations at 2:40 PM.');
    expect(document.body.textContent).not.toContain('Ava isn’t in a group.');
  });
});

describe('late rows', () => {
  // 2:00 + 30 + 60 + 10 + 90 + 15 = 5:25... holes run 90 min so Scoring holes ends 5:10, Wrap ends 5:25: both late, Wrap last.
  const wrap: PlanBlock = { ...base, id: 'r4', kind: 'break', title: 'Wrap', len: 15, place: 'Clubhouse patio' };
  const late: PlanLayout = { blocks: [warmup, rotation, travel, { ...holes, len: 90 }, wrap] };

  it('writes one line, on the last late row, with the numbers; the phone has no Extend button (A_p_many)', () => {
    show({ layout: late });
    const lines = (id: string) => row(id).querySelector('.ch-prb-card-late')?.textContent?.replace(/\u00a0/g, ' ') ?? null;
    expect(lines('r2')).toBeNull();
    expect(lines('r3')).toBeNull();
    expect(lines('r4')).toBe('Runs to 5:25, 25 min past the end. Shorten a block or move the end time.');
    expect(screen.queryByRole('button', { name: /^Extend to/ })).toBeNull();
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('25\u00a0min over');
  });

  it('Extend to 5:25 (desk) hands the page the new end and writes nothing itself; the line opens Day and time', () => {
    const { p } = show({ layout: late, desktop: true });
    fireEvent.click(screen.getByRole('button', { name: 'Extend to 5:25' }));
    expect(p.onExtend).toHaveBeenCalledTimes(1);
    expect(+(vi.mocked(p.onExtend).mock.calls[0]![0] as Date)).toBe(+END + 25 * 60_000);
    fireEvent.click(screen.getByRole('button', { name: /^Wrap runs past|^Runs to 5:25/ }));
    expect(p.onOpenTime).toHaveBeenCalledTimes(1);
  });

  it('drops validatePlan’s per-row CH-17106 so the overrun is said once, on the last row (A_p_many)', () => {
    const dupe: RowProblem = { code: 'CH-17106', message: 'Scoring holes runs past 5:00 PM.', level: 'warning' };
    show({ layout: late, problems: new Map([['r3', [dupe]], ['r4', [{ ...dupe, message: 'Wrap runs past 5:00 PM.' }]]]) });
    expect(row('r3').querySelectorAll('.ch-prb-card-prob')).toHaveLength(0);
    expect(row('r4').querySelectorAll('.ch-prb-card-prob')).toHaveLength(1);
  });

  it('a plan with no end has no late rows', () => {
    show({ layout: late, eventEnd: null });
    expect(document.querySelector('.ch-prb-card-late')).toBeNull();
  });
});

describe('Add a block on the phone', () => {
  it('opens an action sheet titled with where the new block starts, listing the five kinds and what each is for', () => {
    const { p } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Add a block' }));
    const sheet = screen.getByRole('alertdialog');
    expect(within(sheet).getByText('Add a block at 4:40 PM')).toBeTruthy();
    const kinds = [
      ['Team drill', 'Everyone on one drill'],
      ['Stations', 'Groups rotate through stations'],
      ['On the course', 'Holes and format'],
      ['Break', 'Water, travel or rest'],
      ['Your own', 'Anything else, with your own lines'],
    ];
    for (const [name, line] of kinds) expect(within(sheet).getByRole('button', { name: new RegExp(`^${name}\\s+${line}$`) })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Stations\s/ }));
    expect(p.onAdd).toHaveBeenCalledWith('stations');
    expect(haptic).toHaveBeenCalledWith('press');
  });

  it('opens silent, with no N key chip', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Add a block' }));
    expect(haptic).not.toHaveBeenCalled();
    expect(document.querySelector('.ch-prb-card-add__key')).toBeNull();
  });

  it('at 40 blocks the row is off, says why, and opens nothing', () => {
    const many: PlanLayout = { blocks: Array.from({ length: 40 }, (_, i): PlanBlock => ({ ...travel, id: `m${i}`, len: 1 })) };
    show({ layout: many });
    const add = screen.getByRole('button', { name: 'Add a block' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(add.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('A plan holds 40 blocks.').id).toBe(add.getAttribute('aria-describedby'));
    fireEvent.click(add);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('is off when the page says so, with fewer than 40', () => {
    show({ addDisabled: true });
    expect((screen.getByRole('button', { name: 'Add a block' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Add a block on desktop', () => {
  beforeEach(() => {
    room.phone = false;
  });

  it('opens a menu on the row with each kind and its line, and carries the N key hint', () => {
    const { p } = show({ desktop: true });
    expect(document.querySelector('.ch-prb-card-add__key')!.textContent).toBe('N');
    fireEvent.click(screen.getByRole('button', { name: /Add a block/ }));
    const menu = screen.getByRole('menu', { name: 'Add a block at 4:40 PM' });
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Team drillEveryone on one drill',
      'StationsGroups rotate through stations',
      'On the courseHoles and format',
      'BreakWater, travel or rest',
      'Your ownAnything else, with your own lines',
    ]);
    fireEvent.click(within(menu).getByRole('menuitem', { name: /^On the course/ }));
    expect(p.onAdd).toHaveBeenCalledWith('course');
  });

  it('opens the same menu on the N key, but not while typing, with a modifier, or at 40', () => {
    show({ desktop: true });
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    fireEvent.keyDown(field, { key: 'n' });
    expect(screen.queryByRole('menu')).toBeNull();
    field.remove();
    fireEvent.keyDown(window, { key: 'n', metaKey: true });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.keyDown(window, { key: 'n' });
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('answers no N key at 40 blocks, and shows no chip', () => {
    show({ desktop: true, addDisabled: true });
    fireEvent.keyDown(window, { key: 'n' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.querySelector('.ch-prb-card-add__key')).toBeNull();
    expect(screen.getByText('A plan holds 40 blocks.')).toBeTruthy();
  });
});

describe('reorder by key and by button', () => {
  it('Alt+ArrowDown and Alt+ArrowUp on a row ask for the move to the next place, and tick', () => {
    const { p } = show();
    fireEvent.keyDown(main('r1'), { key: 'ArrowDown', altKey: true });
    expect(p.onMove).toHaveBeenLastCalledWith('r1', 2);
    fireEvent.keyDown(main('r1'), { key: 'ArrowUp', altKey: true });
    expect(p.onMove).toHaveBeenLastCalledWith('r1', 0);
    expect(haptic).toHaveBeenCalledWith('select');
    // Without Alt the arrows are the page's own.
    vi.mocked(p.onMove).mockClear();
    fireEvent.keyDown(main('r1'), { key: 'ArrowDown' });
    expect(p.onMove).not.toHaveBeenCalled();
  });

  it('holds two buttons a row, "Move {title} up" and "Move {title} down", that do the same', () => {
    const { p } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Move Putting rotation down' }));
    expect(p.onMove).toHaveBeenLastCalledWith('r1', 2);
    fireEvent.click(screen.getByRole('button', { name: 'Move Scoring holes up' }));
    expect(p.onMove).toHaveBeenLastCalledWith('r3', 2);
    expect(screen.getAllByRole('button', { name: /^Move .* (up|down)$/ })).toHaveLength(8);
  });

  it('does nothing past either end, and says so to a screen reader', () => {
    const { p } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Move Warm-up up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Scoring holes down' }));
    fireEvent.keyDown(main('r0'), { key: 'ArrowUp', altKey: true });
    expect(p.onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Move Warm-up up' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Move Putting rotation up' }).getAttribute('aria-disabled')).toBeNull();
  });

  it('announces where the block went', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Move Warm-up down' }));
    expect(screen.getByText('Warm-up moved to 2 of 4')).toBeTruthy();
  });

  it('marks the moved row to fade under Reduce Motion, and not otherwise', () => {
    room.mode = 'fade';
    const { unmount } = show();
    fireEvent.keyDown(main('r1'), { key: 'ArrowDown', altKey: true });
    expect(row('r1').hasAttribute('data-moved')).toBe(true);
    expect(document.querySelector('.ch-prb-card')!.getAttribute('data-mode')).toBe('fade');
    unmount();
    room.mode = 'full';
    show();
    fireEvent.keyDown(main('r1'), { key: 'ArrowDown', altKey: true });
    expect(row('r1').hasAttribute('data-moved')).toBe(false);
  });

  it('moves the focus with the move, so the keys keep working on the row that moved', () => {
    const { p, rerender } = show();
    main('r1').focus();
    fireEvent.keyDown(main('r1'), { key: 'ArrowDown', altKey: true });
    rerender(ui({ ...p, layout: { blocks: [warmup, travel, rotation, holes] } }));
    expect(document.activeElement).toBe(main('r1'));
  });
});

describe('reorder by drag', () => {
  /** Rows 100px tall, one under the other from the top of the list. */
  const layoutRects = () =>
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const i = ['r0', 'r1', 'r2', 'r3'].indexOf(this.dataset.rowId ?? '');
      const top = i < 0 ? 0 : i * 100;
      return { top, bottom: top + 100, height: 100, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
  const down = (el: Element, y: number) => fireEvent.pointerDown(el, { button: 0, clientY: y, pointerId: 1, pointerType: 'touch' });
  const moveTo = (y: number) => fireEvent.pointerMove(window, { clientY: y, pointerId: 1 });
  const up = (y: number) => fireEvent.pointerUp(window, { clientY: y, pointerId: 1 });

  beforeEach(() => {
    layoutRects();
    vi.useFakeTimers();
  });

  it('phone: a press held 400 ms lifts the row, rows it passes make room, and letting go asks for the move once', () => {
    const { p } = show();
    down(main('r0'), 50);
    act(() => void vi.advanceTimersByTime(399));
    expect(row('r0').hasAttribute('data-lifted')).toBe(false);
    act(() => void vi.advanceTimersByTime(2));
    expect(row('r0').hasAttribute('data-lifted')).toBe(true);
    expect(haptic).toHaveBeenCalledWith('commit');
    // The finger moves 230px down: the lifted row's centre is at 280, past the centres of rows 1 and 2 (150, 250), so it would land third.
    moveTo(280);
    expect(row('r0').style.translate).toMatch(/^0(px)? 230px$/);
    expect(haptic).toHaveBeenCalledWith('snap');
    expect(row('r1').style.getPropertyValue('--ch-prb-shift')).toBe('-100px');
    expect(row('r2').style.getPropertyValue('--ch-prb-shift')).toBe('-100px');
    expect(row('r3').style.getPropertyValue('--ch-prb-shift')).toBe('0px');
    up(280);
    // The slot crossed and the drop each snap; the medium `commit` is the pick-up's alone (RD-011's haptics map).
    expect(haptic.mock.calls.filter(([kind]) => kind === 'snap')).toHaveLength(2);
    expect(haptic.mock.calls.filter(([kind]) => kind === 'commit')).toHaveLength(1);
    expect(p.onMove).toHaveBeenCalledTimes(1);
    expect(p.onMove).toHaveBeenCalledWith('r0', 2);
    expect(row('r0').hasAttribute('data-lifted')).toBe(false);
    expect(row('r0').style.translate).toBe('');
  });

  it('drags upward the same way: the rows above it move down to make room', () => {
    const { p } = show();
    down(main('r3'), 350);
    act(() => void vi.advanceTimersByTime(400));
    moveTo(150);
    // Centre at 350 - 200 = 150 sits above row 1's centre (150 is not before it) and below row 0's: it lands second.
    expect(row('r1').style.getPropertyValue('--ch-prb-shift')).toBe('100px');
    expect(row('r2').style.getPropertyValue('--ch-prb-shift')).toBe('100px');
    up(150);
    expect(p.onMove).toHaveBeenCalledWith('r3', 1);
  });

  it('a row put back where it started asks for nothing, though it was picked up', () => {
    const { p } = show();
    down(main('r1'), 150);
    act(() => void vi.advanceTimersByTime(400));
    moveTo(160);
    up(160);
    expect(p.onMove).not.toHaveBeenCalled();
    expect(haptic).toHaveBeenCalledWith('snap');
    expect(haptic.mock.calls.filter(([kind]) => kind === 'commit')).toHaveLength(1);
  });

  it('a finger that moves before 400 ms is a scroll: the row never lifts', () => {
    const { p } = show();
    down(main('r0'), 50);
    moveTo(80);
    act(() => void vi.advanceTimersByTime(600));
    expect(row('r0').hasAttribute('data-lifted')).toBe(false);
    expect(haptic).not.toHaveBeenCalled();
    up(80);
    expect(p.onMove).not.toHaveBeenCalled();
  });

  it('a short press is a tap and opens the block; a drag’s own click opens nothing', () => {
    const { p } = show();
    down(main('r0'), 50);
    up(50);
    fireEvent.click(main('r0'));
    expect(p.onOpen).toHaveBeenCalledWith('r0');
    vi.mocked(p.onOpen).mockClear();
    down(main('r0'), 50);
    act(() => void vi.advanceTimersByTime(400));
    moveTo(160);
    up(160);
    fireEvent.click(main('r0'));
    expect(p.onOpen).not.toHaveBeenCalled();
  });

  it('Escape puts the row back and asks for nothing', () => {
    const { p } = show();
    down(main('r0'), 50);
    act(() => void vi.advanceTimersByTime(400));
    moveTo(280);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(row('r0').hasAttribute('data-lifted')).toBe(false);
    expect(row('r0').style.translate).toBe('');
    up(280);
    expect(p.onMove).not.toHaveBeenCalled();
  });

  it('a long press opens no context menu', () => {
    show();
    const prevented = !fireEvent.contextMenu(main('r0'));
    expect(prevented).toBe(true);
  });

  it('desktop: the grip lifts the row at once after a small move, and the row itself does not drag', () => {
    room.phone = false;
    const { p } = show({ desktop: true });
    const grip = row('r0').querySelector('.ch-prb-card-grip')!;
    down(grip, 50);
    expect(row('r0').hasAttribute('data-lifted')).toBe(false);
    moveTo(60);
    expect(row('r0').hasAttribute('data-lifted')).toBe(true);
    expect(haptic).toHaveBeenCalledWith('commit');
    moveTo(160);
    up(160);
    expect(p.onMove).toHaveBeenCalledWith('r0', 1);
    // Pressing and holding on the row body does nothing on desktop.
    vi.mocked(p.onMove).mockClear();
    down(main('r2'), 250);
    act(() => void vi.advanceTimersByTime(600));
    expect(row('r2').hasAttribute('data-lifted')).toBe(false);
  });

  it('the late-row buttons keep their own presses', () => {
    const wrap: PlanBlock = { ...base, id: 'r4', kind: 'break', title: 'Wrap', len: 120, place: '' };
    show({ layout: { blocks: [...LAYOUT.blocks, wrap] } });
    // The phone's late line is one button (it opens Day and time; A_p_many has no Extend): a hold on it never lifts the row.
    const line = screen.getByRole('button', { name: /^Runs to/ });
    down(line, 450);
    act(() => void vi.advanceTimersByTime(600));
    expect(row('r4').hasAttribute('data-lifted')).toBe(false);
  });
});

describe('empty state', () => {
  const EMPTY: PlanLayout = { blocks: [] };

  it('says nothing is planned, how to start, and shows the whole window as open', () => {
    show({ layout: EMPTY });
    expect(screen.getByRole('heading', { name: 'Nothing planned yet' })).toBeTruthy();
    expect(screen.getByText('Start with a warm-up. Times fill in as you add blocks, and the bar shows what’s left.')).toBeTruthy();
    expect(screen.getByText(/Add at least one block before publishing/)).toBeTruthy();
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('3\u00a0h open');
    expect(document.querySelector('.ch-prb-card-bar__ends')!.textContent).toBe('Ends 5:00 PM');
    expect(screen.queryByRole('button', { name: 'Add a block' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Blocks' })).toBeNull();
  });

  it('Add a warm-up is the one filled button; Start from last Thursday shows only with a plan to copy; the CoachHelm link only with a way to draft', () => {
    const { p, unmount } = show({ layout: EMPTY, onAddWarmup: vi.fn() });
    expect(screen.getByRole('button', { name: 'Add a warm-up' }).className).toContain('ch-btn--primary');
    expect(screen.queryByRole('button', { name: /Start from last/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Or let CoachHelm draft it.' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add a warm-up' }));
    expect(p.onAddWarmup).toHaveBeenCalledTimes(1);
    unmount();

    // The phone's empty card is the design's (A_p_empty): its two buttons, no CoachHelm link (CoachHelm drafts from More there).
    const phone = show({ layout: EMPTY, repeatFrom: { id: 'old', title: 'Thursday practice', weekday: 'Thursday' }, onRepeat: vi.fn(), onDraft: vi.fn() });
    const repeat = screen.getByRole('button', { name: 'Start from last Thursday' });
    expect(repeat.className).toContain('ch-btn--secondary');
    fireEvent.click(repeat);
    expect(phone.p.onRepeat).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Or let CoachHelm draft it.' })).toBeNull();
    phone.unmount();

    const full = show({ desktop: true, layout: EMPTY, repeatFrom: { id: 'old', title: 'Thursday practice', weekday: 'Thursday' }, onRepeat: vi.fn(), onDraft: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Or let CoachHelm draft it.' }));
    expect(full.p.onDraft).toHaveBeenCalledTimes(1);
  });

  it('uses the weekday of the plan it will copy', () => {
    show({ layout: EMPTY, repeatFrom: { id: 'old', title: 'Tuesday practice', weekday: 'Tuesday' }, onRepeat: vi.fn() });
    expect(screen.getByRole('button', { name: 'Start from last Tuesday' })).toBeTruthy();
  });

  it('while CoachHelm drafts there is no empty card, and with suggestions waiting there is none either', () => {
    const { unmount } = show({ layout: EMPTY, helper: 'running' });
    expect(screen.queryByText('Nothing planned yet')).toBeNull();
    unmount();
    show({ layout: EMPTY, ghosts: [ghost('g1', 'Water and move', 10)] });
    expect(screen.queryByText('Nothing planned yet')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a block' })).toBeTruthy();
  });
});

const ghost = (id: string, title: string, len: number): Ghost => ({ id, block: { ...travel, id, title, len, place: 'Cart barn' }, why: null });

describe('CoachHelm suggestions', () => {
  it('draws each as an outlined row after the plan, its clock where it would land, with Keep, Swap and Skip', () => {
    const { p } = show({
      layout: { blocks: [warmup, rotation] },
      ghosts: [ghost('g1', 'Water and move', 10), ghost('g2', 'Scoring holes', 60)],
      onKeepGhost: vi.fn(),
      onSwapGhost: vi.fn(),
      onSkipGhost: vi.fn(),
    });
    const list = screen.getByRole('list', { name: 'Suggestions' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.querySelector('.ch-prb-card-when__t')!.textContent).toBe('3:30');
    expect(rows[1]!.querySelector('.ch-prb-card-when__t')!.textContent).toBe('3:40');
    expect(rows[0]!.querySelector('.ch-prb-card-dot')!.getAttribute('data-tone')).toBe('ghost');
    fireEvent.click(screen.getByRole('button', { name: 'Keep Water and move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Swap Scoring holes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip Water and move' }));
    expect(p.onKeepGhost).toHaveBeenCalledWith('g1');
    expect(p.onSwapGhost).toHaveBeenCalledWith('g2');
    expect(p.onSkipGhost).toHaveBeenCalledWith('g1');
  });

  it('counts "3 suggestions" with Keep all and Remove all above the card, and the plan’s bar leaves them out of its status', () => {
    const { p } = show({
      layout: { blocks: [warmup, rotation] },
      ghosts: [ghost('g1', 'One', 30), ghost('g2', 'Two', 30), ghost('g3', 'Three', 30)],
      onKeepAll: vi.fn(),
      onRemoveAll: vi.fn(),
    });
    const strip = document.querySelector('.ch-prb-card-strip')!;
    expect(strip.compareDocumentPosition(document.querySelector('.ch-prb-card')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(strip as HTMLElement).getByText('3 suggestions')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));
    expect(p.onKeepAll).toHaveBeenCalledTimes(1);
    expect(p.onRemoveAll).toHaveBeenCalledTimes(1);
    // 90 min planned of 180: "1 h 30 min left", the three stretches outlined and not counted.
    expect(document.querySelector('.ch-prb-card-bar__status')!.textContent).toBe('1\u00a0h 30\u00a0min left');
    expect([...document.querySelectorAll('.ch-prb-card-track i[data-tone="ghost"]')]).toHaveLength(3);
    expect(document.querySelector('.ch-prb-card-bar__end')).toBeNull();
  });

  it('says "1 suggestion" for one, and shows Swap only where there is something to swap to', () => {
    show({ layout: { blocks: [warmup] }, ghosts: [ghost('g1', 'One', 30)], canSwap: () => false });
    expect(screen.getByText('1 suggestion')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Swap/ })).toBeNull();
  });

  it('shows no strip with none waiting', () => {
    show();
    expect(document.querySelector('.ch-prb-card-strip')).toBeNull();
  });

  it('draws “CoachHelm is drafting…” only after 150 ms of drafting', () => {
    vi.useFakeTimers();
    show({ helper: 'running' });
    expect(screen.queryByText('CoachHelm is drafting…')).toBeNull();
    act(() => void vi.advanceTimersByTime(149));
    expect(screen.queryByText('CoachHelm is drafting…')).toBeNull();
    act(() => void vi.advanceTimersByTime(2));
    expect(screen.getByText('CoachHelm is drafting…')).toBeTruthy();
  });

  it('a draft that is faster than 150 ms never flashes the row', () => {
    vi.useFakeTimers();
    const { p, rerender } = show({ helper: 'running' });
    act(() => void vi.advanceTimersByTime(100));
    rerender(ui({ ...p, helper: 'idle' }));
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.queryByText('CoachHelm is drafting…')).toBeNull();
  });

  it('a failed draft says so and offers Try again', () => {
    const { p } = show({ helper: 'failed', onRetryHelper: vi.fn() });
    expect(screen.getByRole('alert').textContent).toContain('CoachHelm couldn’t draft this. Try again.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(p.onRetryHelper).toHaveBeenCalledTimes(1);
  });
});

describe('the page and the card', () => {
  it('renders the `above` slot first, before the strip and the card', () => {
    show({ above: <p data-testid="above">Copied from the dry plan.</p>, ghosts: [ghost('g1', 'One', 10)] });
    const root = document.querySelector('.ch-prb-card-root')!;
    expect(root.firstElementChild).toBe(screen.getByTestId('above'));
  });

  it('is not a scroll box: the card sets no overflow of its own', () => {
    show();
    const card = document.querySelector('.ch-prb-card') as HTMLElement;
    expect(card.style.overflow).toBe('');
    expect(card.style.maxHeight).toBe('');
  });

  it('draws every row at first paint with no stagger or delay on any of them', () => {
    show();
    for (const r of document.querySelectorAll<HTMLElement>('[data-row-id]')) {
      expect(r.style.animationDelay).toBe('');
      expect(r.style.transitionDelay).toBe('');
      expect(r.style.opacity).toBe('');
    }
  });
});

describe('the clock under the bar', () => {
  const sized = (track: number) =>
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('ch-prb-card-ticks')) return track;
      return this.dataset.edge === 'end' ? 52 : 30;
    });
  const hidden = () => [...document.querySelectorAll('.ch-prb-card-ticks [data-crowded]')].map((t) => t.textContent);
  const times = { eventStart: new Date('2026-11-05T19:30:00Z'), eventEnd: new Date('2026-11-05T22:30:00Z') };

  it('on a phone hides the hour that would print over the end; the start and the end stand', () => {
    const width = sized(337);
    show(times);
    expect(hidden()).toEqual(['5:00']);
    width.mockRestore();
  });
  it('with the room for it, every hour stands', () => {
    const width = sized(700);
    show(times);
    expect(hidden()).toEqual([]);
    width.mockRestore();
  });
});
