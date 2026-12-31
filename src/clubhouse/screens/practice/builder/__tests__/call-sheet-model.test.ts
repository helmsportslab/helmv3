import { describe, expect, it } from 'vitest';
import type { PlanBlock, PlanBodyV2, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { addBlock, blocksOf, emptyBody, makeBlock, patchBlock, removeBlock, splitGroups, moveBlockTo, totalOf } from '../builder-model';
import { barState, chipsForBlock, copyDryToRain, crowdedTicks, fixSummary, hourTicks, lateLines, layoutOf, lengthChipsFor, minutesWords, pickNotice, problemsByBlock, rowTimes, validateBoth, withLayout, type NoticeInput } from '../call-sheet-model';

const ZONE = 'America/New_York';
// Thursday 5 Nov 2026, 2:00 PM Eastern (EST, UTC-5): 19:00 UTC.
const START = new Date('2026-11-05T19:00:00Z');
const END = new Date('2026-11-05T22:00:00Z');
const ROSTER = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];

const planWith = (...kinds: Array<PlanBlock['kind']>): PlanBodyV2 => {
  let body = splitGroups(emptyBody('Lakeside', ROSTER, false), 3);
  kinds.forEach((k, i) => {
    body = addBlock(body, makeBlock(k, body, `b${i + 1}`));
  });
  return body;
};

describe('layouts', () => {
  it('layoutOf reads the dry plan, and the rain plan once there is one (the dry plan while it is off)', () => {
    const body = planWith('team');
    expect(layoutOf(body, 'main')).toBe(body.variants.main);
    expect(layoutOf(body, 'rain')).toBe(body.variants.main);
    const rain = { blocks: [] };
    expect(layoutOf(withLayout(body, 'rain', rain), 'rain')).toBe(rain);
  });

  it('withLayout replaces one layout and leaves the other as it was', () => {
    const body = planWith('team', 'break');
    const next = withLayout(body, 'main', { blocks: [] });
    expect(blocksOf(next)).toEqual([]);
    expect(next.variants.rain).toBeNull();
    expect(next.groups).toBe(body.groups);
  });

  it('copyDryToRain copies every block, with new ids on every block and station, and editing the copy never touches the dry plan', () => {
    const body = planWith('team', 'stations', 'break');
    const dry = body.variants.main;
    const rain = copyDryToRain(dry);
    expect(rain.blocks).toHaveLength(3);
    expect(rain.blocks.map((b) => b.title)).toEqual(dry.blocks.map((b) => b.title));
    expect(rain.blocks.map((b) => b.len)).toEqual(dry.blocks.map((b) => b.len));
    const ids = (blocks: PlanBlock[]) => blocks.flatMap((b) => [b.id, ...(b.kind === 'stations' ? b.stations.map((s) => s.id) : [])]);
    const dryIds = new Set(ids(dry.blocks));
    for (const id of ids(rain.blocks)) expect(dryIds.has(id), id).toBe(false);
    expect(new Set(ids(rain.blocks)).size).toBe(ids(rain.blocks).length);
    const dryStations = dry.blocks[1] as StationsBlock;
    const rainStations = rain.blocks[1] as StationsBlock;
    expect(rainStations.grid).toEqual(dryStations.grid);
    expect(rainStations.groupIds).toEqual(dryStations.groupIds);
    // Nothing is shared: a change in the copy leaves the dry plan alone.
    rainStations.stations[0]!.place = 'Indoor bay';
    expect(dryStations.stations[0]!.place).not.toBe('Indoor bay');
  });

  it('copyDryToRain keeps a Stations block\'s own grid', () => {
    const body = planWith('stations');
    const b = blocksOf(body)[0] as StationsBlock;
    const withGrid = patchBlock(body, b.id, (x) => ({ ...(x as StationsBlock), grid: [['g1', 'g2', 'g3'], ['g2', 'g3', 'g1'], ['g3', 'g1', 'g2']] }));
    const copy = copyDryToRain(withGrid.variants.main).blocks[0] as StationsBlock;
    expect(copy.grid).toEqual([['g1', 'g2', 'g3'], ['g2', 'g3', 'g1'], ['g3', 'g1', 'g2']]);
  });
});

