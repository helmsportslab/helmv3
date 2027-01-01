import { describe, expect, it } from 'vitest';
import type { ChShellData } from '../../data/shell';
import { phoneSectionsFor } from '../nav';
import {
  badgeText,
  countdownText,
  fmtToPar,
  holdLastGood,
  menuItems,
  menuRows,
  menuTiles,
  menuUpNext,
  menuWaiting,
  whenFigure,
  type MenuExtra,
} from '../menu-data';

const TZ = 'America/New_York';
// Wed 14 Oct 2026, 2:40 PM in New York.
const NOW = new Date('2026-10-14T18:40:00Z');
const SHELL: ChShellData = { pendingJoinRequests: 0, timezone: TZ, askAvailable: true, overdueTasks: 0 };
const NO_BADGES = { messages: 0, announcements: 0, tasks: 0, travel: 0 };
const coachItems = menuItems(phoneSectionsFor('coach'));
const playerItems = menuItems(phoneSectionsFor('player'));

const PRACTICE: NonNullable<MenuExtra['nextEvent']> = {
  id: 'e1',
  href: '/golf/dashboard/calendar?event=e1',
  kind: 'Practice',
  title: 'Short-game block',
  startsAt: '2026-10-14T19:30:00Z',
  endsAt: '2026-10-14T21:00:00Z',
  place: 'Practice green',
};

const tileOf = (tiles: ReturnType<typeof menuTiles>, id: string) => tiles.find((t) => t.id === id)!;

