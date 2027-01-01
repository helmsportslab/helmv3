import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import type { ChHomeDay, ChHomeDayEvent } from '../../../data/home';
import { PREVIEW_HOME, PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { previewHomePractice, previewPlayerHomePractice } from '../../../preview/fixtures-home-practice';
import { PREVIEW_PLAYER_HOME } from '../../../preview/fixtures-player-home';
import { CoachHome } from '../CoachHome';
import { PlayerGameTile, TeamGameTile } from '../GameTile';
import { PlayerHome } from '../PlayerHome';
import { PlayersTile, lastPlayed } from '../PlayersTile';
import { roundMix } from '../RoundSheet';
import { TodaysPlan } from '../TodaysPlan';
import { WeekTile } from '../WeekTile';
import { coachQueueRows, eventOver, weekAhead, weekRange } from '../board-model';
import { gameLine, playerGame, sgReach, teamGame, type GameRow } from '../game-model';

/** Home's widgets of 1 Jan 2027 (Nick: "They need more widgets and detail"): what each may say, and to whom. */

afterEach(cleanup);
const tile = (name: string) => document.querySelector(`[data-tile="${name}"]`) as HTMLElement;

describe('the game: each part against the Tour', () => {
  const row = (label: string, sg: number | null): GameRow => ({ ...teamGame(PREVIEW_HOME.legs)[0]!, label, sg });

  it('names the part that costs most, or the one that gains most when none costs', () => {
    expect(gameLine([row('Approach', -0.9), row('Putting', 0.4)], 'coach')).toMatch(/^Approach costs the team most, 0\.9 strokes a round/);
    expect(gameLine([row('Off the tee', 0.8), row('Putting', 0.1)], 'player')).toMatch(/^Off the tee gains you most, 0\.8 strokes a round/);
    expect(gameLine([row('Putting', null)], 'player')).toBeNull();
  });

  it('every bar is drawn on one scale, so a longer bar is a bigger number', () => {
    const rows = teamGame(PREVIEW_HOME.legs);
    expect(sgReach(rows)).toBeGreaterThanOrEqual(Math.max(...rows.map((r) => Math.abs(r.sg ?? 0))));
    render(<TeamGameTile legs={PREVIEW_HOME.legs} fail={false} />);
    const bars = [...tile('game').querySelectorAll('.ch-h-gm__track')].map((t) => parseFloat((t.querySelector('i') as HTMLElement | null)?.style.inlineSize ?? '0'));
    rows.forEach((a, i) => rows.forEach((b, j) => Math.abs(a.sg ?? 0) > Math.abs(b.sg ?? 0) && expect(bars[i]!).toBeGreaterThan(bars[j]!)));
  });

  it('a player sees only their own figures: no teammate is named and nothing opens one', () => {
    render(<PlayerGameTile legs={PREVIEW_PLAYER_HOME.legs} fail={false} />);
    expect(playerGame(PREVIEW_PLAYER_HOME.legs).every((r) => !r.gains && !r.loses)).toBe(true);
    expect([...tile('game').querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/golf/dashboard/stats']);
    cleanup();
    render(<PlayerHome data={PREVIEW_PLAYER_HOME} now={PREVIEW_HOME_NOW} />);
    expect(tile('players')).toBeNull();
  });

  it('a best below zero never “gains” and a worst above it never “loses”; a zero has no figure', () => {
    const legs = structuredClone(PREVIEW_HOME.legs)!;
    legs.rows[0] = { ...legs.rows[0]!, gains: { ids: ['a'], names: ['Ava L.'], value: -0.8 }, loses: { ids: ['b'], names: ['Eli B.'], value: -1.4 } };
    legs.rows[1] = { ...legs.rows[1]!, gains: { ids: ['a', 'b'], names: ['Ava L.', 'Eli B.'], value: 1.1 }, loses: { ids: ['c'], names: ['Theo M.'], value: 0.3 } };
    legs.rows[2] = { ...legs.rows[2]!, gains: { ids: ['a'], names: ['Ava L.'], value: 0.02 }, loses: null };
    const said = teamGame(legs).slice(0, 3).map((r) => [r.gains, r.loses].map((p) => p && [p.words, p.figure]));
    expect(said).toEqual([[['Least behind', true], ['Loses most', true]], [['Gains most', true], ['Gains least', true]], [['Breaks even', false], null]]);
    render(<TeamGameTile legs={legs} fail={false} />);
    expect(screen.getByText('Breaks even').parentElement!.textContent).toBe('Breaks evenAva L.');
  });

  it('figures that didn’t load say so: never “needs more rounds”, “not available” or the empty card', () => {
    const broken = (sg: boolean) => ({ ...PREVIEW_HOME.legs!, cacheError: true, rows: PREVIEW_HOME.legs!.rows.map((r) => ({ ...r, sg: sg ? r.sg : null, gains: null, loses: null, stat: { ...r.stat, value: null, needs: 'Needs 2 rounds' } })) });
    render(<CoachHome data={{ ...PREVIEW_HOME, legs: broken(true), phone: { ...PREVIEW_HOME.phone, form: { ...PREVIEW_HOME.phone.form!, gir: { pct: null, needs: 'Needs 2 rounds', delta: null, se: null }, putts: { avg: null, delta: null, se: null } } } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('game').textContent).toContain('Fairways, greens, scrambling and putts didn’t load.');
    expect(tile('game').textContent).not.toMatch(/needs|not available/);
    expect(tile('scoring').textContent!.match(/Didn’t load/g)).toHaveLength(2);
    cleanup();
    render(<CoachHome data={{ ...PREVIEW_HOME, legs: broken(false) }} now={PREVIEW_HOME_NOW} />);
    expect(tile('game').getAttribute('data-ch-mode')).toBe('failed');
    cleanup();
    const mine = { ...PREVIEW_PLAYER_HOME.legs!, cacheError: true, rows: PREVIEW_PLAYER_HOME.legs!.rows.map((r) => ({ ...r, sg: null, value: null })) };
    render(<PlayerHome data={{ ...PREVIEW_PLAYER_HOME, legs: mine }} now={PREVIEW_HOME_NOW} />);
    expect(tile('game').getAttribute('data-ch-mode')).toBe('failed');
  });

  it('nothing measured is the empty card and a failed read is never empty', () => {
    render(<TeamGameTile legs={null} fail={false} />);
    expect(tile('game').getAttribute('data-ch-mode')).toBe('empty');
    cleanup();
    render(<TeamGameTile legs={null} fail="loud" />);
    expect(tile('game').textContent).toContain('The team’s game didn’t load');
    expect(tile('game').textContent).not.toContain('No parts');
  });
});

describe('Players', () => {
  it('keeps the season’s order, opens each player’s season, and says how many more there are', () => {
    render(<PlayersTile rows={PREVIEW_HOME.leaderboard.rows} fail={false} />);
    const rows = [...tile('players').querySelectorAll('a.ch-h-pl__row')];
    expect(rows).toHaveLength(5);
    PREVIEW_HOME.leaderboard.rows.slice(0, 5).forEach((p, i) => {
      expect(rows[i]!.textContent).toContain(p.name);
      expect(rows[i]!.textContent).toContain(p.avg.toFixed(1));
      expect(rows[i]!.getAttribute('href')).toContain(p.playerId);
    });
    expect(tile('players').textContent).toContain(`${PREVIEW_HOME.leaderboard.rows.length - 5} more in Team stats`);
  });

  it('a long silence is flagged, but never an injured player’s', () => {
    expect(lastPlayed({ quietDays: 0 })).toEqual({ text: 'Scored today', quiet: false });
    expect(lastPlayed({ quietDays: 9 })).toEqual({ text: 'Scored 9 days ago', quiet: true });
    expect(lastPlayed({ quietDays: 30, availability: 'injured' }).quiet).toBe(false);
  });

  it('a season that didn’t load fails its own card, with one Try again, beside a page that loaded', () => {
    render(<CoachHome data={{ ...PREVIEW_HOME, leaderboard: { ...PREVIEW_HOME.leaderboard, rows: [], error: true } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('players').getAttribute('data-ch-mode')).toBe('failed');
    expect(within(tile('players')).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });
});

describe('This week: the days and what is ahead', () => {
  const ev = (id: string, startIso: string | null = '2026-10-14T19:00:00Z', endIso: string | null = null): ChHomeDayEvent => ({ id, title: id, type: 'practice', timeLabel: '3:00 PM', startIso, endIso });
  const day = (n: number, events: ChHomeDayEvent[], isToday = false) => ({ date: `2026-10-${n}`, weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][n - 12]!, dayOfMonth: n, isToday, eventCount: events.length, hasCompetition: false, events }) as unknown as ChHomeDay;
  const now = new Date('2026-10-14T18:00:00Z');
  const days = [day(12, [ev('past')]), day(13, []), day(14, [ev('over', '2026-10-14T15:00:00Z', '2026-10-14T17:00:00Z'), ev('next'), ev('later')], true), day(15, [ev('trip')]), day(16, [ev('trip'), ev('fri')])];

  it('leaves out what is over and what Up next shows, and lists a longer event once', () => {
    expect(weekAhead(days, now, 'next').map((r) => [r.id, r.day])).toEqual([['later', 'Today'], ['trip', 'Tomorrow'], ['fri', 'Fri']]);
  });

  it('an event is over by its end, by an hour when none is saved (as Up next has it), or by its day; an all-day one only by its day', () => {
    const over = (e: ChHomeDayEvent, d = days[2]!) => eventOver(e, d, '2026-10-14', now);
    expect(over(ev('x'))).toBe(false);
    expect(over(ev('x', '2026-10-14T17:30:00Z'))).toBe(false);
    expect(over(ev('x', '2026-10-14T17:00:00Z'))).toBe(true);
    expect(over(ev('x', '2026-10-14T12:00:00Z', '2026-10-14T19:00:00Z'))).toBe(false);
    expect(over(ev('x', null))).toBe(false);
    expect(over(ev('x'), days[0]!)).toBe(true);
  });

  it('a trip ahead is listed once and opens in Travel, so the phone never says nothing else is on; Up next’s own trip is left out', () => {
    const road = [day(14, [ev('next')], true), ...[15, 16].map((n) => ({ ...day(n, []), trip: 'Pinehurst Invitational', tripId: 't1' }))];
    expect(weekAhead(road, now, 'next').map((r) => [r.id, r.day, r.time, r.title])).toEqual([['trip-t1', 'Tomorrow', 'On the road', 'Pinehurst Invitational']]);
    expect(weekAhead(road, now, 'trip-t1').map((r) => r.id)).toEqual(['next']);
    render(<WeekTile days={road} note={null} fail={false} now={now} skip="next" />);
    expect(screen.queryByText('Nothing else this week')).toBeNull();
    expect(tile('week').querySelector('a.ch-h-wkl__row')!.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=t1');
  });

  it('a day’s link says each event with its time, as the column shows it', () => {
    render(<WeekTile days={days} note={null} fail={false} now={now} desk />);
    expect(screen.getByRole('link', { name: /^Friday, Oct 16: 2 events, 3:00 PM trip, 3:00 PM fri$/ })).toBeTruthy();
  });

  it('a schedule that didn’t load has one Try again between This week and Up next, for a coach and a player', () => {
    const week = { ...PREVIEW_HOME.week, error: true };
    render(<CoachHome data={{ ...PREVIEW_HOME, week, phone: { ...PREVIEW_HOME.phone, next: null, today: [] } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('upnext').textContent).toContain('Didn’t load');
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    cleanup();
    render(<PlayerHome data={{ ...PREVIEW_PLAYER_HOME, week: { ...PREVIEW_PLAYER_HOME.week, error: true }, next: null, today: [] }} now={PREVIEW_HOME_NOW} />);
    expect(tile('upnext').textContent).toContain('Didn’t load');
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('the title row says the week’s own dates, across a month too', () => {
    expect(weekRange('2026-10-12', '2026-10-18')).toBe('Oct 12 to 18');
    expect(weekRange('2026-09-28', '2026-10-04')).toBe('Sep 28 to Oct 4');
  });
});

describe('Waiting on you: the kinds', () => {
  it('a kind that didn’t load has no count, and one to close names its qualifier and opens it', () => {
    const rows = coachQueueRows({ joinRequests: null, replies: { missing: 0, events: [] }, overdueTasks: 0, unackedPosts: 0, endedQualifiers: [{ id: '11111111-2222-4333-8444-555555555555', name: 'Fall Qualifier' }] } as never);
    expect(rows.map((r) => [r.key, r.count])).toEqual([['replies', 0], ['joins', null], ['tasks', 0], ['posts', 0], ['close', 1]]);
    expect(rows[4]).toMatchObject({ sub: 'Fall Qualifier', href: '/golf/dashboard/qualifiers/11111111-2222-4333-8444-555555555555' });
  });
});

describe('a round’s pop-up', () => {
  it('counts birdies, pars, bogeys and worse from the holes with a score and a par', () => {
    const holes = [[3, 4], [4, 4], [5, 4], [5, 4], [7, 4], [null, 4]].map(([score, par], i) => ({ n: i + 1, score, par }));
    expect(roundMix(holes as never).map((m) => m.text)).toEqual(['1 birdie or better', '1 par', '2 bogeys', '1 double or worse']);
  });
});

describe('Today’s plan with no practice today', () => {
  const day = (over: Partial<ChHomeDay>): ChHomeDay => ({ date: '2026-10-16', weekday: 'Friday', dayOfMonth: 16, isToday: false, eventCount: 0, hasCompetition: false, competitionType: null, trip: null, tripId: null, events: [], ...over });
  const at = (id: string, type: ChHomeDayEvent['type'], title: string): ChHomeDayEvent => ({ id, title, type, timeLabel: '2:30 PM', startIso: '2026-10-16T18:30:00Z', endIso: null });
  const days = [day({ date: '2026-10-14', isToday: true, events: [at('ran', 'practice', 'This morning')] }), day({ events: [at('q', 'qualifier', 'Qualifier'), at('p', 'practice', 'Team practice')] })];
  const now = Date.parse('2026-10-14T16:00:00Z');

  it('names the week’s next practice and opens it; a coach can still write a plan, a player can’t', () => {
    render(<TodaysPlan who="coach" practice={previewHomePractice('none')} serverNow={now} days={days} />);
    expect(tile('plan').textContent).toContain('No practice today');
    expect(tile('plan').textContent).toContain('Team practice');
    expect(within(tile('plan')).getByRole('link', { name: 'Open the next practice, Team practice' }).getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-10-16&event=p');
    expect(within(tile('plan')).getByRole('link', { name: 'New plan' })).toBeTruthy();
    cleanup();
    render(<TodaysPlan who="player" practice={previewPlayerHomePractice('none')} serverNow={now} days={days} />);
    expect(tile('plan').textContent).toContain('Team practice');
    expect(within(tile('plan')).queryByRole('link', { name: 'New plan' })).toBeNull();
  });

  it('with none ahead this week, or a week that didn’t load, it is the plain empty card', () => {
    for (const d of [[days[0]!], undefined]) {
      render(<TodaysPlan who="coach" practice={previewHomePractice('none')} serverNow={now} days={d} />);
      expect(tile('plan').getAttribute('data-ch-mode')).toBe('empty');
      cleanup();
    }
  });
});

describe('what the cards point at', () => {
  it('amber marks the player to look at: each quiet one while they are few, only the longest once half the card is quiet', () => {
    const rows = PREVIEW_HOME.leaderboard.rows.slice(0, 5).map((r, i) => ({ ...r, availability: undefined, quietDays: i }));
    const amber = (quiet: number[]) => {
      render(<PlayersTile rows={rows.map((r, i) => ({ ...r, quietDays: quiet[i]! }))} fail={false} />);
      const n = [...tile('players').querySelectorAll('.is-quiet')].map((e) => e.textContent);
      cleanup();
      return n;
    };
    expect(amber([1, 40, 2, 50, 3])).toEqual(['Scored 40 days ago', 'Scored 50 days ago']);
    expect(amber([51, 41, 83, 51, 51])).toEqual(['Scored 83 days ago']);
  });

  it('the bars wait for the card only when it is below the fold; on screen, or with no way to watch, they stand as they are', () => {
    const list = () => document.querySelector<HTMLElement>('ul.ch-h-gm')!;
    render(<TeamGameTile legs={PREVIEW_HOME.legs} fail={false} />);
    expect(list().dataset.bars).toBeUndefined();
    cleanup();
    let seen: (e: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof seen, o?: { threshold?: number }) { if (o?.threshold === 0.3) seen = cb; } observe() {} unobserve() {} disconnect() {} });
    const top = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: window.innerHeight + 200 } as DOMRect);
    render(<TeamGameTile legs={PREVIEW_HOME.legs} fail={false} />);
    expect(list().dataset.bars).toBe('wait');
    seen([{ isIntersecting: true }]);
    expect(list().dataset.bars).toBe('grow');
    top.mockRestore();
    vi.unstubAllGlobals();
  });
});