describe('layout-keyed edits', () => {
  it('edit the rain plan without touching the dry plan, and the dry plan by default', () => {
    let body = withLayout(planWith('team'), 'rain', { blocks: [] });
    body = addBlock(body, makeBlock('break', body, 'r1', null, 'rain'), undefined, 'rain');
    expect(blocksOf(body, 'rain').map((b) => b.id)).toEqual(['r1']);
    expect(blocksOf(body).map((b) => b.id)).toEqual(['b1']);
    expect(totalOf(body, 'rain')).toBe(10);
    body = removeBlock(body, 'r1', 'rain');
    expect(blocksOf(body, 'rain')).toEqual([]);
    expect(blocksOf(body).map((b) => b.id)).toEqual(['b1']);
  });

  it('the first block of a rain plan is the one that starts as a Warm-up, as in the dry plan', () => {
    const body = withLayout(planWith('team'), 'rain', { blocks: [] });
    expect(makeBlock('team', body, 'x', null, 'rain').title).toBe('Warm-up');
    expect(makeBlock('team', body, 'x').title).toBe('');
  });

  it('moveBlockTo reorders to a place, and a place outside the list changes nothing', () => {
    const body = planWith('team', 'break', 'own');
    expect(blocksOf(moveBlockTo(body, 'b3', 0)).map((b) => b.id)).toEqual(['b3', 'b1', 'b2']);
    expect(moveBlockTo(body, 'b1', 3)).toBe(body);
    expect(moveBlockTo(body, 'b1', 0)).toBe(body);
    expect(moveBlockTo(body, 'nope', 1)).toBe(body);
  });

  it('a group change follows into the rain plan\'s rotations too', () => {
    let body = planWith('stations');
    body = withLayout(body, 'rain', copyDryToRain(body.variants.main));
    const next = splitGroups(body, 2);
    const rain = blocksOf(next, 'rain')[0] as StationsBlock;
    expect(rain.groupIds).toEqual(['g1', 'g2']);
    expect(rain.grid).toBeNull();
  });
});

describe('rowTimes', () => {
  it('gives each row its clock, from the start and the lengths before it, in the practice\'s zone', () => {
    const body = planWith('team', 'stations', 'break');
    const lens = blocksOf(body).map((x) => x.len);
    expect(lens).toEqual([15, 60, 10]);
    expect(rowTimes(body.variants.main, START, ZONE)).toEqual([
      { id: 'b1', start: '2:00', end: '2:15' },
      { id: 'b2', start: '2:15', end: '3:15' },
      { id: 'b3', start: '3:15', end: '3:25' },
    ]);
  });

  it('is right across a daylight-saving change and has no AM or PM', () => {
    // Sunday 1 Nov 2026 is the fall-back day in New York: 1:00 AM EDT is 05:00 UTC, and 1:30 AM EST is 06:30 UTC.
    const layout = { blocks: [{ ...makeBlock('break', emptyBody('x', [], false), 'a'), len: 90 }] as PlanBlock[] };
    const [row] = rowTimes(layout, new Date('2026-11-01T05:00:00Z'), ZONE);
    expect(row).toEqual({ id: 'a', start: '1:00', end: '1:30' });
  });
});

