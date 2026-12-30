import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, RD-004: the live round as a green feature card (CH-11932 to CH-11934), in place of the shared Live now band. */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

// The feed's own reads, for the tests that let the clock run; the rest are frozen and never read.
const feed = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('../live/channel', async (original) => ({ ...(await original<typeof import('../live/channel')>()), joinLiveTopic: () => () => {} }));
vi.mock('../live/live-queries', async (original) => ({ ...(await original<typeof import('../live/live-queries')>()), fetchLiveSnapshot: feed.read }));

import './dialog-polyfill';
import { PREVIEW_TEAM_LIVE_NOW, PREVIEW_TEAM_ROUNDS_LIVE, previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import type { LiveSnapshot } from '../live/model';
import { LiveEventCard, liveEventLanes, liveLaneScope, liveLine } from '../screens/rounds/LiveEventCard';
import { TeamRounds } from '../screens/rounds/TeamRounds';

const page = (live: LiveSnapshot, initial?: Parameters<typeof TeamRounds>[0]['initial'], data = previewTeamRounds('live'), liveNow: number | null = PREVIEW_TEAM_LIVE_NOW) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" live={live} liveNow={liveNow ?? undefined} initial={initial} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe('the live card in the feature slot', () => {
  it('shows the kicker, pill, name, course line, a row per player and the foot', () => {
    page(PREVIEW_TEAM_ROUNDS_LIVE);
    const card = screen.getByRole('region', { name: 'Duke Winter Kickoff, live' });
    expect(card.textContent).toContain('Live · Round 1 of 2');
    expect(card.textContent).toContain('Tournament');
    expect(card.querySelector('h2')!.textContent).toBe('Duke Winter Kickoff');
    expect(card.querySelector('[data-ch-code="CH-11933"]')!.textContent).toBe('Lonnie Poole Golf Course · team +1 counting four, thru 9 to 16');
    const rows = [...card.querySelectorAll('.ch-trb-lane')].map((r) => r.textContent);
    expect(rows).toEqual(['Theo thru 14 −2', 'Owen thru 16 E', 'Cole thru 11 +1', 'Dylan thru 9 +2', 'Tyler thru 12 +3']);
    // Each name opens that player on Live.
    expect([...card.querySelectorAll('a.ch-trb-lane')].map((a) => a.getAttribute('href'))).toEqual(['theo', 'owen', 'cole', 'dylan', 'tyler'].map((p) => `/golf/dashboard/live?player=${p}`));
    expect(card.querySelector('.ch-trb-lane__par.is-under')!.textContent).toBe('−2');
    expect(card.querySelector('[data-ch-code="CH-11934"]')!.textContent).toBe('Updates as each hole is posted');
    // The old shared band is not drawn beside it, and the event has no board of its own.
    expect(document.querySelector('.ch-lv-card')).toBeNull();
    expect(document.querySelectorAll('.ch-trb-feat')).toHaveLength(1);
  });

  it('the dot is the shared pulse (three beats, then rest) and the newest finished event becomes the first ordinary board', () => {
    page(PREVIEW_TEAM_ROUNDS_LIVE);
    expect(document.querySelector('.ch-trb-livedot.ch-pulse')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Fall Finale' })).toBeTruthy();
  });

  it('hides when a picked player is not on the course, and the newest finished event takes the feature slot', () => {
    page(PREVIEW_TEAM_ROUNDS_LIVE, { player: 'luca' });
    expect(screen.queryByRole('region', { name: /live$/ })).toBeNull();
    expect(document.querySelector('.ch-trb-feat')).not.toBeNull();
  });

  it('draws the live event\'s own board when the card is hidden for a picked player who is not on the course', () => {
    const base = previewTeamRounds('live');
    const [liveEvent, finished] = base.events;
    const onCourse = new Set(PREVIEW_TEAM_ROUNDS_LIVE.lanes.map((l) => l.playerId));
    // A player not on the course who has a card on the live event's board (a round of it already posted).
    const luca = base.players.find((p) => !onCourse.has(p.id))!.id;
    const data = { ...base, events: [{ ...liveEvent!, board: [{ ...finished!.board[0]!, playerId: luca }] }, ...base.events.slice(1)] };
    page(PREVIEW_TEAM_ROUNDS_LIVE, { player: luca }, data);
    expect(screen.queryByRole('region', { name: /live$/ })).toBeNull();
    expect(screen.getAllByRole('heading', { name: 'Duke Winter Kickoff' }).length).toBeGreaterThan(0);
  });

  it('keeps the card for a picked player who is on the course', () => {
    page(PREVIEW_TEAM_ROUNDS_LIVE, { player: 'theo' });
    expect(screen.getByRole('region', { name: 'Duke Winter Kickoff, live' })).toBeTruthy();
  });
});

describe('scoping the card to one event', () => {
  it('keeps each lane on its own event: a qualifier by its id, tournament rounds together', () => {
    const lanes = PREVIEW_TEAM_ROUNDS_LIVE.lanes;
    const [a, b] = lanes.filter((l) => l.phase === 'on_course' && l.roundType !== 'practice');
    const other = { ...b!, roundType: 'qualifier' as const, qualifierId: 'q-other', qualifierRound: 1 };
    const snap: LiveSnapshot = { ...PREVIEW_TEAM_ROUNDS_LIVE, lanes: [{ ...a!, roundType: 'qualifier', qualifierId: 'q-main', qualifierRound: 1 }, other] };
    expect(liveEventLanes(snap, PREVIEW_TEAM_LIVE_NOW).map((l) => l.playerId)).toHaveLength(2);
    expect(liveEventLanes(snap, PREVIEW_TEAM_LIVE_NOW, 'q-main').map((l) => l.playerId)).toEqual([a!.playerId]);
    expect(liveEventLanes(snap, PREVIEW_TEAM_LIVE_NOW, 'q-other').map((l) => l.playerId)).toEqual([b!.playerId]);
    expect(liveEventLanes(snap, PREVIEW_TEAM_LIVE_NOW, 'tournament')).toEqual([]);
    expect(liveLaneScope({ qualifierId: null, roundType: 'tournament' })).toBe('tournament');
  });
});

