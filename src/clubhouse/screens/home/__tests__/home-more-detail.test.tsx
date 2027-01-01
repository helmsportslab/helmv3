import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import type { ChHomeDay, ChHomeDayEvent } from '../../../data/home';
import { PREVIEW_HOME, PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { PREVIEW_PLAYER_HOME } from '../../../preview/fixtures-player-home';
import { CoachHome } from '../CoachHome';
import { PlayerGameTile, TeamGameTile } from '../GameTile';
import { PlayerHome } from '../PlayerHome';
import { PlayersTile, lastPlayed } from '../PlayersTile';
import { roundMix } from '../RoundSheet';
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
    expect(lastPlayed({ quietDays: 0 })).toEqual({ text: 'Played today', quiet: false });
    expect(lastPlayed({ quietDays: 9 })).toEqual({ text: 'No round in 9 days', quiet: true });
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
  const ev = (id: string, endIso: string | null = null): ChHomeDayEvent => ({ id, title: id, type: 'practice', startLabel: '3:00 PM', endIso });
  const day = (n: number, events: ChHomeDayEvent[], isToday = false) => ({ date: `2026-10-${n}`, weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][n - 12]!, dayOfMonth: n, isToday, eventCount: events.length, hasCompetition: false, events }) as unknown as ChHomeDay;
  const now = new Date('2026-10-14T18:00:00Z');
  const days = [day(12, [ev('past')]), day(13, []), day(14, [ev('over', '2026-10-14T17:00:00Z'), ev('next'), ev('later')], true), day(15, [ev('trip')]), day(16, [ev('trip'), ev('fri')])];

  it('leaves out what is over and what Up next shows, and lists a longer event once', () => {
    expect(weekAhead(days, now, 'next').map((r) => [r.id, r.day])).toEqual([['later', 'Today'], ['trip', 'Tomorrow'], ['fri', 'Fri']]);
  });

  it('an event is over by its end or its day, never by a start alone', () => {
    expect(eventOver(ev('x'), days[2]!, '2026-10-14', now)).toBe(false);
    expect(eventOver(ev('x'), days[0]!, '2026-10-14', now)).toBe(true);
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
