import { describe, expect, it } from 'vitest';
import { civicDayOf, DEFAULT_HOURS_SETTINGS, divisionFromText, limitsFor, limitsLine, segmentOf, suggestSeasons, type ChHoursSettings } from '../rules';
import { draftHours, hoursCsv, hoursWeek, sharedWords, weekTitle, whoCounts, type ChHoursEventIn } from '../model';

/** Launch readiness F-03: the practice-hours log, drafted from the calendar and read against the bylaws (2026-27 Manuals). */
const settings = (over: Partial<ChHoursSettings> = {}): ChHoursSettings => ({ ...DEFAULT_HOURS_SETTINGS, ...over });
const WEEK = hoursWeek('2026-11-11', 1); // Mon 9 Nov to Sun 15 Nov 2026
const PEOPLE = [
  { id: 'ava', name: 'Ava Lindqvist', year: 'Jr' },
  { id: 'theo', name: 'Theo Marchetti', year: 'So' },
];
const ev = (over: Partial<ChHoursEventIn> & { id: string; date: string }): ChHoursEventIn => ({
  type: 'practice',
  title: 'Practice',
  start: 14,
  end: 17,
  allDay: false,
  location: null,
  people: [],
  rsvp: {},
  cancelled: false,
  span: null,
  invitedList: false,
  ...over,
});
const D1 = limitsFor(settings(), WEEK[0]!);
const rowOf = (w: ReturnType<typeof draftHours>, id: string) => w.rows.find((r) => r.id === id)!;

describe('two events at the same time', () => {
  const day = WEEK[0]!;
  const draft = (events: ChHoursEventIn[]) => draftHours({ days: WEEK, events, people: PEOPLE, limits: D1 });
  const first = ev({ id: 'a', date: day, title: 'Practice', start: 15, end: 17 });

  it('counts 3 to 5 and 4 to 6 as 3 hours, and says why under the second one', () => {
    const w = draft([ev({ id: 'b', date: day, title: 'Short game', start: 16, end: 18 }), first]);
    expect(rowOf(w, 'ava').days[0]!.hours).toBe(3);
    expect(rowOf(w, 'ava').total).toBe(3);
    expect(rowOf(w, 'ava').days[0]!.items.map((i) => i.hours)).toEqual([2, 1]);
    expect(w.lines.map((l) => l.sharedWith)).toEqual([null, 'Practice']);
    expect(sharedWords(w.lines[1]!)).toBe('Same time as Practice, not counted twice');
    expect(sharedWords(w.lines[0]!)).toBeNull();
  });

  it('still adds times that only touch', () => {
    const w = draft([first, ev({ id: 'b', date: day, title: 'Short game', start: 17, end: 18 })]);
    expect(rowOf(w, 'ava').days[0]!.hours).toBe(3);
    expect(w.lines.map((l) => l.sharedWith)).toEqual([null, null]);
  });

  it('counts nothing more for an event inside another, and reads a third against both', () => {
    const w = draft([
      ev({ id: 'a', date: day, title: 'Practice', start: 13, end: 17 }),
      ev({ id: 'b', date: day, title: 'Putting', start: 14, end: 15 }),
      ev({ id: 'c', date: day, title: 'Meeting', start: 16, end: 18 }),
    ]);
    expect(rowOf(w, 'ava').days[0]!.hours).toBe(5);
    expect(w.lines.map((l) => l.sharedWith)).toEqual([null, 'Practice', 'Practice']);
  });

  it('gives a day its limit warning on the hours a player really had', () => {
    const w = draft([ev({ id: 'a', date: day, start: 13, end: 16 }), ev({ id: 'b', date: day, title: 'Lift', start: 14, end: 17 })]);
    expect(rowOf(w, 'ava').days[0]!.hours).toBe(4);
    expect(rowOf(w, 'ava').flags.filter((f) => f.kind === 'day')).toEqual([]);
  });

  it('is each player’s own: two groups at the same time share nothing', () => {
    const w = draft([
      ev({ id: 'a', date: day, invitedList: true, people: ['ava'], start: 15, end: 17 }),
      ev({ id: 'b', date: day, invitedList: true, people: ['theo'], start: 16, end: 18 }),
    ]);
    expect([rowOf(w, 'ava').total, rowOf(w, 'theo').total]).toEqual([2, 2]);
    expect(w.lines.map((l) => l.sharedWith)).toEqual([null, null]);
  });

  it('leaves a figure the coach set as it was set', () => {
    const w = draftHours({
      days: WEEK,
      events: [first, ev({ id: 'b', date: day, title: 'Short game', start: 16, end: 18 })],
      people: PEOPLE,
      limits: D1,
      adjustments: { b: { counted: true, hours: 2, note: null } },
    });
    expect(rowOf(w, 'ava').days[0]!.hours).toBe(4);
    expect(w.lines[1]!.sharedWith).toBeNull();
  });

  it('says so in the export', () => {
    const csv = hoursCsv(draft([first, ev({ id: 'b', date: day, title: 'Short game', start: 16, end: 18 })]), null);
    expect(csv.rows[0]![6]).toBe('Practice (2); Short game (1, same time as Practice)');
  });
});

