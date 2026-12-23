import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));

import { formatHcp, formatSigned, formatToPar, formatFixed, initials, MINUS, NO_DATA } from '../lib/format';
import { classYearLabel, formStatus } from '../data/home';
import { friendlyReason } from '../lib/use-action';
import { activeNavItem, isRebuilt, rebuiltHref } from '../shell/nav';

describe('format', () => {
  it('writes to-par with E, a true minus and a dash for no data', () => {
    expect(formatToPar(0)).toBe('E');
    expect(formatToPar(3)).toBe('+3');
    expect(formatToPar(-2)).toBe(`${MINUS}2`);
    expect(formatToPar(-0.44, 1)).toBe(`${MINUS}0.4`);
    expect(formatToPar(0.04, 1)).toBe('E');
    expect(formatToPar(null)).toBe(NO_DATA);
  });
  it('keeps null, zero and signed values distinct', () => {
    expect(formatSigned(null)).toBe(NO_DATA);
    expect(formatSigned(0)).toBe('0.0');
    expect(formatSigned(1.84)).toBe('+1.8');
    expect(formatSigned(-0.9)).toBe(`${MINUS}0.9`);
    expect(formatFixed(undefined)).toBe(NO_DATA);
  });
  it('makes monograms', () => {
    expect(initials('Theo Marchetti')).toBe('TM');
    expect(initials('Priya van der Natarajan')).toBe('PN');
    expect(initials('Cher')).toBe('C');
  });
});

describe('home logic', () => {
  const oct = new Date('2026-10-14T12:00:00Z');
  it('labels class years against the academic year in progress', () => {
    expect(classYearLabel(2027, oct)).toBe('Senior');
    expect(classYearLabel(2030, oct)).toBe('Freshman');
    expect(classYearLabel(2032, oct)).toBe('Class of 2032');
    expect(classYearLabel(null, oct)).toBeNull();
  });
  it('turns the class year with the season, on 1 August in the team’s zone, not the server’s UTC month (owner decision 9)', () => {
    // 11 PM on 31 July in New York is already 1 August in UTC: the class of 2027 are still juniors there.
    const lateJuly = new Date('2026-08-01T03:00:00Z');
    expect(classYearLabel(2027, lateJuly, 'America/New_York')).toBe('Junior');
    expect(classYearLabel(2027, lateJuly, 'UTC')).toBe('Senior');
    // With no zone given, the product default's (New York), never UTC's.
    expect(classYearLabel(2027, lateJuly)).toBe('Junior');
    // A Pacific team turns three hours later.
    expect(classYearLabel(2027, new Date('2026-08-01T06:00:00Z'), 'America/Los_Angeles')).toBe('Junior');
    expect(classYearLabel(2027, new Date('2026-08-01T07:00:00Z'), 'America/Los_Angeles')).toBe('Senior');
  });
  it('reads form from the newer half against the older half, a change only past its standard error (stats visuals Q4)', () => {
    expect(formStatus([72, 73])).toBe('early');
    // Three scores a half on the pooled 3.6 a round: a standard error of about 2.9 strokes, and a change is called past two of them
    // (stats and charts audit 2026-11-15, CH-05), about 5.9 strokes.
    expect(formStatus([80, 80, 79, 73, 72, 72])).toBe('improving');
    expect(formStatus([72, 72, 72, 74, 78, 78, 79])).toBe('slipping');
    // Down 5.3, under two errors: no clear change yet (it was "improving" at one).
    expect(formStatus([78, 78, 77, 73, 72, 72])).toBe('steady');
    expect(formStatus([72, 72, 71, 72, 71, 71, 72])).toBe('steady');
    // Down 2.3 a round was "improving" on the old half-stroke threshold; inside its standard error it is no clear change.
    expect(formStatus([75, 75, 74, 73, 72, 72])).toBe('steady');
    expect(formStatus([72, 72, 73, 74, 75, 74, 75])).toBe('steady');
  });
});

describe('user-facing errors', () => {
  it('passes short readable reasons and hides technical ones', () => {
    expect(friendlyReason('That player already left the team')).toBe('That player already left the team.');
    expect(friendlyReason('duplicate key value violates unique constraint "x"')).toBeNull();
    expect(friendlyReason('PGRST116: JSON object requested')).toBeNull();
    expect(friendlyReason('Not authenticated')).toMatch(/Sign in again/);
    expect(friendlyReason(undefined)).toBeNull();
  });
});

