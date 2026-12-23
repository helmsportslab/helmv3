import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { PREVIEW_PLAYER_HOME, PREVIEW_PLAYER_HOME_EMPTY, PREVIEW_PLAYER_HOME_NO_ROUNDS } from '../../../preview/fixtures-player-home';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { PlayerHome, isPlayerFirstRun } from '../PlayerHome';
import { postRoundHref } from '../player-links';

afterEach(cleanup);

const show = (data: typeof PREVIEW_PLAYER_HOME) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <PlayerHome data={data} now={PREVIEW_HOME_NOW} />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
const tile = (name: string) => document.querySelector<HTMLElement>(`[data-tile="${name}"]`)!;

/**
 * RD-002 replaced Home's first-run and no-rounds pages (staging, 16 Nov 2026: the old welcome asked for a first round while its only
 * button was Add classes) with a board whose every card has its own empty state. A player with no rounds sees Your rounds say so, and
 * a player with nothing at all is greeted "Welcome to the team"; no page of its own stands in for the board.
 */
describe('a player with no rounds yet', () => {
  it('sees the loaded Home with Your rounds as its own empty card, and the rest of their week as it is', () => {
    expect(isPlayerFirstRun(PREVIEW_PLAYER_HOME_NO_ROUNDS)).toBe(false);
    show(PREVIEW_PLAYER_HOME_NO_ROUNDS);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, Theo');
    const rounds = tile('rounds');
    expect(rounds.getAttribute('data-ch-mode')).toBe('empty');
    expect(within(rounds).getByRole('heading', { level: 2, name: 'Your rounds' })).toBeTruthy();
    expect(rounds.textContent).toContain('No rounds posted yet this season');
    expect(rounds.textContent).toContain('Your newest round appears here as soon as you post it, hole by hole when it’s 18.');
    // Its outline is the real strip, empty: 18 hollow marks and no figure that isn't "No data".
    expect(rounds.querySelectorAll('.ch-h-strip.is-empty .ch-h-strip__m[data-mark="open"]')).toHaveLength(18);
    // Your rounds has no button of its own: Scoring carries the one first-round button, and New round is in the head.
    expect(within(rounds).queryAllByRole('link')).toHaveLength(0);
    expect(within(rounds).queryAllByRole('button')).toHaveLength(0);
    // The team's events are still there to read.
    expect(tile('upnext').getAttribute('href')).toContain('/golf/dashboard/calendar');
    expect(tile('week').getAttribute('data-ch-mode')).toBe('ready');
    expect(tile('scoring').getAttribute('data-ch-mode')).toBe('empty');
  });

  it('offers one "Post your first round", on the Scoring card (HOME-C12)', () => {
    show(PREVIEW_PLAYER_HOME_NO_ROUNDS);
    const starts = screen.getAllByRole('link', { name: 'Post your first round' });
    expect(starts).toHaveLength(1);
    expect(starts[0]!.getAttribute('href')).toBe(postRoundHref());
    expect(tile('scoring').contains(starts[0]!)).toBe(true);
    // The card's sentence and its button ask for the same thing once.
    expect(tile('scoring').querySelectorAll('a, button')).toHaveLength(1);
  });

  it('has no such button once a round is posted, however short, or when the rounds did not load', () => {
    show({ ...PREVIEW_PLAYER_HOME_NO_ROUNDS, hasRounds: true });
    expect(screen.queryByRole('link', { name: 'Post your first round' })).toBeNull();
    cleanup();
    show({ ...PREVIEW_PLAYER_HOME_NO_ROUNDS, latest: { ...PREVIEW_PLAYER_HOME_NO_ROUNDS.latest, error: true } });
    expect(screen.queryByRole('link', { name: 'Post your first round' })).toBeNull();
  });

  it('names the coach’s newest post when nothing is waiting on the player, and opens Team Hub (HOME-C12)', () => {
    const asks = { rsvps: 0, acks: 0, tasksDue: 0, items: [], first: null, newestPost: { title: 'Bus leaves at 7:00', day: '2026-11-13' } };
    show({ ...PREVIEW_PLAYER_HOME_NO_ROUNDS, asks });
    const queue = tile('queue');
    expect(queue.getAttribute('data-ch-mode')).toBe('ready');
    expect(queue.textContent).toContain('Bus leaves at 7:00');
    expect(queue.textContent).toContain('Posted Fri, Nov 13');
    expect(queue.textContent).not.toContain('Nothing from your coach');
    expect(within(queue).getByRole('link').getAttribute('href')).toBe('/golf/dashboard/team-hub');
  });

  it('keeps New round in the head, where the old welcome named it, whenever round entry is on', () => {
    show(PREVIEW_PLAYER_HOME_NO_ROUNDS);
    const post = postRoundHref();
    if (post) expect(screen.getByRole('link', { name: 'Post your first round' }).getAttribute('href')).toBe(post);
    else expect(screen.queryByRole('link', { name: 'Post your first round' })).toBeNull();
  });
});

describe('a player with nothing yet: the first run', () => {
  it('is greeted "Welcome to the team" over the board, each card empty, and no first-run page stands in for it', () => {
    expect(isPlayerFirstRun(PREVIEW_PLAYER_HOME_EMPTY)).toBe(true);
    show(PREVIEW_PLAYER_HOME_EMPTY);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to the team');
    for (const name of ['upnext', 'scoring', 'rounds', 'week', 'queue']) expect(tile(name).getAttribute('data-ch-mode'), name).toBe('empty');
    // The pages RD-002 removed: no first-run main, no CH-2312 welcome block, no wording that sent the player to a page of their own.
    expect(document.querySelector('.ch-h-main--first')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-2312"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Post your first round with New round|Your stats start with the first round you post/);
    // The head still has the player's two keys.
    expect(screen.getByRole('link', { name: 'Message coach' })).toBeTruthy();
  });

  it('is greeted the same on the phone', () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    try {
      show(PREVIEW_PLAYER_HOME_EMPTY);
      expect(document.querySelector('.ch-h-bhead h1')!.textContent).toBe('Welcome to the team');
      expect(document.querySelectorAll('.ch-h-tile.is-empty').length).toBeGreaterThanOrEqual(4);
    } finally {
      window.matchMedia = real;
    }
  });
});