describe('limits', () => {
  it('Division I in the playing season: 4 a day, 20 a week, one day off, a competition day 3, the practice-round exception (17.1.7.1, 17.1.7.1.1, 17.1.7.3.2, 17.1.7.4)', () => {
    expect(D1).toMatchObject({
      segment: 'championship',
      segmentAssumed: true,
      day: 4,
      week: 20,
      daysOff: 1,
      competitionDay: 3,
      practiceRoundExempt: true,
      practiceRoundDay: 5,
      practiceRoundEve: 3,
      travelDayIsOff: true,
    });
    expect(D1.cites.map((c) => c.bylaw)).toEqual(['17.1.7.1', '17.1.7.1.1', '17.1.7.3.2', '17.1.7.3.2.1', '17.1.7.4', '17.1.7.4.1', '17.1.7.6']);
    expect(limitsLine(D1)).toBe('4 a day · 20 a week · 1 day off');
    // An autonomy conference's travel day is never the day off (17.1.7.7.1).
    expect(limitsFor(settings({ autonomy: true }), WEEK[0]!).travelDayIsOff).toBe(false);
  });

  it('reads the part of the season from the declared dates: spring is the championship segment, fall the nonchampionship, the rest outside', () => {
    const s = settings({ fall: { from: '2026-09-01', to: '2026-11-08' }, spring: { from: '2027-01-20', to: '2027-05-31' } });
    expect(segmentOf(s, '2026-10-05')).toEqual({ segment: 'nonchampionship', assumed: false });
    expect(segmentOf(s, '2027-03-01')).toEqual({ segment: 'championship', assumed: false });
    const outside = limitsFor(s, WEEK[0]!);
    expect(outside).toMatchObject({ segment: 'outside', day: null, week: 8, daysOff: 2, skillWeek: 4 });
    expect(outside.cites.map((c) => c.bylaw)).toEqual(['17.1.7.2', '17.1.7.5', '17.1.7.6']);
  });

  it('Division II: two days off in the fall (nonchampionship) segment, 8 a week outside, no 5-hour practice-round day', () => {
    const s = settings({ division: 'd2', fall: { from: '2026-09-01', to: '2026-11-30' } });
    expect(limitsFor(s, WEEK[0]!)).toMatchObject({ segment: 'nonchampionship', day: 4, week: 20, daysOff: 2, practiceRoundDay: null, practiceRoundEve: 3 });
    expect(limitsFor(s, '2026-12-07')).toMatchObject({ segment: 'outside', week: 8, daysOff: 2 });
    expect(limitsFor(settings({ division: 'd2' }), WEEK[0]!).bylaws).toMatchObject({ day: '17.1.6.1', dayOff: '17.1.6.5', afterCompetition: '17.1.6.4.2.2' });
  });

  it('Division III sets a day off and no hours; NAIA claims nothing; custom limits are the team’s own', () => {
    expect(limitsFor(settings({ division: 'd3' }), WEEK[0]!)).toMatchObject({ day: null, week: null, daysOff: 1, bylaws: { dayOff: '17.1.4.1' } });
    expect(limitsFor(settings({ division: 'naia' }), WEEK[0]!)).toMatchObject({ day: null, week: null, daysOff: 0, cites: [] });
    const c = limitsFor(settings({ division: 'custom', custom: { day: 3, week: 15, daysOff: 2 } }), WEEK[0]!);
    expect(c).toMatchObject({ day: 3, week: 15, daysOff: 2, source: 'Your limits' });
  });

  it('finds the civic engagement day and reads a division as Settings writes it', () => {
    expect(civicDayOf(2026)).toBe('2026-11-03');
    expect(civicDayOf(2027)).toBe('2027-11-02');
    expect(civicDayOf(2022)).toBe('2022-11-08');
    expect(['NCAA D1', 'Division II', 'div 3', 'NAIA', 'NJCAA', null].map(divisionFromText)).toEqual(['d1', 'd2', 'd3', 'naia', null, null]);
  });
});

