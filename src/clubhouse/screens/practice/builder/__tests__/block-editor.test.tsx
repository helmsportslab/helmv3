import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The block editor (RD-001): the sections each kind has, in order; the length chips and Other; the Stations sheet (read-only length, Turns and Move
 * chips, station pages, groups rows, the read-only grid); what opens from inside it; Delete's ask; errors under their fields; and the desk's inspector.
 */
const room = vi.hoisted(() => ({ phone: true, motion: 'full' as 'full' | 'fade' | 'off' }));
const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));
vi.mock('../../../../lib/reduced-motion', async (orig) => ({ ...(await orig<typeof import('../../../../lib/reduced-motion')>()), useChMotionMode: () => room.motion }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import type { OwnBlock, PlanBlock, PlanBodyV2, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBankDrill } from '../../../../data/practice-home-shape';
import { BlockEditor, ownLinesText, placesUsed, removeStationFrom, withOwnLines, type BlockEditorProps } from '../BlockEditor';
import { applyBlockDone, BlockSheet, type BlockDone, type BlockDraft } from '../BlockSheet';
import { addBlock, addGroup, blocksOf, emptyBody, makeBlock, setStationCount, splitGroups } from '../builder-model';
import { withLayout } from '../call-sheet-model';

const PLAYERS = Array.from({ length: 9 }, (_, i) => `p${i + 1}`);
const empty = emptyBody('Lakeside', PLAYERS, false);
const grouped = splitGroups(empty, 3);
const DRILLS: ChBankDrill[] = [
  { ref: 'team:d1', name: 'Make 7 from 5 feet', area: 'Putting', kind: 'pressure', minutes: 15, source: 'Your bank' },
  { ref: 'lib:d2', name: 'Lag ladder', area: 'Putting', kind: 'skill', minutes: 20, source: 'GolfHelm' },
];

const team = (patch: Partial<Extract<PlanBlock, { kind: 'team' }>> = {}) => ({ ...(makeBlock('team', empty, 't') as Extract<PlanBlock, { kind: 'team' }>), title: 'Pressure finish', len: 15, ...patch });
const stations = (body = grouped, title = 'Putting rotation') => ({ ...(makeBlock('stations', body, 's') as StationsBlock), title });
const course = () => ({ ...makeBlock('course', grouped, 'c'), title: 'Holes 1 to 6' }) as Extract<PlanBlock, { kind: 'course' }>;

/** The editor with the block held in state, as a sheet's draft or the inspector's live plan would hold it; `latest` is the last block it was given. */
function show(initial: PlanBlock, props: Partial<BlockEditorProps> = {}, body: PlanBodyV2 = grouped) {
  const latest = { block: initial };
  function Host() {
    const [block, setBlock] = useState(initial);
    return (
      <BlockEditor
        mode="sheet"
        block={block}
        body={body}
        onChange={(b) => {
          latest.block = b;
          setBlock(b);
        }}
        {...props}
      />
    );
  }
  const view = render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <Host />
      </div>
    </LazyMotion>,
  );
  return { latest, ...view };
}
const labels = () => Array.from(document.querySelectorAll('.ch-prb-ed-label')).map((el) => el.textContent);
const chip = (name: string | RegExp) => screen.getByRole('button', { name });
/** A chip inside the chip row with this accessible name (Length and Where both end in Other). */
const inRow = (group: string, name: string | RegExp) => within(screen.getByRole('group', { name: group })).getByRole('button', { name });
const min = (n: number) => new RegExp(`^${n}\\smin$`);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  room.phone = true;
  room.motion = 'full';
  haptic.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as { animate?: unknown }).animate;
});

describe('sections by kind, in order', () => {
  it('a Team drill: Length, Drill, Where, Coach, Note for players', () => {
    show(team(), { drills: DRILLS, coaches: ['Maya Reyes'], clockRange: '4:40 to 4:55 PM' });
    expect(labels()).toEqual(['Length', 'Drill', 'Where', 'Coach', 'Note for players']);
    expect(screen.getByText('4:40 to 4:55 PM')).toBeTruthy();
  });

  it('the Drill row carries its own control id', () => {
    show(team(), { drills: DRILLS });
    expect(screen.getByRole('button', { name: /^Drill, / }).getAttribute('data-ctl')).toBe('CTL-P017-179');
  });

  it('Stations: Length, Turns, Stations, Groups, Who goes where, Move between turns', () => {
    show(stations(), { drills: DRILLS });
    expect(labels()).toEqual(['Length', 'Turns', 'Stations', 'Groups', 'Who goes where', 'Move between turns']);
  });

  it('On the course: Length, Holes, Format, Groups on the course, Note for players', () => {
    show(course());
    expect(labels()).toEqual(['Length', 'Holes', 'Format', 'Groups on the course', 'Note for players']);
  });

  it('a Break: Length, Where, Note for players. Your own: Length, Lines', () => {
    show(makeBlock('break', empty, 'b'));
    expect(labels()).toEqual(['Length', 'Where', 'Note for players']);
    cleanup();
    show(makeBlock('own', empty, 'o'));
    expect(labels()).toEqual(['Length', 'Lines']);
  });
});