describe('menuTiles: SPEC 3.2', () => {
  it('a coach gets CoachHelm, Calendar, Roster, Stats; a player CoachHelm, Calendar, Rounds, Team Hub', () => {
    expect(menuTiles('coach', coachItems, SHELL, NO_BADGES, {}, NOW).map((t) => t.id)).toEqual(['coachhelm', 'calendar', 'roster', 'stats']);
    expect(menuTiles('player', playerItems, SHELL, NO_BADGES, {}, NOW).map((t) => t.id)).toEqual(['coachhelm', 'calendar', 'rounds', 'hub']);
  });

  it('every tile falls back to a calm line, never an empty one, with nothing read', () => {
    for (const [role, items] of [['coach', coachItems], ['player', playerItems]] as const) {
      for (const t of menuTiles(role, items, SHELL, NO_BADGES, {}, NOW)) {
        expect(t.figure.length).toBeGreaterThan(0);
        expect(t.line.length).toBeGreaterThan(0);
        expect(t.hot).toBe(false);
      }
    }
    const coach = menuTiles('coach', coachItems, { ...SHELL, pendingJoinRequests: null }, NO_BADGES, {}, NOW);
    expect(tileOf(coach, 'coachhelm')).toMatchObject({ figure: 'Ask', line: 'about your team' });
    expect(tileOf(coach, 'calendar')).toMatchObject({ figure: '—', line: 'Nothing this week' });
    expect(tileOf(coach, 'roster')).toMatchObject({ figure: '—', line: 'Everyone’s in' });
    expect(tileOf(coach, 'stats')).toMatchObject({ figure: '—', line: 'No rounds yet' });
    const player = menuTiles('player', playerItems, SHELL, NO_BADGES, {}, NOW);
    expect(tileOf(player, 'coachhelm')).toMatchObject({ figure: 'Ask', line: 'about your rounds' });
    expect(tileOf(player, 'rounds')).toMatchObject({ figure: '—', line: 'No rounds yet' });
    expect(tileOf(player, 'hub')).toMatchObject({ figure: '0', line: 'All caught up' });
  });

  it('live figures and hot lines', () => {
    const extra: MenuExtra = {
      nextEvent: PRACTICE,
      unreadInsights: { count: 1, newestTitle: 'Insight about Eli' },
      rosterSize: 8,
      average: { value: 73.4, toPar: -2.7 },
    };
    const coach = menuTiles('coach', coachItems, { ...SHELL, pendingJoinRequests: 1 }, NO_BADGES, extra, NOW);
    expect(tileOf(coach, 'coachhelm')).toMatchObject({ figure: '1', unit: 'new', line: 'Insight about Eli', hot: true });
    expect(tileOf(coach, 'calendar')).toMatchObject({ figure: '3:30', unit: 'PM', line: 'Short-game block', hot: false });
    expect(tileOf(coach, 'roster')).toMatchObject({ figure: '8', unit: 'players', line: '1 request to join', hot: true });
    expect(tileOf(coach, 'stats')).toMatchObject({ figure: '73.4', line: 'Team average · −2.7', hot: false });
    expect(tileOf(coach, 'roster').name).toBe('Roster, 8 players, 1 request to join');
  });

  it("a player's round in progress overrides Rounds; Team Hub counts what the hub badge counts", () => {
    const shell = { ...SHELL, roundInProgress: { id: 'r', course: 'Oakmont', hole: 7 } };
    const badges = { messages: 0, announcements: 1, tasks: 0, travel: 0 };
    const player = menuTiles('player', playerItems, shell, badges, { average: { value: 74.2, toPar: -2.8 }, hubNewestAuthor: 'Coach Maya' }, NOW);
    expect(tileOf(player, 'rounds')).toMatchObject({ figure: 'Hole 7', line: 'Resume round', hot: true });
    expect(tileOf(player, 'hub')).toMatchObject({ figure: '1', unit: 'post', line: 'From Coach Maya', hot: true });
  });

  it('Calendar is hot only for an RSVP still owed within a day', () => {
    const owed = { ...PRACTICE, rsvp: 'pending' as const };
    expect(tileOf(menuTiles('player', playerItems, SHELL, NO_BADGES, { nextEvent: owed }, NOW), 'calendar').hot).toBe(true);
    const later = { ...owed, startsAt: '2026-10-16T12:42:00Z', endsAt: '2026-10-16T18:00:00Z' };
    expect(tileOf(menuTiles('player', playerItems, SHELL, NO_BADGES, { nextEvent: later }, NOW), 'calendar')).toMatchObject({ figure: 'Fri', hot: false });
  });

  it('without Ask a player still has four tiles and a way to CoachHelm: My stats is promoted and CoachHelm leads the rows', () => {
    const off = { ...SHELL, askAvailable: false };
    expect(menuTiles('player', playerItems, off, NO_BADGES, {}, NOW).map((t) => t.id)).toEqual(['calendar', 'rounds', 'hub', 'stats']);
    // Rounds says the average, so My stats beside it says the scores against par, never the same figure twice.
    const average = menuTiles('player', playerItems, off, NO_BADGES, { average: { value: 74.2, toPar: 2.1 } }, NOW);
    expect(tileOf(average, 'rounds')).toMatchObject({ figure: '74.2' });
    expect(tileOf(average, 'stats')).toMatchObject({ figure: '+2.1', line: 'To par on average' });
    expect(tileOf(menuTiles('player', playerItems, off, NO_BADGES, {}, NOW), 'stats')).toMatchObject({ figure: '—', line: 'Your trends' });
    const { visible, folded } = menuRows('player', playerItems, off, NO_BADGES, {});
    expect(visible.map((r) => r.id)).toEqual(['coachhelm', 'messages', 'practice', 'roster']);
    expect([...visible, ...folded].map((r) => r.id)).not.toContain('stats');
  });

  it('without Ask a coach’s CoachHelm tile counts what is new and never offers to ask', () => {
    const tile = (extra: Parameters<typeof menuTiles>[4]) => tileOf(menuTiles('coach', coachItems, { ...SHELL, askAvailable: false }, NO_BADGES, extra, NOW), 'coachhelm');
    expect(tile({ unreadInsights: { count: 2, newestTitle: 'A focus area got worse' } })).toMatchObject({ figure: '2', unit: 'new', hot: true });
    expect(tile({ unreadInsights: null })).toMatchObject({ figure: '0', line: 'All caught up', hot: false });
    expect(tile({})).toMatchObject({ figure: '—', line: 'Reads on your team', hot: false });
  });
});