describe('barState', () => {
  const layoutOfLens = (...lens: number[]) => ({ blocks: lens.map((len, i): PlanBlock => ({ ...makeBlock('break', emptyBody('x', [], false), `a${i}`), len })) });
  it('says On time when the plan fits to the minute, and shows no open stretch', () => {
    const s = barState(layoutOfLens(60, 60, 60), START, END, ZONE);
    expect(s.status).toBe('On time');
    expect(s.overMin).toBe(0);
    expect(s.segs.some((x) => x.tone === 'open')).toBe(false);
    expect(s.endsLabel).toBe('Ends 5:00 PM');
  });
  it('says what is left when the plan is short, and draws it as an open stretch', () => {
    const s = barState(layoutOfLens(60, 30), START, END, ZONE);
    expect(s.status).toBe('1\u00a0h 30\u00a0min left');
    expect(s.openMin).toBe(90);
    expect(s.segs.at(-1)).toEqual({ id: 'open', min: 90, tone: 'open' });
  });
  it('says what is over, and returns it as overMin', () => {
    const s = barState(layoutOfLens(120, 70), START, END, ZONE);
    expect(s.status).toBe('10\u00a0min over');
    expect(s.overMin).toBe(10);
    expect(s.tone).toBe('over');
  });
  it('shows suggestions as ghost stretches that take open time but are not counted in the status', () => {
    const ghost = layoutOfLens(40).blocks;
    const s = barState(layoutOfLens(60, 30), START, END, ZONE, undefined, ghost);
    expect(s.status).toBe('1\u00a0h 30\u00a0min left');
    expect(s.segs.filter((x) => x.tone === 'ghost')).toHaveLength(1);
    expect(s.segs.at(-1)).toEqual({ id: 'open', min: 50, tone: 'open' });
  });
  it('tones follow D-3: Team takes its drill\'s kind, Stations are skill, Course is random, a break is plain', () => {
    const body = planWith('team', 'stations', 'course', 'break', 'own');
    const withDrill = patchBlock(body, 'b1', (b) => ({ ...b, drill: { src: 'lib', id: 'd1' } }) as PlanBlock);
    const s = barState(withDrill.variants.main, START, END, ZONE, (d) => (d ? 'pressure' : 'plain'));
    expect(s.segs.map((x) => x.tone).slice(0, 5)).toEqual(['pressure', 'skill', 'random', 'plain', 'plain']);
  });
  it('Fit wording (RD-001): 15 min left, On time, 20 min over; a plan with nothing in it still says the window is open', () => {
    expect(barState(layoutOfLens(60, 60, 45), START, END, ZONE).status).toBe('15\u00a0min left');
    expect(barState(layoutOfLens(60, 60, 60), START, END, ZONE).status).toBe('On time');
    expect(barState(layoutOfLens(60, 60, 80), START, END, ZONE).status).toBe('20\u00a0min over');
    expect(barState({ blocks: [] }, START, END, ZONE).status).toBe('3\u00a0h open');
    // Suggestions alone are not a plan: the window is still open.
    expect(barState({ blocks: [] }, START, END, ZONE, undefined, layoutOfLens(40).blocks).status).toBe('3\u00a0h open');
  });
  it('with no end on the calendar, says what is planned and draws no open stretch', () => {
    const s = barState(layoutOfLens(60, 30), START, null, ZONE);
    expect(s.status).toBe('1\u00a0h 30\u00a0min planned');
    expect(s.windowMin).toBeNull();
    expect(s.endsLabel).toBeNull();
    expect(s.segs.some((x) => x.tone === 'open')).toBe(false);
  });
  it('minutesWords reads 30 min, 3 h and 1 h 30 min', () => {
    expect([30, 180, 90].map(minutesWords)).toEqual(['30\u00a0min', '3\u00a0h', '1\u00a0h 30\u00a0min']);
  });
});