describe('draftHours', () => {
  it('60180 counts each player’s practice, a day over 4 and a week over 20, and the day off', () => {
    const events = WEEK.slice(0, 6).map((d, i) => ev({ id: `p${i}`, date: d, start: 13, end: i === 1 ? 18 : 16.5 }));
    const w = draftHours({ days: WEEK, events, people: PEOPLE, limits: D1 });
    const ava = rowOf(w, 'ava');
    expect(ava.days.map((d) => d.hours)).toEqual([3.5, 5, 3.5, 3.5, 3.5, 3.5, 0]);
    expect(ava.total).toBe(22.5);
    expect(ava.off).toBe(1);
    expect(ava.flags.map((f) => [f.kind, f.text, f.bylaw])).toEqual([
      ['day', 'Tue, Nov 10: 5 hours, over the 4-hour day', '17.1.7.1'],
      ['week', '22.5 hours this week, over 20', '17.1.7.1'],
    ]);
    expect(w.flagged).toBe(2);
  });

  it('a practice round may pass 4 hours, but with other activity the day stays at 5 (DI 17.1.7.1.1)', () => {
    const round = ev({ id: 'q', type: 'qualifier', title: 'Qualifier R1', date: WEEK[2]!, start: 8, end: 13 });
    const lift = ev({ id: 'lift', type: 'meeting', title: 'Lift', date: WEEK[2]!, start: 15, end: 16, invitedList: true, people: ['ava'] });
    const w = draftHours({ days: WEEK, events: [round, lift], people: PEOPLE, limits: D1 });
    expect(rowOf(w, 'theo').flags).toEqual([]);
    expect(rowOf(w, 'ava').flags).toEqual([
      { kind: 'roundDay', date: WEEK[2], text: 'Wed, Nov 11: 6 hours with a practice round and other activity, over 5', bylaw: '17.1.7.1.1' },
    ]);
  });

  it('a tournament day counts 3 with what came before it, a practice round there the day before counts 3, and practice after the last round is flagged', () => {
    const t = { from: WEEK[4]!, to: WEEK[5]!, start: 8, end: 16 };
    const events = [
      ev({ id: 'eve', title: 'Practice round', date: WEEK[3]!, start: 9, end: 14.5 }),
      ev({ id: 't', type: 'tournament', title: 'Fall Invitational', date: WEEK[4]!, start: 8, end: 24, span: t, invitedList: true, people: ['ava', 'theo'] }),
      ev({ id: 't', type: 'tournament', title: 'Fall Invitational', date: WEEK[5]!, start: 0, end: 16, span: t, invitedList: true, people: ['ava', 'theo'] }),
      ev({ id: 'warm', title: 'Range warm-up', date: WEEK[5]!, start: 7, end: 7.75 }),
      ev({ id: 'late', title: 'Short game', date: WEEK[5]!, start: 17, end: 18 }),
    ];
    const w = draftHours({ days: WEEK, events, people: PEOPLE, limits: D1 });
    const ava = rowOf(w, 'ava');
    expect(ava.days.map((d) => d.hours)).toEqual([0, 0, 0, 3, 3, 4, 0]);
    expect(ava.days[5]!.items.map((i) => [i.eventId, i.rule])).toEqual([
      ['t', 'competition'],
      ['warm', 'absorbed'],
      ['late', 'length'],
    ]);
    expect(ava.flags.map((f) => [f.kind, f.text, f.bylaw])).toEqual([
      ['afterCompetition', 'Sat, Nov 14: Short game came after the tournament’s last round', '17.1.7.3.2.1'],
    ]);
    expect(w.lines.find((l) => l.eventId === 'eve')!.why).toBe('Practice round at the tournament site the day before: counts 3');
  });

  it('counts an event only for the players on it: invitees, less a decline or a no-show, plus anyone marked present', () => {
    const e = ev({ id: 'p', date: WEEK[0]!, invitedList: true, people: ['ava', 'theo'], rsvp: { theo: 'declined' } });
    expect(whoCounts(e, ['ava', 'theo', 'max'], undefined)).toEqual(['ava']);
    expect(whoCounts(e, ['ava', 'theo', 'max'], { ava: 'no_show', max: 'late' })).toEqual(['max']);
    // With no invitees a practice is the team’s; a meeting is the coach’s own, and a tournament asks who went.
    expect(whoCounts(ev({ id: 'x', date: WEEK[0]! }), ['ava', 'theo'], undefined)).toEqual(['ava', 'theo']);
    expect(whoCounts(ev({ id: 'm', type: 'meeting', date: WEEK[0]! }), ['ava', 'theo'], undefined)).toEqual([]);
    expect(whoCounts(ev({ id: 't', type: 'tournament', date: WEEK[0]! }), ['ava', 'theo'], undefined)).toEqual([]);
  });

  it('leaves out travel, cancelled and other events, says why, and lists a counted event with no times', () => {
    const events = [
      ev({ id: 'tr', type: 'travel', title: 'Bus to Pinehurst', date: WEEK[0]! }),
      ev({ id: 'c', date: WEEK[1]!, cancelled: true }),
      ev({ id: 'o', type: 'other', title: 'Team dinner', date: WEEK[2]! }),
      ev({ id: 'nt', title: 'Fitness', date: WEEK[3]!, allDay: true, start: null, end: null }),
    ];
    const w = draftHours({ days: WEEK, events, people: PEOPLE, limits: limitsFor(settings({ autonomy: true }), WEEK[0]!) });
    expect(w.lines.map((l) => [l.eventId, l.counted, l.why])).toEqual([
      ['tr', false, 'Travel isn’t countable'],
      ['c', false, 'Cancelled'],
      ['o', false, 'Not a practice, round or meeting'],
      ['nt', true, 'No times on the calendar, so no hours counted'],
    ]);
    expect(w.noTimes.map((l) => l.eventId)).toEqual(['nt']);
    const ava = rowOf(w, 'ava');
    // Autonomy: the travel day is not a day off; the day with untimed fitness isn't either.
    expect(ava.days.map((d) => d.off)).toEqual([false, true, true, false, true, true, true]);
    expect(ava.days[3]!.unknown).toBe(true);
  });

  it('a coach’s adjustment changes how an event counts, or stops it counting', () => {
    const events = [ev({ id: 'm', type: 'meeting', title: 'Academic check-in', date: WEEK[0]! }), ev({ id: 'p', date: WEEK[1]!, start: 13, end: 18 })];
    const w = draftHours({
      days: WEEK,
      events: events.map((e) => (e.id === 'm' ? { ...e, invitedList: true, people: ['ava'] } : e)),
      people: PEOPLE,
      limits: D1,
      adjustments: { m: { counted: false, hours: null, note: 'Academic, not countable' }, p: { counted: true, hours: 3.5, note: null } },
    });
    expect(w.lines.map((l) => [l.eventId, l.counted, l.hours, l.why])).toEqual([
      ['m', false, null, 'Doesn’t count: Academic, not countable'],
      ['p', true, 3.5, 'Counts 3.5 (your change)'],
    ]);
    expect(rowOf(w, 'ava').total).toBe(3.5);
    expect(rowOf(w, 'ava').flags).toEqual([]);
  });

  it('flags activity on the civic engagement day, and too few days off', () => {
    const week = hoursWeek('2026-11-03', 1);
    const events = week.map((d, i) => ev({ id: `p${i}`, date: d, start: 14, end: 15 }));
    const w = draftHours({ days: week, events, people: PEOPLE.slice(0, 1), limits: limitsFor(settings(), week[0]!) });
    expect(rowOf(w, 'ava').flags.map((f) => [f.kind, f.text, f.bylaw])).toEqual([
      ['civic', 'Tue, Nov 3: activity on the civic engagement day, which is a required day off', '17.1.7.6'],
      ['dayOff', 'No day off this week', '17.1.7.4'],
    ]);
  });
});

