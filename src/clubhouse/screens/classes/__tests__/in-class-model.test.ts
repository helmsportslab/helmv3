import { describe, expect, it } from 'vitest';
import type { ChClassBlock, ChClassDay, ChClassDayPlayer } from '@/lib/golf/class-day-shape';
import { DENSITY_ABOVE_LANES, sheetModel, termRow } from '../in-class-model';

const z = (hhmm: string) => `2026-10-26T${hhmm}:00.000Z`;
const at = (hhmm: string) => Date.parse(z(hhmm));
const block = (from: string, to: string, label = 'STAT 201 - Probability', over: Partial<ChClassBlock> = {}): ChClassBlock => ({ classId: label, label, kind: 'class', source: 'pattern', startsAt: z(from), endsAt: z(to), ...over });
const player = (id: string, first: string, over: Partial<ChClassDayPlayer> = {}): ChClassDayPlayer => ({
  playerId: id,
  firstName: first,
  lastName: 'Test',
  avatarUrl: null,
  tracked: true,
  holds: true,
  onCourse: false,
  offToday: false,
  away: null,
  blocks: [],
  ...over,
});
const day = (players: ChClassDayPlayer[]): ChClassDay => ({
  on: '2026-10-26',
  teamTimeZone: 'America/New_York',
  classTimeZone: 'America/New_York',
  term: { id: 't', label: 'Fall 2026', classesStart: '2026-08-24', classesEnd: '2026-12-11', examsEnd: '2026-12-18', timeZone: 'America/New_York', phase: 'classes' },
  nextTerm: null,
  players,
  fetchedAt: 0,
});
const o = { clock: '12' as const, teamTz: 'America/New_York', classTz: 'America/New_York' };