describe('menuRows: SPEC 2 and 3.3', () => {
  it('lists the rows, folds the rest behind More, and never repeats a tile', () => {
    const { visible, folded } = menuRows('coach', coachItems, SHELL, NO_BADGES, {});
    expect(visible.map((r) => r.id)).toEqual(['messages', 'practice', 'hub', 'rounds']);
    expect(folded.map((r) => r.id)).toEqual(['qualifiers', 'tournaments', 'recruiting', 'settings']);
    const tiles = new Set(['coachhelm', 'calendar', 'roster', 'stats']);
    expect([...visible, ...folded].some((r) => tiles.has(r.id))).toBe(false);
  });

  it('a waiting row is never folded: it moves up into the visible list', () => {
    const { visible, folded } = menuRows('player', playerItems, SHELL, NO_BADGES, { tails: { qualifiers: { kind: 'when', text: 'Fri' } } });
    expect(visible.map((r) => r.id)).toEqual(['messages', 'practice', 'roster', 'stats', 'qualifiers']);
    expect(folded.map((r) => r.id)).toEqual(['tournaments', 'classes', 'settings']);
    expect(visible.at(-1)!.name).toBe('Qualifiers, Fri');
  });

  it('badges come from badge-count and are said in words', () => {
    const { visible } = menuRows('coach', coachItems, { ...SHELL, overdueTasks: 2 }, { ...NO_BADGES, messages: 3 }, {});
    expect(visible[0]).toMatchObject({ id: 'messages', trail: { kind: 'badge', count: 3 }, name: 'Messages, 3 new' });
    expect(visible.find((r) => r.id === 'hub')!.trail).toEqual({ kind: 'badge', count: 2 });
  });
});