describe('validateBoth and problemsByBlock', () => {
  it('checks the rain plan as well as the dry plan, and a plan without rain has no rain result', () => {
    const body = planWith('team');
    expect(validateBoth(body).rain).toBeNull();
    const broken = withLayout(body, 'rain', { blocks: [] });
    const both = validateBoth(broken);
    expect(both.main.errors).toEqual([]);
    expect(both.rain?.errors.map((e) => e.code)).toEqual(['CH-17116']);
  });

  it('groups problems by block, errors before warnings, and puts a problem with no block under session', () => {
    const body = planWith('stations');
    const stations = blocksOf(body)[0] as StationsBlock;
    const bad = patchBlock(body, stations.id, (b) => ({ ...(b as StationsBlock), coach: null, stations: (b as StationsBlock).stations.map((s) => ({ ...s, coach: 'c1' })) }));
    const out = problemsByBlock(validateBoth(bad, { eventStart: START, eventEnd: new Date('2026-11-05T19:30:00Z'), zone: ZONE }).main);
    const row = out.get(stations.id) ?? [];
    expect(row.some((p) => p.level === 'warning')).toBe(true);
    const levels = row.map((p) => p.level);
    expect(levels).toEqual([...levels].sort((a, b) => (a === b ? 0 : a === 'error' ? -1 : 1)));
    expect(out.get('session')?.[0]?.message).toMatch(/past the end/);
  });

  it('fixSummary counts errors in both plans, names the rain share and takes the first from the plan on screen', () => {
    const e = (message: string, blockId?: string) => ({ code: 'X', message, ...(blockId ? { blockId } : {}) });
    const both = { main: { errors: [e('A', 'b1')], warnings: [e('warn')] }, rain: { errors: [e('B', 'r1'), e('C', 'r2')], warnings: [] } };
    expect(fixSummary(both, 'main')).toEqual({ count: 3, rain: 2, first: { problem: e('A', 'b1'), layout: 'main' } });
    expect(fixSummary(both, 'rain').first).toEqual({ problem: e('B', 'r1'), layout: 'rain' });
    const onlyRain = { main: { errors: [], warnings: [] }, rain: both.rain };
    expect(fixSummary(onlyRain, 'main').first?.layout).toBe('rain');
    expect(fixSummary({ main: { errors: [], warnings: [] }, rain: null }, 'main')).toEqual({ count: 0, rain: 0, first: null });
  });
});

