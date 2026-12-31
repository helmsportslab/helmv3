import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds: the rounds players never sent in (RND-C19), and players who left (RND-C37). */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

const make = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/tournaments-suggest', () => ({ createTournamentFromRounds: make }));

import './dialog-polyfill';
import type { ChTeamRounds } from '../data/team-rounds-shape';
import type { ChUnsentRound } from '../data/unsent-rounds';
import { FORMER_MEMBER } from '../lib/person-fallback';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { TeamRounds } from '../screens/rounds/TeamRounds';

const page = (data: ChTeamRounds, initial?: Parameters<typeof TeamRounds>[0]['initial']) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" initial={initial} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>
);
const show = (data: ChTeamRounds, initial?: Parameters<typeof TeamRounds>[0]['initial']) => render(page(data, initial));

const loaded = previewTeamRounds('loaded');
const who = loaded.players[0]!;
const unsent = (id: string, over: Partial<ChUnsentRound> = {}): ChUnsentRound => ({
  id, playerId: who.id, player: who.name, date: '2026-12-14', course: 'Pines', kind: 'qualifier', event: 'Fall qualifier', qualifierId: 'q1', qualifierRound: 2, scored: 18, holes: 18, ...over,
});

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  make.mockReset();
});
afterEach(cleanup);

describe('Not sent in', () => {
  it('names the player, the event and how much of the card is filled in', () => {
    show({ ...loaded, unsent: [unsent('u1')] });
    const list = screen.getByRole('list', { name: 'Not sent in, 1 round' });
    expect(within(list).getByText(who.name)).toBeTruthy();
    expect(within(list).getByText('Fall qualifier, round 2, Pines, Dec 14')).toBeTruthy();
    expect(list.textContent).toContain('18 of 18 holes');
  });

  it('shows before anyone has posted a round, and nothing at all when there are none', () => {
    const { unmount } = show({ ...previewTeamRounds('empty'), unsent: [unsent('u1')] });
    expect(screen.getByRole('list', { name: 'Not sent in, 1 round' })).toBeTruthy();
    expect(screen.getByText('No rounds yet')).toBeTruthy();
    unmount();
    show({ ...loaded, unsent: [] });
    expect(screen.queryByText('Not sent in')).toBeNull();
  });

  it('shows five and the rest on a press; a failed read is said, never read as none', () => {
    const { unmount } = show({ ...loaded, unsent: Array.from({ length: 7 }, (_, i) => unsent(`u${i}`)) });
    const rows = () => screen.getAllByRole('list', { name: /^Not sent in, 7 rounds/ }).flatMap((l) => within(l).getAllByRole('listitem')).length;
    expect(rows()).toBe(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(rows()).toBe(7);
    // The same button folds it back, so a keyboard or VoiceOver never loses its place.
    const fewer = screen.getByRole('button', { name: 'Show fewer', expanded: true });
    fireEvent.click(fewer);
    expect(screen.getByRole('button', { name: 'Show all 7', expanded: false })).toBe(fewer);
    expect(rows()).toBe(5);
    unmount();
    show({ ...loaded, unsent: null });
    expect(document.querySelector('[data-ch-code="CH-11936"]')).not.toBeNull();
  });
});

describe('a player who left', () => {
  it('RND-C37: the history shows with nobody left on the roster', () => {
    const list = loaded.rounds.list.slice(0, 1).map((r) => ({ ...r, player: FORMER_MEMBER, former: true }));
    show({ ...loaded, players: [], events: [], rounds: { list, error: false } }, { view: 'all' });
    expect(screen.queryByText('No players on the team yet')).toBeNull();
    expect(screen.getAllByText(FORMER_MEMBER).length).toBeGreaterThan(0);
  });
});

describe('RND-C36: tournament rounds that belong to no event', () => {
  const suggestion = { key: 'k', course: 'Pines', start: '2026-10-05', end: '2026-10-06', playerIds: ['a', 'b', 'c', 'd', 'e'], players: ['Ann A', 'Ben B', 'Cole C', 'Dee D', 'Eli E'], roundIds: ['1', '2', '3', '4', '5'] };
  const ask = 'Was this a tournament?';

  it('asks once, naming who played, and one press makes the event with those rounds', async () => {
    make.mockResolvedValue({ success: true, data: { id: 't9', name: 'Tournament at Pines' } });
    show({ ...loaded, suggestion });
    expect(screen.getByText(/Ann, Ben, Cole and 2 more posted 5\u00a0?\s?tournament\s?rounds at Pines, Oct 5–6/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make the event' }));
    // "Made" stays on the button for a moment, then the card folds away (plan, section 7).
    await waitFor(() => expect(document.querySelector('[data-ctl="CTL-P011-199"]')!.textContent).toContain('Made'));
    expect(screen.getByText('Tournament at Pines is set up')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(ask)).toBeNull(), { timeout: 4000 });
    expect(make).toHaveBeenCalledExactlyOnceWith(suggestion.roundIds);
  });

  it('still says Made and folds away when the page comes back without the question', async () => {
    make.mockResolvedValue({ success: true, data: { id: 't9', name: 'Tournament at Pines' } });
    const { rerender } = show({ ...loaded, suggestion });
    fireEvent.click(screen.getByRole('button', { name: 'Make the event' }));
    rerender(page({ ...loaded, suggestion: null }));
    await waitFor(() => expect(document.querySelector('[data-ctl="CTL-P011-199"]')!.textContent).toContain('Made'));
    await waitFor(() => expect(screen.queryByText(ask)).toBeNull(), { timeout: 4000 });
    expect(document.querySelector('.ch-trl-askbox')).toBeNull();
  });

  it('stays, and says so, when the event wasn’t made', async () => {
    make.mockResolvedValue({ success: false, error: 'down' });
    show({ ...loaded, suggestion });
    fireEvent.click(screen.getByRole('button', { name: 'Make the event' }));
    await waitFor(() => expect(screen.getByText('Couldn’t make the event')).toBeTruthy());
    expect(screen.getByText(ask)).toBeTruthy();
  });

  it('Not one event is remembered and writes nothing', async () => {
    const { unmount } = show({ ...loaded, suggestion });
    fireEvent.click(screen.getByRole('button', { name: 'Not one event' }));
    // The card folds away first (plan, section 7).
    await waitFor(() => expect(screen.queryByText(ask)).toBeNull());
    unmount();
    show({ ...loaded, suggestion });
    expect(screen.queryByText(ask)).toBeNull();
    expect(make).not.toHaveBeenCalled();
  });
});