describe('menuUpNext: SPEC 3.1', () => {
  it('no date until the browser has the page: the server may have drawn it on another day', () => {
    expect(menuUpNext('coach', { nextEvent: PRACTICE }, null, TZ)).toMatchObject({ eyebrow: 'Today', title: 'Short-game block', when: '3:30 – 5:00 PM' });
  });

  it('an event', () => {
    const u = menuUpNext('coach', { nextEvent: PRACTICE, waits: [{ count: 1, text: 'join request', href: '/r' }, { count: 0, text: 'x', href: '/x' }] }, NOW, TZ);
    expect(u).toMatchObject({ eyebrow: 'Today · Wed, Oct 14', kind: 'Up next · Practice', title: 'Short-game block', when: '3:30 – 5:00 PM', where: 'Practice green', status: null });
    expect(u.waits).toHaveLength(1);
  });

  it('an event on another day says which, under a line that says today', () => {
    const on = (day: string) => ({ ...PRACTICE, startsAt: `${day}T19:30:00Z`, endsAt: `${day}T21:00:00Z` });
    expect(menuUpNext('coach', { nextEvent: on('2026-10-15') }, NOW, TZ).when).toBe('Thu · 3:30 – 5:00 PM');
    expect(menuUpNext('coach', { nextEvent: on('2026-10-17') }, NOW, TZ).when).toBe('Sat · 3:30 – 5:00 PM');
    const allDay = { ...on('2026-10-15'), days: { first: '2026-10-15', last: '2026-10-15', label: 'All day', leaves: null } };
    expect(menuUpNext('coach', { nextEvent: allDay }, NOW, TZ).when).toBe('Thu · All day');
    // A week ahead has today's weekday, so it is the date; a one-day trip's label is a date already.
    expect(menuUpNext('coach', { nextEvent: on('2026-10-21') }, NOW, TZ).when).toBe('Wed, Oct 21 · 3:30 – 5:00 PM');
    expect(menuUpNext('coach', { nextEvent: { ...allDay, days: { ...allDay.days, label: 'Thu, Oct 15' } } }, NOW, TZ).when).toBe('Thu, Oct 15');
  });

  it("a player's tee time, trip leg and answer", () => {
    const e = { ...PRACTICE, kind: 'Qualifier', title: 'Pinehurst No. 2', teeTime: 'Fri · 8:42 AM tee time', tripFirstLeg: 'Bus leaves 6:15 AM', rsvp: 'pending' as const };
    expect(menuUpNext('player', { nextEvent: e }, NOW, TZ)).toMatchObject({ when: 'Fri · 8:42 AM tee time', where: 'Bus leaves 6:15 AM', status: { text: 'Not answered', attention: true } });
  });

  it('an all-day event and a trip say their days, never a midnight time range, and only a departure counts down', () => {
    // Fri 16 Oct, as the reads hand it over: the bounds are New York's days, the departure 6:15 AM.
    const trip = { ...PRACTICE, kind: 'Travel', title: 'Pinehurst trip', startsAt: '2026-10-16T04:00:00.000Z', endsAt: '2026-10-19T04:00:00.000Z', tripFirstLeg: 'Leaves 6:15 AM', days: { first: '2026-10-16', last: '2026-10-18', label: 'Fri, Oct 16 – Sun 18', leaves: '2026-10-16T10:15:00Z' } };
    expect(menuUpNext('player', { nextEvent: trip }, NOW, TZ)).toMatchObject({ when: 'Fri, Oct 16 – Sun 18', where: 'Leaves 6:15 AM', startsAt: Date.parse('2026-10-16T10:15:00Z') });
    expect(tileOf(menuTiles('player', playerItems, SHELL, NO_BADGES, { nextEvent: trip }, NOW), 'calendar')).toMatchObject({ figure: 'Fri' });
    const allDay = { ...PRACTICE, startsAt: '2026-10-14T04:00:00.000Z', endsAt: '2026-10-15T04:00:00.000Z', days: { first: '2026-10-14', last: '2026-10-14', label: 'All day', leaves: null } };
    expect(menuUpNext('coach', { nextEvent: allDay }, NOW, TZ)).toMatchObject({ when: 'All day', startsAt: null });
    expect(tileOf(menuTiles('coach', coachItems, SHELL, NO_BADGES, { nextEvent: allDay }, NOW), 'calendar')).toMatchObject({ figure: 'Today' });
    // Under way (departed Wednesday morning, back Friday): Today, and the card stays until the last day ends.
    const underWay = { ...trip, startsAt: '2026-10-14T04:00:00.000Z', days: { ...trip.days, first: '2026-10-14', leaves: '2026-10-14T10:15:00Z' } };
    expect(tileOf(menuTiles('player', playerItems, SHELL, NO_BADGES, { nextEvent: underWay }, NOW), 'calendar')).toMatchObject({ figure: 'Today' });
    expect(holdLastGood({ nextEvent: underWay }, {}, Date.parse('2026-10-18T23:00:00Z')).nextEvent).toEqual(underWay);
  });

  it('an empty week and a calendar not read say different things', () => {
    expect(menuUpNext('coach', { nextEvent: null }, NOW, TZ)).toMatchObject({ title: 'No events this week', when: 'Add an event', waits: [] });
    expect(menuUpNext('player', { nextEvent: null }, NOW, TZ).when).toBeNull();
    expect(menuUpNext('coach', {}, NOW, TZ)).toMatchObject({ title: 'Calendar couldn’t load', startsAt: null });
  });
});

describe('formatting', () => {
  it('countdown', () => {
    const t = NOW.getTime();
    expect(countdownText(null, t)).toBeNull();
    expect(countdownText(t + 61 * 60e3, t)).toBeNull();
    expect(countdownText(t + 42 * 60e3, t)).toBe('in 42 min');
    expect(countdownText(t + (4 * 60 + 59) * 1e3, t)).toBe('in 4:59');
    expect(countdownText(t, t)).toBe('Now');
  });
  it('badges cap at 99+, to par uses a true minus and E', () => {
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
    expect(fmtToPar(-2.7)).toBe('−2.7');
    expect(fmtToPar(0)).toBe('E');
    expect(fmtToPar(1.25)).toBe('+1.3');
  });
  it('a time today, else the weekday', () => {
    expect(whenFigure('2026-10-14T19:30:00Z', NOW, TZ)).toEqual({ figure: '3:30', unit: 'PM' });
    expect(whenFigure('2026-10-16T12:42:00Z', NOW, TZ)).toEqual({ figure: 'Fri' });
  });
  it('on a 24-hour clock every time in the menu is in 24 hours (settings-33)', () => {
    expect(whenFigure('2026-10-14T19:30:00Z', NOW, TZ, '24')).toEqual({ figure: '15:30' });
    expect(menuUpNext('coach', { nextEvent: PRACTICE }, NOW, TZ, '24').when).toBe('15:30 – 17:00');
    expect(tileOf(menuTiles('coach', coachItems, SHELL, NO_BADGES, { nextEvent: PRACTICE }, NOW, '24'), 'calendar').figure).toBe('15:30');
    const e = { ...PRACTICE, teeTime: 'Fri · 8:42 AM tee time', tripFirstLeg: 'Bus leaves 6:15 AM' };
    expect(menuUpNext('player', { nextEvent: e }, NOW, TZ, '24')).toMatchObject({ when: 'Fri · 08:42 tee time', where: 'Bus leaves 06:15' });
  });
  it('the button dot', () => {
    expect(menuWaiting([], { visible: [], folded: [] })).toBe(false);
    expect(menuWaiting([], { visible: [{ id: 'm', label: 'M', href: '/', name: 'M', trail: { kind: 'when', text: 'Today' } }], folded: [] })).toBe(false);
    expect(menuWaiting([], { visible: [{ id: 'm', label: 'M', href: '/', name: 'M', trail: { kind: 'badge', count: 1 } }], folded: [] })).toBe(true);
  });
});