describe('pickNotice: ten notices, first match wins', () => {
  const base: NoticeInput = { status: 'saved' };
  const fix = { count: 1, rain: 0, first: { problem: { code: 'X', message: 'Eli is at two places at 4:40.', blockId: 'b1' }, layout: 'main' as const } };
  const everything: NoticeInput = { status: 'stale', staleBy: 'Eli', keptMine: true, restored: true, fix, edited: { lines: ['A moved to 3:00'], wordingOnly: false }, drillsFailed: true, drift: 'Drill updated since publish: Ladder' };

  it('has nothing to say when nothing applies', () => expect(pickNotice(base)).toBeNull());

  it('walks the priority: stale, didn\'t save, kept mine, restored, offline, fix, edited, drill bank, drift', () => {
    const order: Array<[Partial<NoticeInput>, string]> = [];
    let input: NoticeInput = { ...everything };
    const next = (kind: string, drop: Partial<NoticeInput>) => {
      expect(pickNotice(input)?.kind).toBe(kind);
      input = { ...input, ...drop };
      order.push([drop, kind]);
    };
    next('stale', { status: 'failed' });
    next('failed', { status: 'offline' });
    // The offline state is below kept mine and restored.
    next('keptMine', { keptMine: false });
    next('restored', { restored: false });
    next('offline', { status: 'saved' });
    next('fix', { fix: null });
    next('edited', { edited: null });
    next('drills', { drillsFailed: false });
    next('drift', { drift: null });
    expect(pickNotice(input)).toBeNull();
  });

  it('Sending is the sixth, and holds the slot whatever else is going on', () => {
    expect(pickNotice({ ...base, status: 'saved', sending: { first: true, players: 11, notify: null, wordingOnly: false }, fix, edited: { lines: [], wordingOnly: true } })?.kind).toBe('sending');
    for (const status of ['stale', 'failed', 'offline'] as const) expect(pickNotice({ status, sending: { first: true, players: 11, notify: null, wordingOnly: false } })?.kind, status).toBe('sending');
  });

  it('stale, didn\'t save and fix are alerts; the rest are status', () => {
    const roles = (i: NoticeInput) => pickNotice(i)?.role;
    expect(roles({ status: 'stale' })).toBe('alert');
    expect(roles({ status: 'failed' })).toBe('alert');
    expect(roles({ status: 'saved', fix })).toBe('alert');
    expect(roles({ status: 'offline' })).toBe('status');
    expect(roles({ status: 'saved', keptMine: true })).toBe('status');
    expect(roles({ status: 'saved', restored: true })).toBe('status');
    expect(roles({ status: 'saved', drillsFailed: true })).toBe('status');
    expect(roles({ status: 'saved', edited: { lines: ['x'], wordingOnly: false } })).toBe('status');
    expect(roles({ status: 'saved', sending: { first: true, players: 1, notify: null, wordingOnly: false } })).toBe('status');
  });

  it('stale names who saved first, or says another coach did, and offers Load latest', () => {
    const named = pickNotice({ status: 'stale', staleBy: 'Eli' })!;
    expect(named.text).toBe('Eli saved changes. Yours are kept so you can add them back.');
    expect(named.actions.map((a) => a.label)).toEqual(['Load latest']);
    expect(pickNotice({ status: 'stale' })!.text).toBe('Another coach saved changes. Yours are kept so you can add them back.');
  });

  it('didn\'t save says where the changes are kept, and offers Try again', () => {
    expect(pickNotice({ status: 'failed' })!.text).toBe('Didn’t save. Your changes are on this computer. Publish waits until they save.');
    // A_p_error: the phone says where the changes wait.
    expect(pickNotice({ status: 'failed', device: 'phone' })!.text).toBe('Didn’t save. Your changes are on this phone. Publish waits until they save.');
    expect(pickNotice({ status: 'failed' })!.actions.map((a) => a.label)).toEqual(['Try again']);
  });

  it('kept mine offers Re-apply my changes and Discard them', () => {
    const n = pickNotice({ status: 'saved', keptMine: true })!;
    expect(n.text).toBe('Your changes from before the other coach’s save are kept.');
    expect(n.actions.map((a) => a.id)).toEqual(['reapply', 'discard']);
  });

  it('offline has no button and says edits are kept', () => {
    const n = pickNotice({ status: 'offline' })!;
    expect(n.text).toBe('You’re offline. Edits save on this computer and sync when you’re back. Publish needs a connection.');
    // A_p_offline.
    expect(pickNotice({ status: 'offline', device: 'phone' })!.text).toBe('You’re offline. Edits save on this phone and sync when you’re back. Publish needs a connection.');
    expect(n.actions).toEqual([]);
  });

  it('sending says who is told, counts players, and has Undo and the countdown', () => {
    const first = pickNotice({ status: 'saved', sending: { first: true, players: 11, notify: null, wordingOnly: false } })!;
    expect(first.text).toBe('Sending to 11 players. Tap Undo and nobody hears.');
    expect(first.countdown).toBe(true);
    expect(first.actions).toEqual([{ id: 'undo', label: 'Undo' }]);
    expect(pickNotice({ status: 'saved', sending: { first: true, players: 1, notify: null, wordingOnly: false } })!.text).toBe('Sending to 1 player. Tap Undo and nobody hears.');
    expect(pickNotice({ status: 'saved', sending: { first: false, players: 11, notify: 4, wordingOnly: false } })!.text).toBe('Sending changes to 4 players. Tap Undo and nobody hears.');
    expect(pickNotice({ status: 'saved', sending: { first: false, players: 11, notify: null, wordingOnly: false } })!.text).toBe('Republishing. No one will be notified.');
    expect(pickNotice({ status: 'saved', sending: { first: false, players: 11, notify: 4, wordingOnly: true } })!.text).toBe('Republishing. No one will be notified.');
  });

  it('fix counts the errors, says how many are in the rain plan, gives the first message, and shows Show only for an error with a row', () => {
    expect(pickNotice({ status: 'saved', fix })!.text).toBe('Fix 1 thing before publishing. Eli is at two places at 4:40.');
    const three = { count: 3, rain: 1, first: fix.first };
    expect(pickNotice({ status: 'saved', fix: three })!.text).toBe('Fix 3 things before publishing. 1 is in the rain plan. Eli is at two places at 4:40.');
    expect(pickNotice({ status: 'saved', fix: { ...three, rain: 2 } })!.text).toContain('2 are in the rain plan.');
    expect(pickNotice({ status: 'saved', fix })!.actions.map((a) => a.label)).toEqual(['Show']);
    const noBlock = { count: 1, rain: 0, first: { problem: { code: 'X', message: 'A plan can have up to 40 blocks.' }, layout: 'main' as const } };
    expect(pickNotice({ status: 'saved', fix: noBlock })!.actions).toEqual([]);
    expect(pickNotice({ status: 'saved', fix: { count: 0, rain: 0, first: null } })).toBeNull();
  });

  it('edited since you published shows the first two changes, then how many more, with the Tell players switch; wording only has no switch', () => {
    const lines = ['Pressure finish is now 20 min', 'Wrap moved to 5:00', 'a', 'b', 'c'];
    const n = pickNotice({ status: 'saved', edited: { lines, wordingOnly: false } })!;
    expect(n.text).toBe('Edited since you published. Pressure finish is now 20 min. Wrap moved to 5:00. And 3 more.');
    expect(n.tellSwitch).toBe(true);
    expect(n.actions.map((a) => a.label)).toEqual(['Show']);
    const two = pickNotice({ status: 'saved', edited: { lines: lines.slice(0, 2), wordingOnly: false } })!;
    expect(two.text).toBe('Edited since you published. Pressure finish is now 20 min. Wrap moved to 5:00.');
    expect(two.actions).toEqual([]);
    const words = pickNotice({ status: 'saved', edited: { lines: [], wordingOnly: true } })!;
    expect(words.text).toContain('Only wording changed. No one will be notified.');
    expect(words.tellSwitch).toBe(false);
  });

  it('drill bank and drift read as they do today', () => {
    expect(pickNotice({ status: 'saved', drillsFailed: true })!.text).toBe('Part of your drill bank didn’t load. Drills you’ve used still show.');
    expect(pickNotice({ status: 'saved', drift: 'Drill updated since publish: Ladder' })!.text).toBe('Drill updated since publish: Ladder. Players have it as published until you publish again.');
  });
});