describe('who the card counts and what it says (RND-C38)', () => {
  const out = PREVIEW_TEAM_ROUNDS_LIVE.lanes.filter((l) => l.phase === 'on_course' && l.roundType !== 'practice');

  it('drops a player not heard from for two hours, and goes when that was the last one', () => {
    const old = new Date(PREVIEW_TEAM_LIVE_NOW - 2 * 3_600_000).toISOString();
    const quiet = { ...out[0]!, heardAt: old, lastHoleAt: old };
    const snap = (lanes: LiveSnapshot['lanes']): LiveSnapshot => ({ ...PREVIEW_TEAM_ROUNDS_LIVE, lanes });
    expect(liveEventLanes(snap([quiet, ...out.slice(1)]), PREVIEW_TEAM_LIVE_NOW).map((l) => l.playerId)).not.toContain(quiet.playerId);
    page(snap([quiet]));
    expect(screen.queryByRole('region', { name: /live$/ })).toBeNull();
  });

  it('a qualifier has no team score: it names the low score still out there', () => {
    const lane = (name: string, toPar: number | null, thru = 9) => ({ ...out[0]!, name, toPar, thru });
    const four = [lane('Cole Reed', -2), lane('Theo Park', 0), lane('Owen Hall', 1), lane('Dylan Fox', 3)];
    expect(liveLine(four, 'qualifier')).toBe('Low on the course: Cole, −2');
    expect(liveLine([lane('Cole Reed', -2), lane('Theo Park', -2), lane('Owen Hall', 1)], 'qualifier')).toBe('Low on the course: Cole and Theo, −2');
    expect(liveLine([lane('Cole Reed', null), lane('Theo Park', null)], 'qualifier')).toBe('2 players on the course');
    expect(liveLine(four, 'tournament')).toBe('team +2 counting four, thru 9');
    expect(liveLine(four.slice(0, 3), 'tournament')).toBe('3 players on the course');
  });
});

describe('a failed live read', () => {
  it('with nothing to show says so (CH-2222); a card with lanes says it on the foot (CH-16604)', () => {
    const empty: LiveSnapshot = { ...PREVIEW_TEAM_ROUNDS_LIVE, lanes: [], error: true };
    const { unmount } = render(<LiveEventCard initial={empty} phone frozen />);
    expect(document.querySelector('[data-ch-code="CH-2222"]')).not.toBeNull();
    unmount();
    render(<LiveEventCard initial={{ ...PREVIEW_TEAM_ROUNDS_LIVE, error: true }} phone frozen />);
    expect(document.querySelector('.ch-trb-lane')).not.toBeNull();
    expect(document.querySelector('[data-ch-code="CH-16604"]')).not.toBeNull();
  });

  it('draws nothing when nobody is on the course and the read is fine', () => {
    const { container } = render(<LiveEventCard initial={{ ...PREVIEW_TEAM_ROUNDS_LIVE, lanes: [] }} phone frozen />);
    expect(container.innerHTML).toBe('');
  });
});

describe('the page follows the card’s own feed (RND-C38)', () => {
  /** Let the clock run, a minute at a time so each read is drawn before the next. */
  const minutes = async (n: number) => {
    for (let i = 0; i < n; i += 1) await act(() => vi.advanceTimersByTimeAsync(60_000));
  };
  const card = () => screen.queryByRole('region', { name: 'Duke Winter Kickoff, live' });
  /** What a read says at this moment: the same players, each heard from just now. */
  const heardNow = (lanes: LiveSnapshot['lanes'] = PREVIEW_TEAM_ROUNDS_LIVE.lanes): LiveSnapshot => {
    const at = new Date().toISOString();
    return { ...PREVIEW_TEAM_ROUNDS_LIVE, fetchedAt: at, lanes: lanes.map((l) => ({ ...l, heardAt: at, lastHoleAt: at })) };
  };
  const open = () => page(PREVIEW_TEAM_ROUNDS_LIVE, undefined, undefined, null);

  beforeEach(() => {
    vi.useFakeTimers({ now: PREVIEW_TEAM_LIVE_NOW });
    feed.read.mockReset();
    feed.read.mockImplementation(async () => heardNow());
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the card past 90 minutes while the players still report', async () => {
    open();
    await minutes(1);
    expect(card()).not.toBeNull();
    await minutes(100);
    expect(card()).not.toBeNull();
    expect(card()!.querySelectorAll('.ch-trb-lane').length).toBeGreaterThan(0);
  });

  it('draws it at once on a return to Events, from the last read and not the page’s first one', async () => {
    open();
    await minutes(100);
    fireEvent.click(screen.getByRole('radio', { name: 'Practice' }));
    expect(card()).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Events' }));
    expect(card()).not.toBeNull();
  });

  it('still goes when the players stop reporting', async () => {
    feed.read.mockImplementation(async () => ({ ...PREVIEW_TEAM_ROUNDS_LIVE, fetchedAt: new Date().toISOString() }));
    open();
    await minutes(1);
    expect(card()).not.toBeNull();
    await minutes(100);
    expect(card()).toBeNull();
  });
});