describe('nav', () => {
  it('picks the most specific item and gates unbuilt links', () => {
    expect(activeNavItem('/golf/dashboard')?.id).toBe('home');
    expect(activeNavItem('/golf/dashboard/roster/abc')?.id).toBe('roster');
    expect(isRebuilt('/golf/dashboard/')).toBe(true);
    expect(rebuiltHref('/golf/dashboard/stats?player=1')).toBe('/golf/dashboard/stats?player=1');
    expect(rebuiltHref('/golf/dashboard/documents')).toBeNull();
    // Players have their own Home (PlayerHome) and share Stats; their Roster is the coach's, read-only (owner 2026-10-01).
    expect(isRebuilt('/golf/dashboard', 'player')).toBe(true);
    expect(isRebuilt('/golf/dashboard/roster', 'player')).toBe(true);
    expect(activeNavItem('/golf/dashboard/roster', 'player')?.label).toBe('Roster');
    expect(isRebuilt('/golf/dashboard/stats', 'player')).toBe(true);
    expect(isRebuilt('/golf/dashboard/calendar', 'player')).toBe(true);
    expect(isRebuilt('/golf/dashboard/messages', 'player')).toBe(true);
    expect(isRebuilt('/golf/dashboard/lineups', 'player')).toBe(false);
    expect(activeNavItem('/golf/dashboard/stats', 'player')?.label).toBe('My stats');
    // The old Team stats address is not a screen: next.config.mjs sends both roles to /stats before the frame sees it.
    expect(isRebuilt('/golf/dashboard/stats/team')).toBe(false);
    expect(isRebuilt('/golf/dashboard/stats/team', 'player')).toBe(false);
  });
});

import { attentionFor } from '../data/roster';
import { summarizePlayer, type ChRound } from '../data/season';

const round = (id: string, date: string, score: number, extra: Partial<ChRound> = {}): ChRound => ({
  id, player_id: 'p', course_name: 'Finley GC', tees_played: null, round_date: date, round_type: null,
  total_score: score, score_to_par: score - 72, front_nine: null, back_nine: null, holes_played: 18,
  total_putts: 30, total_gir: 10, total_gir_possible: 18, total_fairways_hit: 7, total_fairways: 14,
  strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null,
  strokes_gained_around_green: null, strokes_gained_putting: null, ...extra,
});

describe('roster attention', () => {
  const now = new Date('2026-10-14T12:00:00Z');
  // Coach audit 13 Nov 2026 (§8 #6): Home flags a quiet player whether or not the team is posting, and Roster now agrees.
  it('flags a quiet player, as Home does', () => {
    const s = summarizePlayer([round('a', '2026-10-01', 74), round('b', '2026-09-28', 75)]);
    expect(attentionFor(s, now)).toEqual({ tone: 'warning', text: 'No scoring round in 13 days' });
  });
  it('flags scoring that is clearly worse: past two standard errors of the change (CH-05)', () => {
    const s = summarizePlayer(['80', '79', '79', '73', '72', '72'].map((x, i) => round(`r${i}`, `2026-10-1${3 - Math.min(i, 3)}`, Number(x))));
    expect(attentionFor(s, now)?.text).toMatch(/^Scoring \d+\.\d worse$/);
    // Up 3.3 a round on six scores is inside two errors (about 5.9): no flag.
    const t = summarizePlayer(['76', '76', '75', '73', '72', '72'].map((x, i) => round(`r${i}`, `2026-10-1${3 - Math.min(i, 3)}`, Number(x))));
    expect(attentionFor(t, now)).toBeNull();
  });
  it('praises four straight rounds under a player’s average', () => {
    const scores = [70, 71, 70, 71, 76, 77, 76, 77];
    const s = summarizePlayer(scores.map((x, i) => round(`r${i}`, `2026-10-${String(13 - i).padStart(2, '0')}`, x)));
    expect(attentionFor(s, now)).toEqual({ tone: 'gain', text: '4 rounds under average' });
  });
  it('keeps strokes gained null below three rounds with SG', () => {
    const s = summarizePlayer([round('a', '2026-10-01', 72, { strokes_gained_total: 1 }), round('b', '2026-09-30', 72, { strokes_gained_total: 2 })]);
    expect(s.sgPerRound).toBeNull();
    expect(s.sgRounds).toBe(2);
  });
});