describe('Length chips', () => {
  it('a Team block offers 10, 15, 20, 30, 45, 60 and Other; a chip sets the length', () => {
    const { latest } = show(team());
    for (const n of [10, 15, 20, 30, 45]) expect(chip(min(n))).toBeTruthy();
    expect(chip(/^1\sh$/)).toBeTruthy();
    expect(inRow('Length', 'Other')).toBeTruthy();
    fireEvent.click(chip(min(30)));
    expect(latest.block.len).toBe(30);
  });

  it('an odd current length joins the chips in order, and is the one that is on', () => {
    show(team({ len: 25 }));
    const on = screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent);
    expect(on).toContain('25\u00a0min');
    const row = within(screen.getByRole('group', { name: 'Length' })).getAllByRole('button').map((b) => b.textContent?.replace(/\u00a0/g, ' '));
    expect(row).toEqual(['10 min', '15 min', '20 min', '25 min', '30 min', '45 min', '1 h', 'Other']);
  });

  it('a Break offers 5, 10 and 15; a Course 30 to 1 h 30 min', () => {
    show(makeBlock('break', empty, 'b'));
    const row = within(screen.getByRole('group', { name: 'Length' })).getAllByRole('button').map((b) => b.textContent?.replace(/\u00a0/g, ' '));
    expect(row).toEqual(['5 min', '10 min', '15 min', 'Other']);
    cleanup();
    show(course());
    const c = within(screen.getByRole('group', { name: 'Length' })).getAllByRole('button').map((b) => b.textContent?.replace(/\u00a0/g, ' '));
    expect(c).toEqual(['30 min', '45 min', '1 h', '1 h 15 min', '1 h 30 min', 'Other']);
  });

  it('Other opens a minutes field, 5 to 360 in steps of 5, with a Stepper beside it', () => {
    const { latest } = show(team());
    fireEvent.click(inRow('Length', 'Other'));
    const field = screen.getByRole('textbox', { name: 'Length, minutes' }) as HTMLInputElement;
    fireEvent.change(field, { target: { value: '37' } });
    expect(latest.block.len).toBe(35);
    fireEvent.change(field, { target: { value: '999' } });
    expect(latest.block.len).toBe(360);
    // Under 5 is not a length: nothing changes.
    fireEvent.change(field, { target: { value: '3' } });
    expect(latest.block.len).toBe(360);
    fireEvent.click(screen.getByRole('button', { name: 'Less length' }));
    expect(latest.block.len).toBe(355);
    fireEvent.change(field, { target: { value: '5' } });
    expect(latest.block.len).toBe(5);
    // At the least a block can be, the Stepper's less key is unavailable.
    const less = screen.getByRole('button', { name: 'Less length' });
    expect((less as HTMLButtonElement).disabled || less.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('typing a length never turns it into a chip under the finger', () => {
    show(team());
    fireEvent.click(inRow('Length', 'Other'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Length, minutes' }), { target: { value: '25' } });
    expect(screen.queryByRole('button', { name: min(25) })).toBeNull();
  });
});

describe('the Stations sheet', () => {
  it('Length chips set its length and the turns that fit follow: 3 turns fill the hour (A_p_edit)', () => {
    const { latest } = show(stations(), { clockRange: '2:30 to 3:30 PM' });
    expect(screen.getByText('2:30 to 3:30 PM')).toBeTruthy();
    expect(screen.getByText('3 turns fill the hour')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Length' })).getAllByRole('button').map((b) => b.textContent?.replace(/\u00a0/g, ' '))).toEqual(['30 min', '45 min', '1 h', '1 h 15 min', '1 h 30 min', 'Other']);
    fireEvent.click(screen.getByRole('radio', { name: min(15) }));
    expect(screen.getByText('4 turns fill the hour')).toBeTruthy();
    fireEvent.click(inRow('Length', /^1\sh\s30\smin$/));
    expect(latest.block).toMatchObject({ len: 90, turns: 6 });
    expect(screen.getByText('6 turns fill 1 h 30')).toBeTruthy();
    // A length the turns can't fill comes back shorter, and says so; it never keeps a gap.
    fireEvent.click(screen.getByRole('radio', { name: min(20) }));
    fireEvent.click(inRow('Length', min(45)));
    expect(latest.block).toMatchObject({ len: 40, turns: 2 });
    expect(screen.getByRole('status').textContent).toBe('20 min turns don’t fill 45 min. 2 turns make 40 min.');
  });

  it('Turns 15, 20 and 30 min set the turn; the length stays and the turns that fit follow', () => {
    const { latest } = show(stations());
    expect(within(screen.getByRole('radiogroup', { name: 'Turns' })).getAllByRole('radio').map((r) => r.textContent?.replace(/\u00a0/g, ' '))).toEqual(['15 min', '20 min', '30 min']);
    fireEvent.click(screen.getByRole('radio', { name: min(30) }));
    const b = latest.block as StationsBlock;
    expect(b.turnMin).toBe(30);
    expect(b.len).toBe(60);
    expect(b.turns).toBe(2);
    expect(screen.getByText('2 turns fill the hour')).toBeTruthy();
  });

  it('Turns has no Other (A_p_edit): a turn of another length, from a draft, shows as its own choice', () => {
    show({ ...stations(), turnMin: 25, len: 75 });
    expect(within(screen.getByRole('radiogroup', { name: 'Turns' })).getAllByRole('radio').map((r) => r.textContent?.replace(/\u00a0/g, ' '))).toEqual(['15 min', '20 min', '25 min', '30 min']);
    expect(screen.queryByRole('textbox', { name: 'Turns, minutes' })).toBeNull();
  });

  it('Move chips 0, 2 and 5 min set the move between turns and the length', () => {
    const { latest } = show(stations());
    fireEvent.click(chip(min(5)));
    const b = latest.block as StationsBlock;
    expect(b.moveMin).toBe(5);
    expect(b.len).toBe(70);
    expect(screen.getByText(/^Move 5\smin$/)).toBeTruthy();
  });

  it('a station row pushes a page with its Place, Drill, Coach and Note for players, and Back reads the block’s name', () => {
    show(stations(), { drills: DRILLS, coaches: ['Maya Reyes'] });
    expect(screen.queryByRole('heading', { name: 'Station A' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Station A/ }));
    expect(screen.getByRole('heading', { name: 'Station A' })).toBeTruthy();
    expect(labels().filter((l) => l !== null)).toEqual(expect.arrayContaining(['Place', 'Drill', 'Coach', 'Note for players']));
    // The page is in place of the sheet's own fields.
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Putting rotation' }));
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Station A' })).toBeNull();
  });

  it('a station’s page edits that station: Place chips, Coach (Any coach stores null) and Note', () => {
    const { latest } = show(stations(), { drills: DRILLS, coaches: ['Maya Reyes', 'Eli Brooks'] });
    fireEvent.click(screen.getByRole('button', { name: /^Station B/ }));
    fireEvent.click(chip('Range'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Coach' }), { target: { value: 'Eli Brooks' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note for players, station B' }), { target: { value: 'Both hands' } });
    const s = (latest.block as StationsBlock).stations[1]!;
    expect(s).toMatchObject({ place: 'Range', coach: 'Eli Brooks', note: 'Both hands' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Coach' }), { target: { value: '' } });
    expect((latest.block as StationsBlock).stations[1]!.coach).toBeNull();
  });

  it('Remove station is disabled with one station, and removes the chosen one otherwise', () => {
    const one = setStationCount(stations(), 1, grouped);
    show(one);
    fireEvent.click(screen.getByRole('button', { name: /^Station A/ }));
    expect((screen.getByRole('button', { name: /Remove station/ }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const three = stations();
    const { latest } = show(three);
    fireEvent.click(screen.getByRole('button', { name: /^Station B/ }));
    fireEvent.click(screen.getByRole('button', { name: /Remove station/ }));
    const b = latest.block as StationsBlock;
    expect(b.stations.map((s) => s.id)).toEqual([three.stations[0]!.id, three.stations[2]!.id]);
    expect(b.stations).toHaveLength(2);
    expect(b.turns).toBe(2);
    expect(b.len).toBe(40);
    // The page closes behind it.
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });

  it('Add a station sits under the list and stops at 8', () => {
    const { latest } = show(stations());
    fireEvent.click(screen.getByRole('button', { name: 'Add a station' }));
    expect((latest.block as StationsBlock).stations).toHaveLength(4);
    cleanup();
    const eight = setStationCount(stations(), 8, grouped);
    show(eight);
    expect((screen.getByRole('button', { name: 'Add a station' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Who goes where is read-only: a row a turn with its clock, a column a group, each cell its station', () => {
    show(stations(), { clock: (m) => `2:${String(30 + m).padStart(2, '0')}` });
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('Turn 2')).toBeTruthy();
    expect(within(table).getByText('2:50')).toBeTruthy();
    expect(within(table).queryAllByRole('button')).toHaveLength(0);
    expect(within(table).getAllByText('Group A').length).toBeGreaterThan(0);
    // Turn 2: group A has moved on to station B.
    expect(within(table).getAllByRole('cell', { name: /^Group A: station B,/ })).toHaveLength(1);
    expect(screen.getByText('Each group sees every station once.')).toBeTruthy();
  });
});

describe('groups in the Stations sheet', () => {
  it('a plan with no groups has the split switch off (A_p_edit), and turning it on calls the split with the station count', () => {
    const onSplit = vi.fn();
    show(stations(empty), { onSplit }, empty);
    expect(screen.getByText('9 players into 3 groups.')).toBeTruthy();
    const sw = screen.getByRole('switch', { name: 'Split into groups' }) as HTMLInputElement;
    expect(sw.checked).toBe(false);
    fireEvent.click(sw);
    expect(onSplit).toHaveBeenCalledWith(3);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('a plan with groups has the switch on with the split written out; the words open Who’s coming as a page here, and Back returns', () => {
    const names = new Map(grouped.players.map((p, i) => [p, `Player${i + 1} Last`]));
    show(stations(), { renderGroups: () => <p>Groups panel</p>, playerNames: names });
    expect((screen.getByRole('switch', { name: 'Split into groups' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/^A: Player1, Player\d, Player\d\. B: /)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Split into groups/ }));
    expect(screen.getByRole('heading', { name: 'Who’s coming' })).toBeTruthy();
    expect(screen.getByText('Groups panel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Putting rotation' }));
    expect(screen.queryByText('Groups panel')).toBeNull();
  });

  it('with no groups page to push, the row hands the coach to the caller (the desk’s Plan details)', () => {
    const onOpenGroups = vi.fn();
    show(course(), { onOpenGroups });
    fireEvent.click(screen.getByRole('button', { name: /^3 groups/ }));
    expect(onOpenGroups).toHaveBeenCalledOnce();
    expect(screen.queryByRole('heading', { name: 'Who’s coming' })).toBeNull();
  });
});

describe('pages and their motion', () => {
  it('a page slides in from the right over the standard beat, and Back slides it out on the quick one', () => {
    const animate = vi.fn(() => ({}) as Animation);
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    show(stations(), { renderGroups: () => <p>Groups panel</p> });
    fireEvent.click(screen.getByRole('button', { name: /^Split into groups/ }));
    expect(animate).toHaveBeenCalledOnce();
    const [frames, opts] = animate.mock.calls[0] as unknown as [Keyframe[], KeyframeAnimationOptions];
    expect(frames[0]).toEqual({ transform: 'translateX(100%)' });
    expect(opts.duration).toBe(525);
    // Until it has landed the editor under it is still there; once it lands only the page is.
    expect(screen.getByRole('textbox', { name: 'Name', hidden: true })).toBeTruthy();
    const anim = (animate.mock.results[0]!.value as Animation);
    act(() => anim.onfinish?.(new Event('finish') as AnimationPlaybackEvent));
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Putting rotation' }));
    expect(animate).toHaveBeenCalledTimes(2);
    const out = animate.mock.calls[1] as unknown as [Keyframe[], KeyframeAnimationOptions];
    expect(out[0][1]).toEqual({ transform: 'translateX(100%)' });
    act(() => (animate.mock.results[1]!.value as Animation).onfinish?.(new Event('finish') as AnimationPlaybackEvent));
    expect(screen.queryByText('Groups panel')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });

  it('under Reduce Motion the page fades over 180 ms and does not move', () => {
    room.motion = 'fade';
    const animate = vi.fn(() => ({}) as Animation);
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    show(stations(), { renderGroups: () => <p>Groups panel</p> });
    fireEvent.click(screen.getByRole('button', { name: /^Split into groups/ }));
    const [frames, opts] = animate.mock.calls[0] as unknown as [Keyframe[], KeyframeAnimationOptions];
    expect(frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(opts.duration).toBe(180);
  });

  it('Escape in a page goes back one page, not out of the editor', () => {
    show(stations(), { renderGroups: () => <p>Groups panel</p> });
    fireEvent.click(screen.getByRole('button', { name: /^Split into groups/ }));
    fireEvent.keyDown(screen.getByText('Groups panel'), { key: 'Escape' });
    expect(screen.queryByText('Groups panel')).toBeNull();
  });
});

describe('Drill', () => {
  it('the Drill row names the drill and where it is from, and opens the bank as a page; picking one sets it', () => {
    const { latest } = show(team({ drill: { src: 'team', id: 'd1' } }), { drills: DRILLS });
    expect(screen.getByText('Make 7 from 5 feet')).toBeTruthy();
    expect(screen.getByText('Pressure. From your drill bank')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Drill, Make 7/ }));
    expect(screen.getByRole('heading', { name: 'Drill' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use Lag ladder' }));
    expect((latest.block as Extract<PlanBlock, { kind: 'team' }>).drill).toEqual({ src: 'lib', id: 'd2' });
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });

  it('No drill clears it, and a drill the bank no longer has is said, not dropped', () => {
    const { latest } = show(team({ drill: { src: 'team', id: 'gone' } }), { drills: DRILLS });
    expect(screen.getByText('Archived drill')).toBeTruthy();
    expect(screen.getByText('Restore or replace')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Drill, Archived drill/ }));
    fireEvent.click(screen.getByRole('button', { name: 'No drill' }));
    expect((latest.block as Extract<PlanBlock, { kind: 'team' }>).drill).toBeNull();
  });

  it('New drill hands the caller a way to put the saved drill on this block', () => {
    const onNewDrill = vi.fn();
    const { latest } = show(team(), { drills: DRILLS, onNewDrill });
    fireEvent.click(screen.getByRole('button', { name: /^Drill, Choose a drill/ }));
    fireEvent.click(screen.getByRole('button', { name: /New drill/ }));
    const use = onNewDrill.mock.calls[0]![0] as (d: ChBankDrill) => void;
    act(() => use({ ref: 'team:fresh', name: 'Fresh', area: 'Putting', kind: 'skill', minutes: 10, source: 'Your bank' }));
    expect((latest.block as Extract<PlanBlock, { kind: 'team' }>).drill).toEqual({ src: 'team', id: 'fresh' });
  });
});

describe('Where chips', () => {
  it('Putting green, Range, Short game area, Course, then places already in the plan, then Other', () => {
    const body = addBlock(grouped, { ...team(), id: 'x', place: 'Clubhouse patio' } as PlanBlock);
    show(team({ place: '' }), undefined, body);
    const row = within(screen.getByRole('group', { name: 'Where' })).getAllByRole('button').map((b) => b.textContent);
    expect(row.slice(0, 4)).toEqual(['Putting green', 'Range', 'Short game area', 'Course']);
    expect(row).toContain('Clubhouse patio');
    expect(row.at(-1)).toBe('Other');
  });

  it('a chip sets the place; Other is a field of 40 characters', () => {
    const { latest } = show(team({ place: '' }));
    fireEvent.click(chip('Range'));
    expect((latest.block as Extract<PlanBlock, { kind: 'team' }>).place).toBe('Range');
    fireEvent.click(inRow('Where', 'Other'));
    const field = screen.getByRole('textbox', { name: 'Where, other' }) as HTMLInputElement;
    expect(field.maxLength).toBe(40);
    fireEvent.change(field, { target: { value: 'Cart barn' } });
    expect((latest.block as Extract<PlanBlock, { kind: 'team' }>).place).toBe('Cart barn');
  });

  it('the block’s own place is not a chip of its own, so typing never grows the row', () => {
    show(team({ place: 'Cart barn' }));
    expect(screen.queryByRole('button', { name: 'Cart barn' })).toBeNull();
    expect((screen.getByRole('textbox', { name: 'Where, other' }) as HTMLInputElement).value).toBe('Cart barn');
  });

  it('placesUsed leaves out the place being edited', () => {
    const b = stations();
    const body = addBlock(grouped, b);
    expect(placesUsed(body, 'main', { blockId: b.id, stationId: b.stations[0]!.id })).not.toContain(b.stations[0]!.place);
    expect(placesUsed(body, 'main', { blockId: b.id, stationId: b.stations[0]!.id })).toContain(b.stations[1]!.place);
  });
});

describe('Coach', () => {
  it('the team’s coaches and Any coach, which stores null', () => {
    const { latest } = show(team({ coach: 'Maya Reyes' }), { coaches: ['Maya Reyes', 'Eli Brooks'] });
    const select = screen.getByRole('combobox', { name: 'Coach' }) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Any coach', 'Maya Reyes', 'Eli Brooks']);
    fireEvent.change(select, { target: { value: '' } });
    expect(latest.block.coach).toBeNull();
    fireEvent.change(select, { target: { value: 'Eli Brooks' } });
    expect(latest.block.coach).toBe('Eli Brooks');
  });
});

describe('On the course', () => {
  it('Holes From and To are steppers of 1 to 18 that keep From at or under To, and the name follows them', () => {
    const { latest } = show(course());
    fireEvent.click(screen.getByRole('button', { name: 'More to hole' }));
    expect(latest.block).toMatchObject({ holeFrom: 1, holeTo: 7, title: 'Holes 1 to 7' });
    fireEvent.click(screen.getByRole('button', { name: 'More from hole' }));
    expect(latest.block).toMatchObject({ holeFrom: 2, holeTo: 7 });
    fireEvent.click(screen.getByRole('spinbutton', { name: 'To hole' }).parentElement!.querySelector('button[aria-label="Less to hole"]')!);
    expect(latest.block).toMatchObject({ holeTo: 6 });
  });

  it('a name the coach wrote does not follow the holes', () => {
    const { latest } = show({ ...course(), title: 'Scoring holes' });
    fireEvent.click(screen.getByRole('button', { name: 'More to hole' }));
    expect(latest.block.title).toBe('Scoring holes');
  });

  it('shows all five formats, and a press sets it', () => {
    const { latest } = show(course());
    const row = within(screen.getByRole('group', { name: 'Format' })).getAllByRole('button').map((b) => b.textContent);
    expect(row).toEqual(['Stroke', 'Scramble', 'Best ball', 'Worst ball', 'Match']);
    fireEvent.click(chip('Scramble'));
    expect((latest.block as Extract<PlanBlock, { kind: 'course' }>).format).toBe('scramble');
  });

  it('Groups on the course names the groups and opens Who’s coming', () => {
    show(course(), { renderGroups: () => <p>Groups panel</p> });
    expect(screen.getByText('A, B and C')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^3 groups/ }));
    expect(screen.getByText('Groups panel')).toBeTruthy();
  });
});

describe('Your own', () => {
  it('Lines is one field, one line each, up to 12, and goes to every player', () => {
    const own = makeBlock('own', grouped, 'o') as OwnBlock;
    const { latest } = show(own);
    const field = screen.getByRole('textbox', { name: 'Lines' });
    const many = Array.from({ length: 15 }, (_, i) => `line ${i + 1}`).join('\n');
    fireEvent.change(field, { target: { value: many } });
    const lines = (latest.block as OwnBlock).lines;
    expect(Object.keys(lines)).toHaveLength(9);
    expect(lines.p1!.split('\n')).toHaveLength(12);
    expect(ownLinesText(latest.block as OwnBlock, PLAYERS)).toBe(lines.p1);
  });

  it('withOwnLines clears the lines for an empty field, and a plan with no players can’t take lines', () => {
    const own = makeBlock('own', grouped, 'o') as OwnBlock;
    expect(withOwnLines(own, PLAYERS, '')).toMatchObject({ lines: {} });
    cleanup();
    show(own, undefined, { ...grouped, players: [] });
    expect((screen.getByRole('textbox', { name: 'Lines' }) as HTMLTextAreaElement).disabled).toBe(true);
  });
});

describe('Duplicate and Delete', () => {
  it('Duplicate calls the caller; Delete asks “Delete Putting rotation?” first, and Cancel keeps the block', () => {
    const onDuplicate = vi.fn();
    const onDelete = vi.fn();
    show(stations(), { onDuplicate, onDelete });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate block' }));
    expect(onDuplicate).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Delete block' }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Delete Putting rotation?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: true }));
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('Delete in the ask deletes, with the warning haptic', () => {
    const onDelete = vi.fn();
    show(stations(), { onDelete });
    fireEvent.click(screen.getByRole('button', { name: 'Delete block' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete', hidden: true }));
    expect(onDelete).toHaveBeenCalledOnce();
    expect(haptic).toHaveBeenCalledWith('warning');
  });

  it('a block not yet added has neither', () => {
    show(team());
    expect(screen.queryByRole('button', { name: 'Duplicate block' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete block' })).toBeNull();
  });
});

describe('errors', () => {
  it('say what is wrong under the field it is about, with the footnote', () => {
    show(stations(), { problems: [{ code: 'CH-17102', message: 'Eli Brooks is at two places at 2:30 PM.', level: 'error' }, { code: 'CH-17106', message: 'Putting rotation runs past 5:00 PM.', level: 'warning' }] });
    const stationsSection = screen.getByText('Stations', { selector: '.ch-prb-ed-label' }).closest('section')!;
    expect(within(stationsSection).getByText('Eli Brooks is at two places at 2:30 PM.')).toBeTruthy();
    expect(screen.getByText('Done still saves. Publish waits until this is fixed.')).toBeTruthy();
    // A late warning is the row's line, not the editor's.
    expect(screen.queryByText(/runs past/)).toBeNull();
  });

  it('holes, drill and length errors sit under Holes, Drill and Length', () => {
    show(course(), { problems: [{ code: 'CH-17114', message: 'Pick the holes for Course.' }] });
    expect(within(screen.getByText('Holes', { selector: '.ch-prb-ed-label' }).closest('section')!).getByText('Pick the holes for Course.')).toBeTruthy();
    cleanup();
    show(team({ drill: { src: 'team', id: 'gone' } }), { drills: DRILLS, problems: [{ code: 'CH-17001', message: 'Pressure finish: that drill isn’t in the bank.' }] });
    expect(within(screen.getByText('Drill', { selector: '.ch-prb-ed-label' }).closest('section')!).getByText(/that drill isn’t in the bank/)).toBeTruthy();
  });

  it('an empty name says so', () => {
    show(team({ title: '' }));
    expect(screen.getByText('Name this block.')).toBeTruthy();
  });
});

describe('the desk’s inspector', () => {
  it('identifies the selected block by its actual order and labels the editable name', () => {
    room.phone = false;
    const chosen = stations();
    const body = { ...grouped, variants: { ...grouped.variants, main: { blocks: [team(), chosen] } } };
    show(chosen, { mode: 'inspector' }, body);
    expect(screen.getByText('Block 2 of 2')).toBeTruthy();
    const field = screen.getByRole('textbox', { name: 'Name' });
    expect(screen.getByText('Name', { selector: 'label' }).getAttribute('for')).toBe(field.id);
  });

  it('the block’s name and clock head it, Name is a field, the stations are one list whose rows open their own fields, and Duplicate and Delete are quiet text rows (A_d_edit)', () => {
    room.phone = false;
    const onDelete = vi.fn();
    show(stations(), { mode: 'inspector', drills: DRILLS, coaches: ['Maya Reyes'], clockRange: '2:30 to 3:30 PM', onDuplicate: vi.fn(), onDelete });
    expect(screen.getByRole('heading', { name: 'Putting rotation' })).toBeTruthy();
    expect(screen.getByText('2:30 to 3:30 PM')).toBeTruthy();
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name.className).toContain('ch-input');
    // One row a station, no fields until a row is opened.
    expect(screen.getAllByRole('button', { name: /^Station [ABC],/ })).toHaveLength(3);
    expect(screen.queryAllByRole('combobox', { name: /^Where, station/ })).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^Station B,/ }));
    expect(screen.getByRole('heading', { name: 'Station B' })).toBeTruthy();
    expect(screen.getAllByRole('combobox', { name: /^Where, station/ })).toHaveLength(1);
    expect(screen.getByRole('combobox', { name: 'Coach' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Note for players, station B' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Putting rotation' }));
    expect(screen.getByRole('button', { name: 'Duplicate block' }).className).toContain('ch-prb-ed-quiet');
    expect(screen.getByRole('button', { name: 'Delete block' }).className).toContain('ch-prb-ed-quiet');
    // The desk's picture has no Who goes where grid; the split under the switch is written one group a line.
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Alt and an arrow on a station row moves it in the list', () => {
    room.phone = false;
    const b = stations();
    const { latest } = show(b, { mode: 'inspector' });
    fireEvent.keyDown(screen.getByRole('button', { name: /^Station A,/ }), { key: 'ArrowDown', altKey: true });
    expect((latest.block as StationsBlock).stations.map((s) => s.id)).toEqual([b.stations[1]!.id, b.stations[0]!.id, b.stations[2]!.id]);
  });

  it('changes go to onChange as they happen, and the footnote does not mention Done', () => {
    room.phone = false;
    const onChange = vi.fn();
    render(
      <LazyMotion features={domAnimation}>
        <BlockEditor mode="inspector" block={team()} body={grouped} onChange={onChange} problems={[{ code: 'CH-17102', message: 'Maya is at two places at 4:40 PM.' }]} />
      </LazyMotion>,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Pressure' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pressure' }));
    expect(screen.getByText('Publish waits until this is fixed.')).toBeTruthy();
    expect(screen.queryByText(/Done still saves/)).toBeNull();
  });

  it('the Drill row pushes the bank with a Back button', () => {
    room.phone = false;
    show(team(), { mode: 'inspector', drills: DRILLS });
    fireEvent.click(screen.getByRole('button', { name: /^Drill, Choose a drill/ }));
    expect(screen.getByRole('button', { name: 'Pressure finish' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pressure finish' }));
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });
});

describe('removeStationFrom', () => {
  it('takes the named station out, keeps the groups that rotate, and resets the grid and length', () => {
    const b = stations();
    const gone = b.stations[1]!.id;
    const next = removeStationFrom({ ...b, grid: [['g1']] }, gone, grouped);
    expect(next.stations.map((s) => s.id)).not.toContain(gone);
    expect(next).toMatchObject({ turns: 2, grid: null, len: 40 });
    expect(next.groupIds).toEqual(['g1', 'g2']);
    expect(removeStationFrom(setStationCount(b, 1, grouped), b.stations[0]!.id, grouped).stations).toHaveLength(1);
  });
});

describe('the block sheet around it', () => {
  const sheet = () => document.querySelector('dialog[open].ch-fsheet-dlg') as HTMLElement;
  const bar = (label: string) => within(sheet()).getByRole('button', { name: label, hidden: true });
  const open = (draft: BlockDraft, body: PlanBodyV2, extra: Partial<Parameters<typeof BlockSheet>[0]> = {}) => {
    const onDone = vi.fn<(d: BlockDone) => void>();
    const onCancel = vi.fn();
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <BlockSheet draft={draft} body={body} onCancel={onCancel} onDone={onDone} {...extra} />
        </div>
      </LazyMotion>,
    );
    return { onDone, onCancel };
  };

  it('what is done in the Who’s coming page is part of the draft: Done hands it back and applies it, Cancel throws it away', () => {
    const block = stations();
    const body = addBlock(grouped, block);
    const draft: BlockDraft = { block, isNew: false };
    const panel = ({ body: b, setBody }: { body: PlanBodyV2; setBody: (next: (x: PlanBodyV2) => PlanBodyV2) => void }) => (
      <button type="button" onClick={() => setBody(addGroup)}>
        Add group ({b.groups.length})
      </button>
    );
    const { onDone, onCancel } = open(draft, { ...body, groups: body.groups.slice(0, 2) }, { renderGroups: panel });
    fireEvent.click(within(sheet()).getByRole('button', { name: /^Split into groups/, hidden: true }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Add group (2)', hidden: true }));
    // The panel draws the plan with the sheet's change in it.
    expect(within(sheet()).getByRole('button', { name: 'Add group (3)', hidden: true })).toBeTruthy();
    fireEvent.click(bar('Done'));
    const done = onDone.mock.calls[0]![0];
    expect(done.edits).toHaveLength(1);
    expect(applyBlockDone({ ...body, groups: body.groups.slice(0, 2) }, draft, done).groups).toHaveLength(3);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Cancel after a change asks before throwing it away, with Discard changes and Keep editing', () => {
    const block = stations();
    const { onCancel } = open({ block, isNew: false }, addBlock(grouped, block));
    fireEvent.change(within(sheet()).getByRole('textbox', { name: 'Name', hidden: true }), { target: { value: 'Lag putting' } });
    fireEvent.click(bar('Cancel'));
    expect(screen.getByText('Discard your changes?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep editing', hidden: true })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes', hidden: true }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('Delete block and Duplicate block call the caller; Duplicate gets the block as edited', () => {
    const block = team();
    const onRemove = vi.fn();
    const onDuplicate = vi.fn();
    open({ block, isNew: false }, addBlock(grouped, block), { onRemove, onDuplicate });
    fireEvent.change(within(sheet()).getByRole('textbox', { name: 'Name', hidden: true }), { target: { value: 'Pressure' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Duplicate block', hidden: true }));
    expect(onDuplicate).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pressure' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Delete block', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete', hidden: true }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('a block in the rain plan is replaced in the rain plan, and a new one is added to it', () => {
    const dry = team({ id: 'd', title: 'Dry' });
    const wet = team({ id: 'w', title: 'Wet' });
    const body = withLayout(withLayout(grouped, 'main', { blocks: [dry] }), 'rain', { blocks: [wet] });
    const edited = { ...wet, title: 'Wet putting' };
    const next = applyBlockDone(body, { block: wet, isNew: false, layout: 'rain' }, { block: edited, split: null });
    expect(blocksOf(next, 'rain').map((b) => b.title)).toEqual(['Wet putting']);
    expect(blocksOf(next).map((b) => b.title)).toEqual(['Dry']);
    const added = applyBlockDone(body, { block: edited, isNew: true, layout: 'rain' }, { block: { ...edited, id: 'n', title: 'New' }, split: null });
    expect(blocksOf(added, 'rain').map((b) => b.title)).toEqual(['Wet', 'New']);
    expect(blocksOf(added).map((b) => b.title)).toEqual(['Dry']);
  });

  it('applyBlockDone still reads a Done that only says split', () => {
    const block = stations(empty);
    const next = applyBlockDone(addBlock(empty, block), { block, isNew: false }, { block, split: 3 });
    expect(next.groups).toHaveLength(3);
  });
});
