import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, RD-004: the live round as a green feature card (CH-11932 to CH-11934), in place of the shared Live now band. */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import './dialog-polyfill';
import { PREVIEW_TEAM_LIVE_NOW, PREVIEW_TEAM_ROUNDS_LIVE, previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import type { LiveSnapshot } from '../live/model';
import { LiveEventCard, liveEventLanes, liveLaneScope } from '../screens/rounds/LiveEventCard';
import { TeamRounds } from '../screens/rounds/TeamRounds';

const page = (live: LiveSnapshot, initial?: Parameters<typeof TeamRounds>[0]['initial'], data = previewTeamRounds('live')) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" live={live} liveNow={PREVIEW_TEAM_LIVE_NOW} initial={initial} />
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
    expect(card.querySelector('[data-ch-code="CH-11933"]')!.textContent).toBe('Lonnie Poole Golf Course · team +1 counting four');
    const rows = [...card.querySelectorAll('.ch-trb-lane')].map((r) => r.textContent);
    expect(rows).toEqual(['Theothru 14−2', 'Owenthru 16E', 'Colethru 11+1', 'Dylanthru 9+2', 'Tylerthru 12+3']);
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
    expect(liveEventLanes(snap).map((l) => l.playerId)).toHaveLength(2);
    expect(liveEventLanes(snap, 'q-main').map((l) => l.playerId)).toEqual([a!.playerId]);
    expect(liveEventLanes(snap, 'q-other').map((l) => l.playerId)).toEqual([b!.playerId]);
    expect(liveEventLanes(snap, 'tournament')).toEqual([]);
    expect(liveLaneScope({ qualifierId: null, roundType: 'tournament' })).toBe('tournament');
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