describe('length chips', () => {
  it('Team and Own work offer 10 to 60, a break 5, 10 and 15, the course 30 to 90, and Stations none', () => {
    expect(lengthChipsFor('team')).toEqual([10, 15, 20, 30, 45, 60]);
    expect(lengthChipsFor('own')).toEqual([10, 15, 20, 30, 45, 60]);
    expect(lengthChipsFor('break')).toEqual([5, 10, 15]);
    expect(lengthChipsFor('course')).toEqual([30, 45, 60, 75, 90]);
    expect(lengthChipsFor('stations')).toEqual([30, 45, 60, 75, 90]);
  });

  it('a block\'s own odd length joins its chips, in order', () => {
    const body = planWith('team', 'stations', 'break');
    const [team, stations, brk] = blocksOf(body);
    expect(chipsForBlock({ ...team!, len: 35 })).toEqual([10, 15, 20, 30, 35, 45, 60]);
    expect(chipsForBlock({ ...team!, len: 20 })).toEqual([10, 15, 20, 30, 45, 60]);
    expect(chipsForBlock({ ...brk!, len: 25 })).toEqual([5, 10, 15, 25]);
    expect(chipsForBlock(stations!)).toEqual([30, 45, 60, 75, 90]);
  });
});

describe('lateLines', () => {
  /** Blocks of the given lengths, named by letter, from 2:00 PM Eastern. */
  const layoutOfLens = (...lens: number[]) => ({
    blocks: lens.map((len, i): PlanBlock => ({ id: `r${i}`, kind: 'break', title: `Block ${String.fromCharCode(65 + i)}`, len, coach: null, note: '', place: '' })),
  });
  const norm = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

  it('says nothing for a plan that fits, and nothing with no end on the calendar', () => {
    expect(lateLines(layoutOfLens(60, 60, 60), START, END, ZONE).size).toBe(0);
    expect(lateLines(layoutOfLens(200), START, null, ZONE).size).toBe(0);
  });

  it('gives the one late row the builder line with its numbers and the Extend button', () => {
    const lines = lateLines(layoutOfLens(60, 60, 60, 20), START, END, ZONE);
    expect([...lines.keys()]).toEqual(['r3']);
    const line = lines.get('r3')!;
    expect(norm(line.text)).toBe('Runs to 5:20, 20 min past the end. Shorten a block or move the end time.');
    expect(line.extend?.label).toBe('5:20');
    expect(+line.extend!.to).toBe(+END + 20 * 60_000);
  });

  it('writes one line for the plan, on its last late row only, as drawn (A_p_many); the rows before it say nothing', () => {
    const layout = layoutOfLens(120, 55, 10, 10, 5);
    const lines = lateLines(layout, START, END, ZONE);
    // 2:00 + 120 + 55 = 4:55; Block C ends 5:05, D ends 5:15, E ends 5:20: only E, the last, carries the line.
    expect([...lines.keys()]).toEqual(['r4']);
    expect(norm(lines.get('r4')!.text)).toBe('Runs to 5:20, 20 min past the end. Shorten a block or move the end time.');
    expect(lines.get('r4')!.extend?.label).toBe('5:20');
  });

  it('counts a late block that runs a minute over, in minutes to the whole minute', () => {
    const line = lateLines(layoutOfLens(181), START, END, ZONE).get('r0')!;
    expect(norm(line.text)).toMatch(/^Runs to 5:01, 1 min past the end\./);
  });
});