describe('stats windows', async () => {
  const { parseWindow, roundsInFilter, previousInFilter, rate, tourForGender, weekOf } = await import('../data/stats-common');
  const { filterFor } = await import('../data/stats-filter');
  const { seasonStartDate } = await import('../data/season');
  // Dated the first day of the current season, so the rounds are in every window whatever day the test runs.
  const round = (i: number, type = 'practice', holes = 18) =>
    ({ id: `r${i}`, player_id: 'p', round_date: seasonStartDate(), round_type: type, holes_played: holes, total_score: 73, score_to_par: 1 }) as never;
  const roundsInWindow = (rs: never[], w: 'last10' | 'season' | 'qualifiers') => roundsInFilter(rs, filterFor(w));
  const previousWindow = (rs: never[], w: 'last10' | 'season' | 'qualifiers') => previousInFilter(rs, filterFor(w));

  it('defaults an unknown window to the last 10', () => {
    expect(parseWindow(undefined)).toBe('last10');
    expect(parseWindow('nonsense')).toBe('last10');
    expect(parseWindow('qualifiers')).toBe('qualifiers');
  });

  it('keeps 18-hole rounds and reads both qualifier spellings', () => {
    const rounds = [round(1, 'Qualifier'), round(2, 'qualifying'), round(3), round(4, 'qualifier', 9)];
    expect(roundsInWindow(rounds, 'qualifiers').map((r: { id: string }) => r.id)).toEqual(['r1', 'r2']);
    expect(roundsInWindow(Array.from({ length: 14 }, (_, i) => round(i)), 'last10')).toHaveLength(10);
  });

  it('has a previous window only for the last 10, and only with 3 or more rounds', () => {
    expect(previousWindow(Array.from({ length: 12 }, (_, i) => round(i)), 'last10')).toBeNull();
    expect(previousWindow(Array.from({ length: 13 }, (_, i) => round(i)), 'last10')).toHaveLength(3);
    expect(previousWindow(Array.from({ length: 30 }, (_, i) => round(i)), 'season')).toBeNull();
  });

  it('weights rates by attempts, never by averaging percentages', () => {
    const rows = [
      { greens_hit: 1, greens_total: 2 },
      { greens_hit: 9, greens_total: 18 },
      { greens_hit: null, greens_total: 18 },
    ] as never[];
    expect(rate(rows, 'greens_hit' as never, 'greens_total' as never)).toBe(50);
    expect(rate([], 'greens_hit' as never, 'greens_total' as never)).toBeNull();
  });

  it('benchmarks a women’s team against the LPGA and weeks start Monday', () => {
    expect(tourForGender('womens')).toBe('lpga');
    expect(tourForGender(null)).toBe('pga');
    expect(weekOf('2026-09-27')).toBe('2026-09-21');
    expect(weekOf('2026-09-21')).toBe('2026-09-21');
  });
});