describe('In class now sheet model (P-10)', () => {
  const players = [
    player('theo', 'Theo', { blocks: [block('13:30', '15:50')] }),
    player('avery', 'Avery', { blocks: [block('14:00', '14:50', 'CHEM 101 - Chemistry'), block('15:00', '16:15', 'BIO 110 - Biology')] }),
    player('jordan', 'Jordan', { blocks: [block('17:00', '18:15', 'ECON 210 - Microeconomics')] }),
    player('sam', 'Sam', { away: { destination: 'Pinehurst', returnDate: '2026-10-29', confirmed: true } }),
    player('riley', 'Riley', { tracked: false, holds: false }),
    player('casey', 'Casey', { tracked: false, holds: false }),
  ];

  it('lists who is in class by end time, the next class, trips and untracked players', () => {
    const m = sheetModel(day(players), at('14:30'), o);
    expect(m.title).toBe('In class now');
    // Two of six have no class status, so the count is about the tracked four.
    expect(m.sub).toBe('2 of 4 tracked · Class names show to coaches only.');
    expect(m.inClass.map((r) => r.name)).toEqual(['Theo Test', 'Avery Test']);
    expect(m.inClass[0]).toMatchObject({ time: 'until 11:50 AM', meta: 'STAT 201' });
    // Avery's island runs to 12:15 PM and holds a second class.
    expect(m.inClass[1]).toMatchObject({ time: 'until 12:15 PM', meta: 'CHEM 101 · then BIO 110 until 12:15 PM' });
    expect(m.next.map((r) => [r.name, r.time, r.meta])).toEqual([['Jordan Test', '1:00 to 2:15 PM', 'ECON 210']]);
    expect(m.travelling).toEqual([{ playerId: 'sam', name: 'Sam Test', time: null, meta: 'Pinehurst · back Thu', label: 'Sam Test, travelling, Pinehurst · back Thu' }]);
    expect(m.none).toEqual(['Riley Test', 'Casey Test']);
    expect(m.empty).toBe(false);
  });

  it('leads with when everyone is out, and its counts add up to the team', () => {
    const answer = (list: ChClassDayPlayer[], now: string) => sheetModel(day(list), at(now), o).answer;
    const a = answer(players, '14:30')!;
    // Theo and Avery are in until 12:15 PM, Jordan from 1:00: no whole hour is shared before 2:15 PM.
    expect(a).toMatchObject({ lead: 'Everyone with class status is out of class from', time: '2:15 PM', later: null });
    expect(a.counts).toEqual([
      { key: 'in', n: 2, label: 'In class' },
      { key: 'out', n: 1, label: 'Out of class' },
      { key: 'away', n: 1, label: 'Travelling' },
      { key: 'none', n: 2, label: 'No class status' },
    ]);
    expect(a.counts.reduce((n, c) => n + c.n, 0)).toBe(players.length);
    const pair = [player('a', 'A', { blocks: [block('13:30', '14:00'), block('17:00', '18:00')] }), player('b', 'B', { onCourse: true })];
    expect(answer(pair, '14:30')).toMatchObject({ lead: 'Everyone is out of class until', time: '1:00 PM', counts: [{ key: 'in', n: 0 }, { key: 'out', n: 1 }, { key: 'course', n: 1 }] });
    // In class until 10:00, then free to 1:00 PM, then from 2:00 PM.
    expect(answer(pair, '13:45')).toMatchObject({ lead: 'Everyone is next out of class', time: '10:00 AM to 1:00 PM', later: 'Then from 2:00 PM' });
    expect(answer(pair, '14:30')).toMatchObject({ later: 'Then from 2:00 PM' });
    expect(answer(pair, '18:30')).toMatchObject({ lead: 'Everyone is out of class for the day', time: null, later: null });
    expect(answer([player('a', 'A')], '14:30')).toBeNull();
  });

  it('waits only for players who are here: travelling or on the course, no one is waited for', () => {
    const away = { destination: 'Pinehurst', returnDate: '2026-10-29', confirmed: true };
    const list = [player('a', 'A', { away, blocks: [block('13:30', '15:50')] }), player('b', 'B', { onCourse: true, blocks: [block('13:30', '15:50')] })];
    expect(sheetModel(day(list), at('14:30'), o).answer).toMatchObject({ lead: 'Everyone with class status is on the course or travelling', time: null, later: null });
  });
  it('a gap under an hour is no answer, and an evening class is said plainly', () => {
    // 9:30 to 10:00 AM is free and too short to use; the day ends at 8:30 PM, past the hour the sheet looks to.
    const list = [player('a', 'A', { blocks: [block('12:00', '13:30'), block('14:00', '22:20')] }), player('b', 'B', { blocks: [block('22:30', '23:59')] })];
    expect(sheetModel(day(list), at('12:30'), o).answer).toMatchObject({ lead: 'No hour with everyone out of class before', time: '7:00 PM', later: null });
    expect(sheetModel(day(list), at('23:30'), o).answer).toMatchObject({ lead: 'Everyone is out of class at', time: '7:59 PM' });
  });
  it('the strip shades every stretch the answer names, and the time out now', () => {
    const pair = [player('a', 'A', { blocks: [block('13:30', '14:00'), block('17:00', '18:00')] })];
    const bands = (now: string) => sheetModel(day(pair), at(now), o).strip!.bands.length;
    expect([bands('13:45'), bands('14:30'), bands('18:30')]).toEqual([2, 2, 0]);
  });

  it('reads each row as one sentence for assistive tech', () => {
    const m = sheetModel(day(players), at('14:30'), o);
    expect(m.inClass[0]!.label).toBe('Theo Test, in class until 11:50 AM, STAT 201');
    expect(m.next[0]!.label).toBe('Jordan Test, next class 1:00 to 2:15 PM, ECON 210');
  });

  it('draws one lane per tracked player with a block, an exam ringed, the now line and the shared free window', () => {
    const m = sheetModel(day(players), at('14:30'), o);
    expect(m.strip!.lanes.map((l) => l.playerId)).toEqual(['theo', 'avery', 'jordan']);
    expect(m.strip!.density).toBeNull();
    expect(m.strip!.now).toBeGreaterThan(0);
    expect(m.strip!.ticks[0]).toMatchObject({ label: '8 AM' });
    expect(m.strip!.free).toMatchObject({ label: 'Tracked players out from 2:15 PM' });
  });

  it('marks an exam block', () => {
    const m = sheetModel(day([player('a', 'A', { blocks: [block('13:30', '15:50', 'STAT 201 - Probability', { kind: 'exam', source: 'exam' })] })]), at('14:30'), o);
    expect(m.strip!.lanes[0]!.blocks[0]!.exam).toBe(true);
    expect(m.inClass[0]!.label).toContain('in an exam');
  });

  it('above 12 lanes it is one density bar whose heights step with the share in class', () => {
    const many = Array.from({ length: DENSITY_ABOVE_LANES + 1 }, (_, i) => player(`p${i}`, `P${i}`, { blocks: [block('13:30', '15:50')] }));
    const m = sheetModel(day(many), at('14:30'), o);
    expect(m.strip!.density).not.toBeNull();
    expect(m.strip!.density!.teamSize).toBe(13);
    expect(new Set(m.strip!.density!.slots.map((s) => s.height))).toEqual(new Set([0, 12]));
  });

  it('with no block today it is "No classes today", with no strip, and travelling and untracked still list', () => {
    const m = sheetModel(day([player('sam', 'Sam', { away: { destination: null, returnDate: null, confirmed: true } }), player('riley', 'Riley', { tracked: false })]), at('14:30'), o);
    expect(m).toMatchObject({ title: 'No classes today', sub: '2 players · Class names show to coaches only.', strip: null, empty: true, none: ['Riley Test'] });
    expect(m.travelling[0]!.meta).toBe('Travelling');
  });

  it('draws the term footer row, or nothing without a term', () => {
    expect(termRow(day(players))).toBe('Fall 2026 · Aug 24 to Dec 11 · exams to Dec 18');
    expect(termRow({ ...day(players), term: null })).toBeNull();
  });

  it('leaves a player on the course out of the lists', () => {
    const m = sheetModel(day([player('a', 'A', { onCourse: true, blocks: [block('13:30', '15:50')] })]), at('14:30'), o);
    expect(m.inClass).toEqual([]);
    expect(m.next).toEqual([]);
  });
});
