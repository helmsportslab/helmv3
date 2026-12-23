// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/lib/utils/emergency-save', () => ({ loadLatestEmergencySave: () => null }));

import type { ChUnfinishedRound } from '../../../data/rounds-shape';
import { PREVIEW_LIVE_NOW, PREVIEW_OWN_PLAYER_ID, PREVIEW_OWN_STATES } from '../../../preview/fixtures-live';
import { OwnLiveCard } from '../OwnLiveCard';

/** home-02: one card at the top of Home until the round is posted or discarded. */

const ID = '11111111-2222-4333-8444-555555555555';
const played = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i + 1, score: 4, par: 4 }));
const round = (n: number, over: Partial<ChUnfinishedRound> = {}): ChUnfinishedRound => ({
  id: ID, course: 'Hope Valley CC', tee: 'Blue tees', teeColor: 'blue', type: 'qualifier', holes: 18, date: '2026-10-07', played: played(n), toParThru: 0, nextHole: n < 18 ? n + 1 : null, readyToSubmit: n >= 18, ...over,
});
const today = new Date(PREVIEW_LIVE_NOW).toISOString().slice(0, 10);
const { snapshot: none } = PREVIEW_OWN_STATES.none!;
const { snapshot: playing, legs } = PREVIEW_OWN_STATES.practice!;
const lane = playing.lanes.find((l) => l.playerId === PREVIEW_OWN_PLAYER_ID)!;
const draw = (props: Partial<Parameters<typeof OwnLiveCard>[0]>) => render(<OwnLiveCard initial={none} playerId={PREVIEW_OWN_PLAYER_ID} legs={legs} frozen now={PREVIEW_LIVE_NOW} today={today} {...props} />);

afterEach(cleanup);

describe('Player Home · the round not posted yet (CH-16686, CH-16687, CH-16688)', () => {
  it('a round from five days ago with all 18 holes scored draws its course, its day and Post round', () => {
    const { container } = draw({ openRound: round(18) });
    expect(screen.getByRole('heading', { name: 'Ready to post' })).toBeTruthy();
    expect(container.textContent).toContain('Hope Valley CC');
    expect(container.textContent).toContain('Oct 7, all 18 holes scored, not posted yet');
    expect(screen.getByRole('link', { name: 'Post round' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${ID}`);
  });

  it('a half-played round says how many holes it has and offers Continue', () => {
    const { container } = draw({ openRound: round(7) });
    expect(screen.getByRole('heading', { name: 'Round not finished' })).toBeTruthy();
    expect(container.textContent).toContain('Oct 7, 7 of 18 holes scored');
    expect(screen.getByRole('link', { name: 'Continue' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Post round' })).toBeNull();
  });

  it('holes that didn’t load are not "0 holes"', () => {
    const { container } = draw({ openRound: round(0, { holesError: true }) });
    expect(container.textContent).toContain('Oct 7, scores didn’t load');
    expect(container.textContent).not.toContain('0 of 18');
  });

  it('today’s round comes first: one card, never two', () => {
    const { container } = draw({ initial: playing, openRound: round(18), today: lane.roundDate });
    expect(screen.getByRole('heading', { name: 'Round in progress' })).toBeTruthy();
    expect(container.querySelectorAll('.ch-lv-own')).toHaveLength(1);
  });

  it('today’s round with every hole in says Ready to post and Post round, not Resume', () => {
    const done = { ...lane, phase: 'finished' as const, thru: 18 };
    draw({ initial: { ...playing, lanes: [done] }, openRound: null, today: lane.roundDate });
    expect(screen.getByRole('heading', { name: 'Ready to post' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Post round' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Resume round' })).toBeNull();
  });

  it('never offers Post round for a finished round whose course and day already has a posted one', () => {
    const done = { ...lane, phase: 'finished' as const, thru: 18 };
    draw({ initial: { ...playing, lanes: [done] }, openRound: null, held: [lane.roundId], today: lane.roundDate });
    expect(screen.queryByRole('heading', { name: 'Ready to post' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Post round' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Resume round' })).toBeTruthy();
  });

  it('yesterday’s round is the saved round, not one in progress', () => {
    const old = { ...lane, roundDate: '2026-10-07', roundId: ID, heardAt: '2026-10-07T22:00:00Z', lastHoleAt: '2026-10-07T22:00:00Z' };
    draw({ initial: { ...playing, lanes: [old] }, openRound: round(9) });
    expect(screen.queryByRole('heading', { name: 'Round in progress' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Continue' })).toBeTruthy();
  });

  it('a round still being played after midnight stays the live card', () => {
    draw({ initial: { ...playing, lanes: [{ ...lane, roundDate: '2026-10-13', roundId: ID }] }, openRound: round(9) });
    expect(screen.getByRole('heading', { name: 'Round in progress' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Continue' })).toBeNull();
  });

  it('goes once the live read says the round was posted', () => {
    const posted = { ...lane, roundId: ID, phase: 'posted' as const };
    const { container } = draw({ initial: { ...playing, lanes: [posted] }, openRound: round(18) });
    expect(container.firstChild).toBeNull();
  });

  it('a failed live read still shows the round, and says the live rounds didn’t load', () => {
    const { container } = draw({ initial: { ...none, error: true }, openRound: round(18) });
    expect(screen.getByRole('link', { name: 'Post round' })).toBeTruthy();
    expect(container.querySelector('[data-ch-code="CH-2222"]')).toBeTruthy();
  });
});
