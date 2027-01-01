import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import type { ChCoachHome } from '../../../data/home';
import { PREVIEW_HOME, PREVIEW_HOME_EMPTY, PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { previewHomePractice } from '../../../preview/fixtures-home-practice';
import { CoachHome } from '../CoachHome';
import { TeamScoringTile } from '../ScoringTile';

/**
 * The Tile board's states on Coach Home (RD-002, the package's I-4 and empty-state rules): one failed card says so in its own
 * body, two or more are one banner and a quiet "Didn't load" on each card, offline keeps the cards, and an empty card is an
 * outline with a title line and a sentence, never a link.
 */

beforeEach(() => {
  phone.on = false;
});
afterEach(cleanup);

const tile = (name: string) => document.querySelector(`[data-tile="${name}"]`) as HTMLElement;
const mode = (name: string) => tile(name).getAttribute('data-ch-mode');
const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
const tries = () => screen.queryAllByRole('button', { name: 'Try again' });
/** The class line reads the team's classes; it is not under test here, so no clock means no class line. */
const draw = (data: ChCoachHome, props: Partial<Parameters<typeof CoachHome>[0]> = {}) => render(<CoachHome data={{ ...data, clock: undefined }} now={PREVIEW_HOME_NOW} {...props} />);

const ZERO_QUEUE = { joinRequests: 0, replies: { missing: 0, events: [] }, overdueTasks: 0, unackedPosts: 0 };
/** A team with nothing yet: every card is its own empty state. */
const NOTHING: ChCoachHome = { ...PREVIEW_HOME_EMPTY, queue: ZERO_QUEUE };
const NO_QUEUE = { joinRequests: null, replies: null, overdueTasks: null, unackedPosts: null };
const ROUNDS_FAILED: ChCoachHome = { ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [], error: true } };
/** The week with nothing in it, and an event still coming up. */
const QUIET_WEEK: ChCoachHome = {
  ...PREVIEW_HOME,
  week: { ...PREVIEW_HOME.week, agenda: [], days: PREVIEW_HOME.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false, competitionType: null })) },
};