describe('hourTicks', () => {
  it('writes the start, each whole hour and the end with its PM, along the bar', () => {
    const ticks = hourTicks(START, 180, ZONE);
    expect(ticks.map((t) => t.label.replace(/\u00a0/g, ' '))).toEqual(['2:00', '3:00', '4:00', '5:00 PM']);
    expect(ticks.map((t) => t.edge)).toEqual(['start', 'mid', 'mid', 'end']);
    expect(ticks[1]!.at).toBeCloseTo(1 / 3);
    expect(ticks[2]!.at).toBeCloseTo(2 / 3);
    expect(ticks[3]!.at).toBe(1);
  });

  it('starts the hours at the next whole hour when the practice starts at half past', () => {
    const ticks = hourTicks(new Date('2026-11-05T19:30:00Z'), 150, ZONE);
    expect(ticks.map((t) => t.label.replace(/\u00a0/g, ' '))).toEqual(['2:30', '3:00', '4:00', '5:00 PM']);
  });

  it('leaves out an hour that would sit on the end, and draws the plan\'s end when it runs past practice', () => {
    const ticks = hourTicks(START, 200, ZONE);
    expect(ticks.map((t) => t.label.replace(/\u00a0/g, ' '))).toEqual(['2:00', '3:00', '4:00', '5:20 PM']);
    expect(hourTicks(START, 185, ZONE).map((t) => t.label.replace(/\u00a0/g, ' '))).toEqual(['2:00', '3:00', '4:00', '5:05 PM']);
  });

  it('writes every second hour on a long day, and nothing for no span', () => {
    expect(hourTicks(START, 600, ZONE).filter((t) => t.edge === 'mid')).toHaveLength(4);
    expect(hourTicks(START, 0, ZONE)).toEqual([]);
  });
});

describe('crowdedTicks', () => {
  const words = (ticks: ReturnType<typeof hourTicks>, crowded: number[]) => ticks.filter((_, i) => !crowded.includes(i)).map((t) => t.label.replace(/\u00a0/g, ' '));
  // 2:30 to 5:30 PM on an iPhone: 5:00 stood 27px into "5:30 PM" (picture check, 31 Dec 2026).
  const half = () => hourTicks(new Date('2026-11-05T19:30:00Z'), 180, ZONE);
  const widths = [28, 30, 30, 30, 52];

  it('drops the hour that would print over the end, and keeps the others', () => {
    expect(words(half(), [])).toEqual(['2:30', '3:00', '4:00', '5:00', '5:30 PM']);
    expect(words(half(), crowdedTicks(half(), widths, 337))).toEqual(['2:30', '3:00', '4:00', '5:30 PM']);
  });
  it('keeps every hour where the bar has the room', () => {
    expect(crowdedTicks(half(), widths, 700)).toEqual([]);
  });
  it('drops an hour that would touch the start, or the hour kept before it', () => {
    expect(words(half(), crowdedTicks(half(), widths, 240))).toEqual(['2:30', '4:00', '5:30 PM']);
    const long = hourTicks(START, 480, ZONE);
    const kept = long.filter((_, i) => !crowdedTicks(long, long.map(() => 40), 300).includes(i));
    expect(kept.filter((t) => t.edge === 'mid').map((t) => t.at)).toEqual([0.25, 0.5, 0.75]);
  });
  it('leaves every hour alone before there is a width to read', () => {
    expect(crowdedTicks(half(), [], 0)).toEqual([]);
  });
});