describe('calendar model', async () => {
  const M = await import('../screens/calendar/model');
  const ev = (id: string, start: number, end: number, extra: Partial<import('../screens/calendar/model').ChCalEvent> = {}) =>
    ({ id, type: 'practice', title: id, date: '2026-10-14', start, end, allDay: false, location: null, notes: null, recurring: null, people: [], rsvp: {}, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: '2026-10-14T12:00:00Z', span: null, ...extra }) as import('../screens/calendar/model').ChCalEvent;

  it('builds weeks from Sunday and whole-week month grids', () => {
    expect(M.weekDates('2026-10-14')[0]).toBe('2026-10-11');
    const cells = M.monthCells('2026-10-14');
    expect(cells.length % 7).toBe(0);
    expect(cells[0]).toEqual({ date: '2026-09-27', out: true });
    expect(cells.filter((c) => !c.out)).toHaveLength(31);
    expect(M.addDays('2026-10-31', 1)).toBe('2026-11-01');
  });

  it('writes times the way a coach says them', () => {
    expect(M.fmtHour(14.5)).toBe('2:30 PM');
    expect(M.rangeLabel({ allDay: false, start: 15.5, end: 17 })).toBe('3:30 – 5:00 PM');
    expect(M.rangeLabel({ allDay: false, start: 11, end: 13 })).toBe('11:00 AM – 1:00 PM');
    expect(M.viewTitle('week', '2026-10-14')).toEqual({ main: 'Oct 11 – 17', year: '2026' });
    expect(M.viewTitle('week', '2026-09-30').main).toBe('Sep 27 – Oct 3');
  });

  it('splits overlapping events into lanes per cluster', () => {
    const out = M.layoutLanes([ev('a', 15.5, 17), ev('b', 16.75, 17.5), ev('c', 17.5, 18)]);
    const by = Object.fromEntries(out.map((l) => [l.e.id, l]));
    expect(by.a).toMatchObject({ lane: 0, lanes: 2 });
    expect(by.b).toMatchObject({ lane: 1, lanes: 2 });
    expect(by.c).toMatchObject({ lane: 0, lanes: 1 });
  });

  it('finds a class overlap once, on the team event, and skips declined players', () => {
    const events = [
      ev('lab', 15, 16.25, { type: 'class', owner: 'eli' }),
      ev('prep', 15.5, 17.5, { people: ['eli', 'ava'] }),
      ev('late', 16, 17, { people: ['ava'], rsvp: { ava: 'declined' } }),
    ];
    const found = M.findOverlaps(events);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ eventId: 'prep', withId: 'lab', who: 'eli', from: 15.5, to: 16.25 });
  });

  it('finds a class that starts after the team event too, still on the team event (wave 7: a 3:30 practice over a 4:00 class)', () => {
    const found = M.findOverlaps([ev('prep', 15.5, 17.5, { people: ['jonah'] }), ev('econ', 16, 17, { type: 'class', owner: 'jonah' })]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ eventId: 'prep', withId: 'econ', who: 'jonah', from: 16, to: 17 });
  });

  it('offers open times that avoid everyone’s busy blocks', () => {
    const events = [ev('lab', 7, 16.25, { type: 'class', owner: 'eli' })];
    const open = M.openTimes(events, ['eli'], '2026-10-14', 1, undefined, 15.5);
    expect(open[0]).toEqual([16.25, 17.25]);
    expect(open.every(([s]) => s >= 16.25)).toBe(true);
    // Closest to the current start first, then shown in time order.
    const later = M.openTimes([ev('mid', 12, 13, { type: 'class', owner: 'eli' })], ['eli'], '2026-10-14', 1, undefined, 12);
    expect(later).toHaveLength(3);
    expect(later.every(([s, e]) => e <= 12 || s >= 13)).toBe(true);
    expect(later.some(([s]) => s === 13)).toBe(true);
  });
});