describe('Coach Home board: one card failed', () => {
  it('the card draws its own error body with Try again, and no banner', () => {
    draw(ROUNDS_FAILED);
    expect(code('CH-1209')).toBeNull();
    expect(mode('rounds')).toBe('failed');
    const rounds = tile('rounds');
    expect(rounds.textContent).toContain('Recent rounds didn’t load');
    expect(rounds.textContent).toContain('Posted rounds are safe.');
    expect(within(rounds).getByRole('button', { name: 'Try again' })).toBeTruthy();
    // The other cards answered and say so as normal.
    expect(mode('scoring')).toBe('ready');
    expect(slot()).toBe('ready');
    expect(tries()).toHaveLength(1);
  });

  it('Waiting on you says Nothing was lost, never a zero', () => {
    draw({ ...PREVIEW_HOME, queue: NO_QUEUE });
    expect(mode('queue')).toBe('failed');
    expect(tile('queue').textContent).toContain('Waiting on you didn’t load');
    expect(tile('queue').textContent).toContain('Nothing was lost.');
    expect(tile('queue').querySelector('.ch-h-total')).toBeNull();
    expect(code('CH-1209')).toBeNull();
  });

  it('Scoring says it didn’t load and that the rounds are safe', () => {
    render(<TeamScoringTile form={null} win="last10" fail="loud" phone={false} />);
    expect(tile('scoring').getAttribute('data-ch-mode')).toBe('failed');
    expect(tile('scoring').textContent).toContain('Scoring didn’t load');
    expect(tile('scoring').textContent).toContain('Your rounds are safe.');
    expect(within(tile('scoring')).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Coach Home board: two or more cards failed', () => {
  it('one banner for the page and a quiet "Didn’t load" on each card, with the one Try again on the banner', () => {
    draw({ ...ROUNDS_FAILED, queue: NO_QUEUE });
    const banner = code('CH-1209')!;
    expect(banner).not.toBeNull();
    expect(banner.textContent).toMatch(/recent rounds/i);
    expect(banner.textContent).toMatch(/waiting on you/i);
    for (const name of ['rounds', 'queue']) {
      expect(mode(name), name).toBe('failed');
      expect(tile(name).querySelector('.ch-h-tile__quiet')!.textContent, name).toBe('Didn’t load');
      expect(within(tile(name)).queryByRole('button', { name: 'Try again' }), name).toBeNull();
      expect(tile(name).textContent).not.toMatch(/safe|lost/);
    }
    expect(tries()).toHaveLength(1);
    expect(within(banner as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
    // A card whose read answered is untouched by the failures beside it.
    expect(mode('scoring')).toBe('ready');
  });

  it('a failed practice read counts with the others: Today’s plan goes quiet too', () => {
    draw({ ...PREVIEW_HOME, queue: NO_QUEUE }, { practice: { status: 'failed' } });
    expect(code('CH-1209')).not.toBeNull();
    expect(mode('plan')).toBe('failed');
    expect(tile('plan').querySelector('.ch-h-tile__quiet')!.textContent).toBe('Didn’t load');
    expect(mode('queue')).toBe('failed');
    expect(tries()).toHaveLength(1);
  });
});

describe('Coach Home board: offline', () => {
  it('says so under the head and keeps every card on the data it has', () => {
    draw(PREVIEW_HOME, { offline: true });
    const note = code('CH-1905')!;
    // A notice's title is a headline: it shows without its trailing full stop.
    expect(note.querySelector('.ch-notice__title')!.textContent).toBe('You’re offline. Reconnect, then try again');
    expect(slot()).toBe('ready');
    for (const name of ['scoring', 'rounds', 'week', 'queue']) expect(mode(name), name).toBe('ready');
    expect(tile('scoring').querySelector('.ch-h-line')).not.toBeNull();
    expect(tile('rounds').querySelector('.ch-h-rd.is-newest')).not.toBeNull();
  });

  it('is told when the browser loses its connection, and not otherwise', () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    const { unmount } = draw(PREVIEW_HOME);
    expect(code('CH-1905')).toBeNull();
    unmount();
    online.mockReturnValue(false);
    draw(PREVIEW_HOME);
    expect(code('CH-1905')!.querySelector('.ch-notice__title')!.textContent).toBe('You’re offline. Reconnect, then try again');
    expect(mode('scoring')).toBe('ready');
    online.mockRestore();
  });
});

describe('Coach Home board: empty cards', () => {
  it('each is an outline with a title line and a sentence, and no chevron or link of its own', () => {
    draw(NOTHING);
    expect(slot()).toBe('empty');
    for (const name of ['upnext', 'scoring', 'rounds', 'week']) {
      const t = tile(name);
      expect(t.getAttribute('data-ch-mode'), name).toBe('empty');
      expect(t.querySelector('.ch-h-tile__empty-line')!.textContent, name).not.toBe('');
      expect(t.querySelector('.ch-h-tile__empty-sentence')!.textContent, name).not.toBe('');
      expect(t.querySelector('.ch-h-tile__outline'), name).not.toBeNull();
      expect(t.querySelector('.ch-h-tile__go'), name).toBeNull();
      // Pressing the card itself does nothing: it is not a link, and its title row is not one.
      expect(t.closest('a'), name).toBeNull();
      expect(t.hasAttribute('data-ch-pressable'), name).toBe(false);
    }
    expect(tile('upnext').textContent).toContain('No events coming up');
    expect(tile('scoring').textContent).toContain('No scoring line yet');
  });

  it('Waiting on you, clear: on the desk the kinds it watches, each clear and none a link; on the phone its empty card', () => {
    const { unmount } = draw(NOTHING);
    const t = tile('queue');
    expect(t.textContent).toContain('Nothing waiting on you');
    expect([...t.querySelectorAll('.ch-h-q > li')].every((li) => li.textContent!.endsWith('Clear'))).toBe(true);
    expect(t.querySelector('a, button')).toBeNull();
    expect(t.hasAttribute('data-ch-pressable')).toBe(false);
    unmount();
    phone.on = true;
    draw(NOTHING);
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('empty');
    expect(tile('queue').textContent).toContain('Nothing waiting on you');
    expect(tile('queue').querySelector('a, button')).toBeNull();
  });

  it('on the desk Invite players sits once, on Team scoring; New event is the head’s, never a card’s', () => {
    draw(NOTHING);
    const links = [...document.querySelectorAll('.ch-h-tile__empty a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/golf/dashboard/roster?invite=1']);
    expect(tile('scoring').contains(screen.getByRole('link', { name: 'Invite players' }))).toBe(true);
    const adds = screen.getAllByRole('link', { name: /^New event/ });
    expect(adds).toHaveLength(1);
    expect(adds[0]!.closest('header')).not.toBeNull();
  });

  it('on the phone the actions come once each, in reading order: Up next New event, Today’s plan, Scoring Invite players', () => {
    phone.on = true;
    draw(NOTHING, { practice: previewHomePractice('none') });
    expect(tile('plan').getAttribute('data-ch-mode')).toBe('empty');
    const hrefs = [...document.querySelectorAll('.ch-h-tile__empty a')].map((a) => [a.closest('[data-tile]')!.getAttribute('data-tile'), a.getAttribute('href')]);
    expect(hrefs).toEqual([
      ['upnext', '/golf/dashboard/calendar?new=1'],
      ['plan', '/golf/dashboard/practice?new=1'],
      ['scoring', '/golf/dashboard/roster?invite=1'],
    ]);
    // This week and Recent rounds are outlines with no button of their own: the page already offers each action.
    expect(within(tile('week')).queryByRole('link')).toBeNull();
    expect(within(tile('rounds')).queryByRole('link')).toBeNull();
  });

  it('Recent rounds offers Invite players when Team scoring has its line but the roster is empty', () => {
    phone.on = true;
    const data: ChCoachHome = { ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [] }, leaderboard: { ...PREVIEW_HOME.leaderboard, rows: [], rosterSize: 0, error: false } };
    draw(data);
    expect(mode('scoring')).toBe('ready');
    expect(mode('rounds')).toBe('empty');
    const invites = screen.getAllByRole('link', { name: 'Invite players' });
    expect(invites).toHaveLength(1);
    expect(tile('rounds').contains(invites[0]!)).toBe(true);
  });

  it('This week offers New event on the phone when Up next has an event and so does not carry it', () => {
    phone.on = true;
    draw(QUIET_WEEK);
    expect(slot()).toBe('ready');
    expect(mode('week')).toBe('empty');
    const adds = screen.getAllByRole('link', { name: /^New event/ });
    expect(adds).toHaveLength(1);
    expect(tile('week').contains(adds[0]!)).toBe(true);
    expect(adds[0]!.getAttribute('href')).toBe('/golf/dashboard/calendar?new=1');
  });

  it('a roster that did not load is not an empty roster: no Invite players', () => {
    draw({ ...NOTHING, leaderboard: { ...NOTHING.leaderboard, error: true } });
    expect(screen.queryByRole('link', { name: 'Invite players' })).toBeNull();
  });
});

describe('Coach Home board: Today’s plan', () => {
  it('is a card when the team has practice, and a team without it has no Today’s plan and no gap where it was', () => {
    draw(PREVIEW_HOME, { practice: previewHomePractice('published') });
    expect(tile('plan')).not.toBeNull();
    expect(document.querySelector('.ch-h-board')!.classList.contains('is-noplan')).toBe(false);
    cleanup();
    draw(PREVIEW_HOME, { practice: { status: 'unavailable' } });
    expect(tile('plan')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Today’s plan' })).toBeNull();
    expect(document.querySelector('.ch-h-board')!.classList.contains('is-noplan')).toBe(true);
  });
});

function slot() {
  return document.querySelector('[data-slot="upnext"]')!.getAttribute('data-ch-mode');
}

describe('Waiting on you category summary', () => {
  it('keeps the full list action and names every kind with its count, each opening the screen that holds it', () => {
    draw({ ...PREVIEW_HOME, queue: { joinRequests: 6, replies: { missing: 4, events: [] }, overdueTasks: 3, unackedPosts: 2 } });
    const queue = within(tile('queue'));
    expect(queue.getByRole('button', { name: 'Waiting on you: 15. Open the list' })).toBeTruthy();
    expect(queue.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Not accepted4', 'Join requests6', 'Tasks overdue3', 'Posts not acknowledged2',
    ]);
    expect(queue.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/golf/dashboard/calendar', '/golf/dashboard/roster?tab=requests', '/golf/dashboard/team-hub?tab=tasks', '/golf/dashboard/team-hub?tab=ann',
    ]);
  });

  it('a clear kind says so, one that didn’t load is never a zero, and the partial warning stays', () => {
    draw({ ...PREVIEW_HOME, queue: { ...ZERO_QUEUE, joinRequests: 2, overdueTasks: 1, unackedPosts: null } });
    const queue = within(tile('queue'));
    expect(queue.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Not acceptedClear', 'Join requests2', 'Tasks overdue1', 'Posts not acknowledgedDidn’t load']);
    expect(queue.getByText('Some items didn’t load')).toBeTruthy();
  });
});