describe('the menu reads (PLACEMENT.md step 4)', () => {
  it('before the first answer, Up next says it is checking, never that the calendar failed', () => {
    expect(menuUpNext('coach', { loading: true }, NOW, TZ)).toMatchObject({ title: 'Checking the calendar', kind: 'Up next', waits: [] });
    expect(menuUpNext('coach', { loading: true, nextEvent: PRACTICE }, NOW, TZ).title).toBe('Short-game block');
  });

  it('an average of older rounds says which rounds and up to when, never this month and never one round’s score (RND-C37)', () => {
    const tiles = menuTiles('coach', coachItems, SHELL, NO_BADGES, { average: { value: 74.1, toPar: 2.1, lastOn: '2026-10-05', rounds: 10 } }, NOW);
    expect(tileOf(tiles, 'stats')).toMatchObject({ figure: '74.1', line: 'Last 10 rounds, to Oct 5' });
    const one = menuTiles('coach', coachItems, SHELL, NO_BADGES, { average: { value: 74, toPar: 2, lastOn: '2026-10-05', rounds: 1 } }, NOW);
    expect(tileOf(one, 'stats')).toMatchObject({ line: 'Last round Oct 5' });
  });

  it('names its thirty days where it stands beside Home’s own average, the last ten rounds', () => {
    const at = (lastOn?: string) => tileOf(menuTiles('coach', coachItems, SHELL, NO_BADGES, { average: { value: 78.8, toPar: 6.8, lastOn } }, NOW), 'stats');
    expect(at()).toMatchObject({ says: '30-day average', brief: '30-day avg 78.8' });
    expect(at('2026-10-05')).toMatchObject({ says: 'team average', brief: '78.8 average' });
  });

  it('an average with no par read says the average alone', () => {
    const tiles = menuTiles('coach', coachItems, SHELL, NO_BADGES, { average: { value: 73.4, toPar: null } }, NOW);
    expect(tileOf(tiles, 'stats')).toMatchObject({ figure: '73.4', line: 'Team average' });
  });

  it('a failed field keeps its last good value; the next event only until it ends', () => {
    const prev = { nextEvent: PRACTICE, average: { value: 72, toPar: 0 }, rosterSize: 8, waits: [{ count: 1, text: 'join request', href: '/r' }] };
    const before = Date.parse('2026-10-14T20:00:00Z');
    expect(holdLastGood(prev, { rosterSize: 9 }, before)).toEqual({ ...prev, rosterSize: 9 });
    expect(holdLastGood(prev, {}, Date.parse('2026-10-14T21:30:00Z'))).not.toHaveProperty('nextEvent');
    // A read that answered "none" replaces the last value.
    expect(holdLastGood(prev, { nextEvent: null, average: null }, before)).toMatchObject({ nextEvent: null, average: null });
    expect(holdLastGood(undefined, { loading: true, rosterSize: 3 }, before)).toEqual({ rosterSize: 3 });
  });
});