describe('messages model', async () => {
  const M = await import('../screens/messages/model');
  const TZ = 'America/New_York';
  const NOW = '2026-10-14T18:40:00Z';
  const m = (id: string, senderId: string, at: string) => ({ id, senderId, text: id, at, mine: senderId === 'me', seen: false, failed: null, edited: false, deleted: false, hasAttachments: false });

  it('labels rail times by distance from today, in the team zone', () => {
    expect(M.railTime('2026-10-14T18:31:00Z', NOW, TZ)).toBe('2:31 PM');
    expect(M.railTime('2026-10-13T20:10:00Z', NOW, TZ)).toBe('Yesterday');
    expect(M.railTime('2026-10-11T21:02:00Z', NOW, TZ)).toBe('Sun');
    expect(M.railTime('2026-10-01T12:00:00Z', NOW, TZ)).toBe('Oct 1');
    // 11:30 PM Eastern on the 13th is already the 14th in UTC: still yesterday for the team.
    expect(M.railTime('2026-10-14T03:30:00Z', NOW, TZ)).toBe('Yesterday');
    expect(M.railTime(null, NOW, TZ)).toBe('');
  });

  it('sorts conversations into today, this week and earlier', () => {
    expect(M.sectionOf('2026-10-14T13:00:00Z', NOW, TZ)).toBe('today');
    expect(M.sectionOf('2026-10-09T13:00:00Z', NOW, TZ)).toBe('week');
    expect(M.sectionOf('2026-10-02T13:00:00Z', NOW, TZ)).toBe('earlier');
  });

  // MSG-205 (Messages v2): a run is one sender on one day, with no five-minute rule, and a poll is never part of a run.
  it('groups a sender’s run on one day (no gap rule), breaks it at a poll, and puts day separators between days', () => {
    const items = M.threadItems(
      [m('a', 'dan', '2026-10-13T22:20:00Z'), m('b', 'dan', '2026-10-13T22:22:00Z'), m('c', 'dan', '2026-10-13T22:40:00Z'), m('d', 'me', '2026-10-14T17:52:00Z')],
      NOW,
      TZ,
    );
    expect(items.map((i) => (i.kind === 'day' ? i.label : `${i.m.id}${i.first ? 'F' : ''}${i.last ? 'L' : ''}`))).toEqual(['Yesterday', 'aF', 'b', 'cL', 'Today', 'dFL']);
    const poll = { ...m('p', 'dan', '2026-10-13T22:21:00Z'), poll: {} as never };
    const withPoll = M.threadItems([m('a', 'dan', '2026-10-13T22:20:00Z'), poll, m('c', 'dan', '2026-10-13T22:22:00Z')], NOW, TZ);
    expect(withPoll.map((i) => (i.kind === 'day' ? i.label : `${i.m.id}${i.first ? 'F' : ''}${i.last ? 'L' : ''}`))).toEqual(['Yesterday', 'aFL', 'pFL', 'cFL']);
  });

  it('filters by unread, groups and search across title and preview', () => {
    const c = (id: string, extra: object) => ({ id, group: false, title: id, subtitle: '', memberIds: [], memberCount: 2, unread: 0, lastAt: null, lastSenderId: null, lastText: '', creatorId: null, ...extra });
    const list = [c('Varsity team', { group: true, unread: 3 }), c('Jonah Okafor', { lastText: 'Can we push to 5?' }), c('Dan', {})];
    expect(M.filterConvs(list, 'unread', '').map((x) => x.id)).toEqual(['Varsity team']);
    expect(M.filterConvs(list, 'groups', '').map((x) => x.id)).toEqual(['Varsity team']);
    expect(M.filterConvs(list, 'all', 'push').map((x) => x.id)).toEqual(['Jonah Okafor']);
  });
});

describe('busy time expansion', async () => {
  const M = await import('../screens/calendar/model');
  it('spans one-off blocks day by day inside the window', () => {
    expect(M.expandBusyDates({ start_date: '2026-10-13', end_date: '2026-10-15' }, null, '2026-10-14', '2026-10-31')).toEqual(['2026-10-14', '2026-10-15']);
  });
  it('repeats weekly on the start weekday until UNTIL', () => {
    expect(M.expandBusyDates({ start_date: '2026-10-12', end_date: '2026-10-12' }, { frequency: 'weekly', until: '2026-10-26' }, '2026-10-01', '2026-11-30')).toEqual(['2026-10-12', '2026-10-19', '2026-10-26']);
  });
  it('honours BYDAY and COUNT', () => {
    expect(M.expandBusyDates({ start_date: '2026-10-12', end_date: '2026-10-12' }, { frequency: 'weekly', weekdays: [1, 3], count: 3 }, '2026-10-01', '2026-11-30')).toEqual(['2026-10-12', '2026-10-14', '2026-10-19']);
  });
});

import * as H from '../screens/home/model';
import { ago } from '../shell/Bell';