/**
 * The shapes a real team's calendar takes: Guilford College men's golf (NCAA Division III), staging's copy of production,
 * read 15 Nov 2026 (titles, types and times as saved; players anonymised). Practice is saved all day, a day off is an "OFF"
 * entry (sometimes typed as practice), "OYO" is practice on your own, and a B-team tournament is saved with nobody on it.
 */
describe('a real team’s calendar (Guilford College, fall 2026)', () => {
  const roster = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}`, year: null }));
  const all = roster.map((p) => p.id);
  const allDay = (id: string, type: ChHoursEventIn['type'], title: string, date: string, span: ChHoursEventIn['span'] = null) =>
    ev({ id, type, title, date, allDay: true, start: null, end: null, invitedList: true, people: all, span });
  const D3 = limitsFor(settings({ division: divisionFromText('D3')! }), '2026-10-05');

  it('Oct 5 – 11: practice, an "OFF" saved as practice, "OYO" before travel, then a four-day tournament', () => {
    const days = hoursWeek('2026-10-05', 1);
    const laurel = { from: '2026-10-09', to: '2026-10-12' };
    const events = [
      allDay('bp', 'practice', 'Practice @ Bryan Park', '2026-10-05'),
      allDay('car', 'practice', 'Practice @ Cardinal', '2026-10-06'),
      allDay('off', 'practice', 'OFF', '2026-10-07'),
      allDay('oyo', 'practice', 'OYO for Laurel Travel', '2026-10-08'),
      ...['2026-10-09', '2026-10-10', '2026-10-11', '2026-10-12'].map((d) => allDay('lv', 'tournament', 'Laurel Valley', d, laurel)),
    ];
    const w = draftHours({ days, events, people: roster, limits: D3 });
    expect(w.lines.map((l) => [l.date, l.title, l.counted, l.why])).toEqual([
      ['2026-10-05', 'Practice @ Bryan Park', true, 'No times on the calendar, so no hours counted'],
      ['2026-10-06', 'Practice @ Cardinal', true, 'No times on the calendar, so no hours counted'],
      ['2026-10-07', 'OFF', false, 'A day off on the calendar'],
      ['2026-10-08', 'OYO for Laurel Travel', false, 'On your own: voluntary, so not countable'],
      ['2026-10-09', 'Laurel Valley', true, 'Competition day: counts 3'],
      ['2026-10-10', 'Laurel Valley', true, 'Competition day: counts 3'],
      ['2026-10-11', 'Laurel Valley', true, 'Competition day: counts 3'],
    ]);
    const p1 = w.rows[0]!;
    expect(p1.days.map((d) => d.off)).toEqual([false, false, true, true, false, false, false]);
    // Division III: a day off a week, no hours; the untimed practices can't be summed, and say so.
    expect(p1.flags).toEqual([]);
    expect(w.noTimes.map((l) => l.eventId)).toEqual(['bp', 'car']);
    // With the team's standard for an untimed practice (3 hours), the week sums.
    const std = draftHours({ days, events, people: roster, limits: D3, untimedHours: 3 });
    expect(std.rows[0]!.total).toBe(15);
    expect(std.lines[0]!.why).toBe('No times: counts your 3-hour standard');
  });

  it('a B-team tournament saved with nobody on it counts for no one until the coach says who went', () => {
    const days = hoursWeek('2026-09-14', 1);
    const b = ev({
      id: 'b',
      type: 'tournament',
      title: 'B Team (Pinehurst)',
      date: '2026-09-19',
      allDay: true,
      start: null,
      end: null,
      span: { from: '2026-09-19', to: '2026-09-21' },
    });
    const w = draftHours({ days, events: [b, allDay('oyo', 'other', 'OYO “B Team” - Other guys OFF', '2026-09-18')], people: roster, limits: D3, marks: {} });
    expect(w.lines.map((l) => [l.title, l.counted, l.why])).toEqual([
      ['OYO “B Team” - Other guys OFF', false, 'On your own: voluntary, so not countable'],
      ['B Team (Pinehurst)', false, 'No players on it: invite the players who went, or mark them on the event'],
    ]);
    const marked = draftHours({ days, events: [b], people: roster, limits: D3, marks: { b: { p3: 'present', p4: 'present' } } });
    expect(marked.rows.filter((r) => r.days[5]!.competition).map((r) => r.id)).toEqual(['p3', 'p4']);
  });
});

describe('a player’s own week: the listed hours are the total (CAL-C19)', () => {
  const mine = (events: ChHoursEventIn[], marks = {}) => draftHours({ days: WEEK, events, people: PEOPLE.slice(0, 1), limits: D1, marks, viewer: 'player' });
  const listed = (w: ReturnType<typeof draftHours>) => w.lines.reduce((s, l) => s + (l.counted ? (l.hours ?? 0) : 0), 0);

  it('an event they are not on has no hours and says so, never the coach’s words', () => {
    const w = mine([
      ev({ id: 'a', date: WEEK[0]!, start: 14, end: 16 }),
      ev({ id: 'b', date: WEEK[1]!, title: 'Second group', invitedList: true, people: [] }),
      ev({ id: 'c', date: WEEK[2]!, title: 'Away event', type: 'tournament', allDay: true, start: null, end: null }),
    ]);
    expect(w.lines.map((l) => [l.eventId, l.counted, l.hours, l.why])).toEqual([
      ['a', true, 2, 'Counts what it ran'],
      ['b', false, null, 'Not on your list'],
      ['c', false, null, 'Not on your list'],
    ]);
    expect(listed(w)).toBe(rowOf(w, 'ava').total);
  });

  it('says why one they were invited to doesn’t count', () => {
    const w = mine([ev({ id: 'a', date: WEEK[0]!, rsvp: { ava: 'declined' } }), ev({ id: 'b', date: WEEK[1]! })], { b: { ava: 'no_show' } });
    expect(w.lines.map((l) => l.why)).toEqual(['You declined', 'You were marked absent']);
    expect(listed(w)).toBe(0);
  });

  it('counts shared time and a competition day’s events once, as the total does', () => {
    const w = mine([
      ev({ id: 'a', date: WEEK[0]!, start: 14, end: 16 }),
      ev({ id: 'b', date: WEEK[0]!, title: 'Short game', start: 15, end: 17 }),
      ev({ id: 't', date: WEEK[4]!, title: 'Invitational', type: 'tournament', start: 9, end: 15, invitedList: true, people: ['ava'] }),
      ev({ id: 'w', date: WEEK[4]!, title: 'Warm up', start: 8, end: 9 }),
    ]);
    expect(w.lines.map((l) => [l.eventId, l.hours])).toEqual([
      ['a', 2],
      ['b', 1],
      ['w', 0],
      ['t', 3],
    ]);
    expect(w.lines[2]!.why).toBe('Part of the competition day');
    expect(listed(w)).toBe(rowOf(w, 'ava').total);
  });
});

describe('Division III’s day off is the whole team’s (CAL-C21)', () => {
  const D3 = limitsFor(settings({ division: 'd3' }), WEEK[0]!);
  const only = (id: string, date: string, who: string) => ev({ id, date, invitedList: true, people: [who] });
  // Ava is off Monday, Theo Tuesday; everyone practices the other five days.
  const split = [only('m', WEEK[0]!, 'theo'), only('t', WEEK[1]!, 'ava'), ...WEEK.slice(2).map((d, i) => ev({ id: `p${i}`, date: d }))];

  it('a week that splits the day off between players is one team warning, not one a player', () => {
    const w = draftHours({ days: WEEK, events: split, people: PEOPLE, limits: D3 });
    expect(w.teamFlags.map((f) => [f.kind, f.text, f.bylaw])).toEqual([['dayOff', 'No day off for the whole team this week', '17.1.4.1']]);
    expect(w.rows.flatMap((r) => r.flags)).toEqual([]);
    const csv = hoursCsv(w, null).rows;
    expect(csv[csv.length - 1]).toEqual([WEEK[0], 'Whole team', null, null, 'Week', null, null, 0, 'No day off for the whole team this week']);
  });

  it('one day nobody was on is the day off; Division I still reads each player', () => {
    expect(draftHours({ days: WEEK, events: split.slice(1, -1), people: PEOPLE, limits: D3 }).teamFlags).toEqual([]);
    const d1 = draftHours({ days: WEEK, events: split, people: PEOPLE, limits: D1 });
    expect(d1.teamFlags).toEqual([]);
  });

  it('a player’s own page can’t see the team, so it reads their week', () => {
    const own = WEEK.map((d, i) => ev({ id: `p${i}`, date: d }));
    const w = draftHours({ days: WEEK, events: own, people: PEOPLE.slice(0, 1), limits: D3, viewer: 'player' });
    expect(w.teamFlags).toEqual([]);
    expect(rowOf(w, 'ava').flags.map((f) => f.text)).toEqual(['No day off this week']);
  });
});

describe('week and export', () => {
  it('the export says what is wrong with an event it couldn’t count, in the page’s own words', () => {
    const [d0, d1, d2, d3] = WEEK as [string, string, string, string];
    const events = [
      ev({ id: 'n', date: d0, title: 'Fitness', allDay: true, start: null, end: null }),
      ev({ id: 'l', date: d1, title: 'Retreat', start: 7, end: 20 }),
      ev({ id: 'b', date: d2, title: 'Range', start: 16, end: 15 }),
      ev({ id: 'x', date: d3, title: 'Fitness', allDay: true, start: null, end: null }),
      ev({ id: 'y', date: d3, title: 'Retreat', start: 7, end: 20 }),
    ];
    const { rows } = hoursCsv(draftHours({ days: WEEK, events, people: PEOPLE.slice(0, 1), limits: D1 }), null);
    expect(rows.slice(0, 4).map((r) => [r[6], r[8]])).toEqual([
      ['Fitness (has no times)', 'Fitness has no times, so its hours aren’t counted'],
      ['Retreat (runs 12 hours or more)', 'Retreat runs 12 hours or more, so its hours aren’t counted'],
      ['Range (ends before it starts)', 'Range ends before it starts, so its hours aren’t counted'],
      [
        expect.stringMatching(/Fitness \(has no times\)/),
        expect.stringMatching(/^(?=.*Fitness has no times, so)(?=.*Retreat runs 12 hours or more, so).*$/),
      ],
    ]);
  });

  it('builds the team’s week from its first day and titles it', () => {
    expect(hoursWeek('2026-11-15', 1)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']);
    expect(hoursWeek('2026-11-15', 0)[0]).toBe('2026-11-15');
    expect(weekTitle(hoursWeek('2026-11-01', 1), '2026-11-11')).toBe('Week of Mon Oct 26 to Sun Nov 1');
  });

  it('writes one row a player a day, then the week, with bare numbers and the warnings in words', () => {
    const events = [ev({ id: 'p', title: 'Practice', date: WEEK[1]!, start: 13, end: 18 })];
    const f = hoursCsv(draftHours({ days: WEEK, events, people: PEOPLE.slice(0, 1), limits: D1 }), 'Demo University');
    expect(f.name).toBe('demo-university-practice-hours-2026-11-09.csv');
    expect(f.head).toEqual(['Week of', 'Player', 'Class', 'Date', 'Day', 'Hours', 'What counted', 'Day off', 'Warnings']);
    expect(f.rows).toHaveLength(8);
    expect(f.rows[1]).toEqual(['2026-11-09', 'Ava Lindqvist', 'Jr', '2026-11-10', 'Tue', 5, 'Practice (5)', false, 'Tue, Nov 10: 5 hours, over the 4-hour day']);
    expect(f.rows[7]).toEqual(['2026-11-09', 'Ava Lindqvist', 'Jr', null, 'Week', 5, null, 6, null]);
  });
});

describe('the week’s title says which days, and the year when it isn’t this one (CAL-C55)', () => {
  it('names the first and last day', () => expect(weekTitle(hoursWeek('2026-12-23', 1), '2026-12-23')).toBe('Week of Mon Dec 21 to Sun Dec 27'));
  it('adds the year for a week last year', () => expect(weekTitle(hoursWeek('2025-12-23', 1), '2026-12-23')).toBe('Week of Mon Dec 22 to Sun Dec 28, 2025'));
  it('puts the year on the side that is not this year', () => {
    expect(weekTitle(hoursWeek('2026-12-30', 1), '2026-12-30')).toBe('Week of Mon Dec 28 to Sun Jan 3, 2027');
    expect(weekTitle(hoursWeek('2026-12-30', 1), '2027-01-02')).toBe('Week of Mon Dec 28, 2026 to Sun Jan 3');
  });
});

describe('what is done and what is still planned (CAL-C54)', () => {
  const at = (day: number, start: number, end: number, over: Partial<ChHoursEventIn> = {}) => ev({ id: `d${day}-${start}`, date: WEEK[day]!, start, end, ...over });
  const week = (events: ChHoursEventIn[], now?: { date: string; hour: number }) => rowOf(draftHours({ days: WEEK, events, people: PEOPLE, limits: D1, ...(now && { now }) }), 'ava');
  const plan = [at(0, 8, 12), at(1, 8, 12), at(2, 14, 18), at(3, 14, 18), at(4, 14, 16)];

  it('splits a week of 8 done and 10 planned on Tuesday evening', () => {
    const r = week(plan, { date: WEEK[1]!, hour: 19 });
    expect([r.total, r.done]).toEqual([18, 8]);
    expect(r.flags.filter((f) => f.kind === 'week')).toEqual([]);
  });

  it('counts today’s event as done once it has ended', () => {
    expect(week(plan, { date: WEEK[1]!, hour: 11 }).done).toBe(4);
    expect(week(plan, { date: WEEK[1]!, hour: 12 }).done).toBe(8);
  });

  it('warns while there is time to change the plan, and says how it gets there', () => {
    const over = [...plan, at(5, 9, 13)];
    const text = (now: { date: string; hour: number }) => week(over, now).flags.find((f) => f.kind === 'week')?.text;
    expect(text({ date: WEEK[1]!, hour: 19 })).toBe('8 hours done and 14 planned will reach 22 this week, over 20');
    expect(text({ date: '2026-11-01', hour: 9 })).toBe('22 hours planned this week, over 20');
    expect(text({ date: '2026-11-20', hour: 9 })).toBe('22 hours this week, over 20');
  });

  it('writes the split on the export’s week row', () => {
    const w = draftHours({ days: WEEK, events: plan, people: PEOPLE, limits: D1, now: { date: WEEK[1]!, hour: 19 } });
    expect(hoursCsv(w, 'Demo').rows.find((r) => r[4] === 'Week')![6]).toBe('8 done, 10 planned');
  });
});

describe('season dates suggested from the tournaments (CAL-C53)', () => {
  it('runs each season from the week of its first tournament to the last day of its last', () =>
    expect(suggestSeasons([{ from: '2027-04-10', to: '2027-04-12' }, { from: '2026-09-12', to: '2026-09-13' }, { from: '2026-10-26', to: '2026-10-27' }, { from: '2027-02-15', to: '2027-02-16' }], 1)).toEqual({
      fall: { from: '2026-09-07', to: '2026-10-27' },
      spring: { from: '2027-02-15', to: '2027-04-12' },
    }));
  it('suggests nothing with no tournaments', () => expect(suggestSeasons([], 1)).toBeNull());
  it('leaves out a season with none', () => expect(suggestSeasons([{ from: '2026-09-12', to: '2026-09-13' }], 1)).toEqual({ fall: { from: '2026-09-07', to: '2026-09-13' }, spring: null }));
});

describe('an event with no end time (CAL-C56)', () => {
  it('counts no hours, and says it has no end rather than no times', () => {
    const wk = draftHours({ days: WEEK, events: [ev({ id: 'open', date: WEEK[1]!, title: 'Range work', start: 14, end: null })], people: PEOPLE, limits: D1 });
    expect(wk.rows[0]!.days[1]!.items[0]!.hours).toBeNull();
    expect(wk.lines[0]!.why).toBe('No end time on the calendar, so no hours counted');
  });
});