describe('home model', () => {
  const names = new Map([
    ['p', 'Priya Natarajan'],
    ['a', 'Ava Lindqvist'],
    ['j', 'Jonah Okafor'],
  ]);
  it('counts days across month ends', () => {
    expect(H.daysBetween('2026-09-28', '2026-10-07')).toBe(9);
    expect(H.daysBetween('2026-10-07', '2026-10-07')).toBe(0);
  });
  it('names up to three invitees, counts more, and never claims zero', () => {
    expect(H.inviteDetail({ location: 'Green 2', title: 'Putting ladder', invitees: ['p', 'a'], names })).toBe('Green 2 · Priya, Ava');
    expect(H.inviteDetail({ location: 'Range bay 4', title: '1:1 with Jonah', invitees: ['j'], names })).toBe('Range bay 4');
    expect(H.inviteDetail({ location: 'Practice green', title: 'Short game', invitees: ['1', '2', '3', '4'], names })).toBe('Practice green · 4 players');
    expect(H.inviteDetail({ location: 'Team room', title: 'Film', invitees: [], names })).toBe('Team room');
    // A failed attendance read passes null: location only.
    expect(H.inviteDetail({ location: null, title: 'Film', invitees: null, names })).toBeNull();
    expect(H.confirmedLine(null, 0)).toBeNull();
    expect(H.confirmedLine(['a', 'b'], 1)).toBe('1 of 2 accepted');
  });
  it('writes the subline from real status, and nothing when rounds failed', () => {
    const rows: H.ChSublineRow[] = [
      { name: 'Theo Marchetti', status: 'improving', quietDays: 2 },
      { name: 'Jonah Okafor', status: 'slipping', quietDays: 3 },
      { name: 'Eli Brandt', status: 'steady', quietDays: 9 },
      { name: 'Priya Natarajan', status: 'early', quietDays: 1 },
    ];
    const comp = { title: 'Qualifier · Pinehurst No. 2', when: 'Thursday' };
    expect(H.homeSubline(rows, { roundsError: false, nextCompetition: comp })).toBe(
      'Jonah is slipping and Eli hasn’t posted a scoring round in 9 days. Qualifier\u00a0· Pinehurst No. 2 is Thursday. The others with enough rounds are on track.',
    );
    expect(H.homeSubline(rows, { roundsError: true, nextCompetition: comp })).toBeNull();
    expect(H.homeSubline([rows[0]!], { roundsError: false, nextCompetition: null })).toBe('The team is on track.');
    // An early read alone is never called on track.
    expect(H.homeSubline([rows[3]!], { roundsError: false, nextCompetition: null })).toBeNull();
    const many = rows.map((r) => ({ ...r, status: 'slipping' as const }));
    // W5: three or more are ranked and capped, never a roll call: the two who need it most, then a count of the rest.
    expect(H.homeSubline(many, { roundsError: false, nextCompetition: null })).toBe('Eli is slipping and hasn’t posted a scoring round in 9 days and Jonah is slipping. 2 more are slipping.');
    const quiet = ['Cole Bennett', 'Mason Diaz', 'Owen Park', 'Ethan Cho'].map((name, i) => ({ name, status: 'steady' as const, quietDays: 15 + i * 5 }));
    expect(H.homeSubline([...quiet, rows[0]!], { roundsError: false, nextCompetition: null })).toBe('4 players haven’t posted a scoring round in 15+ days, Ethan the longest at 30. The rest of the team is on track.');
    // roster-02: when most of the team is quiet the team line says it once; a slipping player still gets their own words.
    const mixed = [{ ...quiet[0]!, status: 'slipping' as const }, ...quiet.slice(1)];
    expect(H.homeSubline(mixed, { roundsError: false, nextCompetition: null })).toBe('4 players haven’t posted a scoring round in 15+ days, Ethan the longest at 30. Cole is slipping.');
  });
  it('never calls the team on track while an active player has no 18-hole round this season (A2)', () => {
    const on: H.ChSublineRow = { name: 'Theo Marchetti', status: 'improving', quietDays: 2 };
    // The wording still says "with enough rounds", but a player with no rounds is never a sentence of their own (HOME-S5).
    expect(H.homeSubline([on], { roundsError: false, nextCompetition: null, unposted: [{ name: 'Ava Lin' }] })).toBe('Everyone with enough rounds is on track.');
    const three = ['Ava Lin', 'Bo Park', 'Cy Dunn'].map((name) => ({ name }));
    expect(H.homeSubline([on], { roundsError: false, nextCompetition: null, unposted: three })).toBe('Everyone with enough rounds is on track.');
    // An injured player without rounds is not news; nobody with a row leaves it to the board's empty state.
    expect(H.homeSubline([on], { roundsError: false, nextCompetition: null, unposted: [{ name: 'Ava Lin', availability: 'injured' }] })).toBe('The team is on track.');
    expect(H.homeSubline([], { roundsError: false, nextCompetition: null, unposted: three })).toBeNull();
  });
  it('leaves an injured or away player out of the subline, flagged or on track (availability)', () => {
    const rows: H.ChSublineRow[] = [
      { name: 'Theo Marchetti', status: 'improving', quietDays: 2 },
      { name: 'Jonah Okafor', status: 'slipping', quietDays: 3, availability: 'injured' },
      { name: 'Eli Brandt', status: 'steady', quietDays: 9, availability: 'away' },
    ];
    expect(H.homeSubline(rows, { roundsError: false, nextCompetition: null })).toBe('The team is on track.');
    // Only out players: nothing to say, rather than calling no one on track.
    expect(H.homeSubline(rows.slice(1), { roundsError: false, nextCompetition: null })).toBeNull();
    // Available is the same as absent.
    expect(H.homeSubline([{ ...rows[2]!, availability: 'available' }], { roundsError: false, nextCompetition: null })).toBe('Eli hasn’t posted a scoring round in 9 days.');
  });
});

describe('bell', () => {
  it('writes compact relative times', () => {
    const now = Date.parse('2026-10-14T18:40:00Z');
    expect(ago('2026-10-14T18:39:40Z', now)).toBe('Now');
    expect(ago('2026-10-14T18:31:00Z', now)).toBe('9m');
    expect(ago('2026-10-14T15:40:00Z', now)).toBe('3h');
    expect(ago('2026-10-12T18:40:00Z', now)).toBe('2d');
    expect(ago('not a date', now)).toBe('');
  });
});

import * as SM from '../screens/settings/model';

describe('settings model', () => {
  it('opens a valid section per role and falls back to Account', () => {
    expect(SM.parseSection('coachhelm', 'coach')).toBe('coachhelm');
    expect(SM.parseSection('coachhelm', 'player')).toBe('account');
    expect(SM.parseSection('golf', 'player')).toBe('golf');
    expect(SM.parseSection(undefined, 'coach')).toBe('account');
  });
  it('validates passwords and email before anything is sent', () => {
    expect(SM.passwordProblem('', 'Fairway-27!', 'Fairway-27!')?.text).toMatch(/current/);
    expect(SM.passwordProblem('old', 'short', 'short')?.text).toMatch(/8 characters/);
    // The same rules as sign up and the reset link, so Settings cannot set a password those would refuse.
    expect(SM.passwordProblem('old', 'abcdefgh', 'abcdefgh')?.text).toMatch(/upper and lower/);
    expect(SM.passwordProblem('old', 'Abcdefgh', 'Abcdefgh')?.text).toMatch(/number/);
    expect(SM.passwordProblem('old', 'Abcdefg1', 'Abcdefg1')?.text).toMatch(/symbol/);
    expect(SM.passwordProblem('Fairway-27!', 'Fairway-27!', 'Fairway-27!')?.text).toMatch(/already use/);
    expect(SM.passwordProblem('old', 'Fairway-27!', 'Fairway-27?')?.text).toMatch(/match/);
    expect(SM.passwordProblem('old', 'Fairway-27!', 'Fairway-27!')).toBeNull();
    expect(SM.emailProblem('nope', 'a@b.co')?.text).toMatch(/valid/);
    expect(SM.emailProblem('A@B.co', 'a@b.co')?.text).toMatch(/already/);
    expect(SM.emailProblem('new@b.co', 'a@b.co')).toBeNull();
  });
  it('checks golf details and keeps blank as blank', () => {
    const d = { handicap: '', handicapIndex: '', graduationYear: '', hometown: '', state: '', phone: '' };
    expect(SM.golfDetailsProblem(d)).toBeNull();
    expect(SM.golfDetailsProblem({ ...d, handicap: '60' })?.text).toMatch(/Handicap/);
    expect(SM.golfDetailsProblem({ ...d, graduationYear: '27' })?.text).toMatch(/year/);
    expect(SM.golfDetailsProblem({ ...d, state: 'North' })?.text).toMatch(/two-letter/);
  });
  it('reads a typed handicap: blank is null, "+1.2" is a plus handicap stored negative', () => {
    expect(SM.parseHcp('')).toBeNull();
    expect(SM.parseHcp(' 4.8 ')).toBe(4.8);
    expect(SM.parseHcp('+1.2')).toBe(-1.2);
    expect(SM.parseHcp('-1.2')).toBe(-1.2);
    expect(SM.parseHcp('+')).toBeNaN();
    expect(SM.parseHcp('abc')).toBeNaN();
  });
  it('shows the one handicap Home shows: handicap_index ?? handicap (data/player-home.ts), in formatHcp', () => {
    const cases: Array<[number | null, number | null]> = [[2.1, 2.4], [null, 2.4], [-1.2, null], [5, null], [0, 3], [null, null], [5.25, null]];
    for (const [index, handicap] of cases) {
      const str = (v: number | null) => (v == null ? '' : String(v));
      const home = index ?? handicap;
      expect(SM.shownHandicapIndex({ handicap: str(handicap), handicapIndex: str(index) })).toBe(home == null ? '' : formatHcp(home));
    }
  });
  it('saves the one handicap without touching what the player left alone', () => {
    const loaded = { handicap: '2.4', handicapIndex: '', graduationYear: '', hometown: 'Charlotte', state: 'NC', phone: '' };
    const shown = SM.golfDetailsShown(loaded);
    expect(shown.handicapIndex).toBe('2.4');
    // Untouched (or retyped as the same number): both columns go back as loaded.
    expect(SM.golfDetailsToSave({ ...shown, phone: '555' }, loaded)).toMatchObject({ handicap: '2.4', handicapIndex: '', phone: '555' });
    expect(SM.golfDetailsToSave({ ...shown, handicapIndex: '2.40' }, loaded)).toMatchObject({ handicap: '2.4', handicapIndex: '' });
    // A new number goes to the index; cleared, both go blank.
    expect(SM.golfDetailsToSave({ ...shown, handicapIndex: '3.1' }, loaded)).toMatchObject({ handicap: '2.4', handicapIndex: '3.1' });
    expect(SM.golfDetailsToSave({ ...shown, handicapIndex: ' ' }, loaded)).toMatchObject({ handicap: '', handicapIndex: '' });
    // A rounded index (5.25 shows as 5.3) keeps its stored digits when left alone.
    const fine = { ...loaded, handicapIndex: '5.25' };
    expect(SM.golfDetailsToSave(SM.golfDetailsShown(fine), fine)).toMatchObject({ handicap: '2.4', handicapIndex: '5.25' });
    expect(SM.golfDetailsProblem({ ...shown, handicapIndex: '+1.2' })).toBeNull();
    expect(SM.golfDetailsProblem({ ...shown, handicapIndex: '+' })?.code).toBe('CH-8113');
  });
  it('requires the first reminder before the final one', () => {
    expect(SM.remindersValid({ enabled: true, earlyHours: 1, lateMinutes: 60 })).toBe(false);
    expect(SM.remindersValid({ enabled: true, earlyHours: 24, lateMinutes: 60 })).toBe(true);
    expect(SM.remindersValid({ enabled: false, earlyHours: 1, lateMinutes: 600 })).toBe(true);
    expect(SM.hoursLabel(48)).toBe('2 days before');
    expect(SM.minutesLabel(90)).toBe('1 h 30 min before');
  });
  it('re-ranks priorities as a 1..5 permutation', () => {
    const p = { priorityBallStriking: 1, priorityShortGame: 3, priorityPutting: 2, priorityCourseManagement: 4, priorityMentalGame: 5 };
    const order = SM.priorityOrder(p);
    expect(order).toEqual(['priorityBallStriking', 'priorityPutting', 'priorityShortGame', 'priorityCourseManagement', 'priorityMentalGame']);
    const moved = SM.moveOrder(order, 'priorityShortGame', -1);
    expect(SM.orderToPriorities(moved)).toEqual({ priorityBallStriking: 1, priorityShortGame: 2, priorityPutting: 3, priorityCourseManagement: 4, priorityMentalGame: 5 });
    expect(SM.moveOrder(order, 'priorityBallStriking', -1)).toBe(order);
  });
  it('fills CoachHelm update defaults per channel', () => {
    expect(SM.channelsFor({}, 'new_insight')).toEqual({ push: false, email: false, in_app: true });
    expect(SM.channelsFor({ new_insight: { push: true, email: false, in_app: false } }, 'new_insight').push).toBe(true);
  });
});
