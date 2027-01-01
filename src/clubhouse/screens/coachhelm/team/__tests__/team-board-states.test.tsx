import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
const phone = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: phone, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));

import type { ChTeamBoardData } from '../../../../data/coachhelm-team-shape';
import { PREVIEW_TEAM_BOARD } from '../../../../preview/fixtures-coachhelm-team';
import { ToastProvider } from '../../../../ui/Toast';
import { SpotCard } from '../SpotCard';
import { TeamBoard } from '../TeamBoard';
import { PreviewCoachHelmTeam } from '../../../../preview/PreviewCoachHelmTeam';

/** W-TEAM-6, W-TEAM-14, W-TEAM-15: the spot's pattern line, the addresses that open a sheet, and a part that is off or failed. */

const BOARD = '/golf/dashboard/coachhelm';
const GONE = 'This read isn’t on the board anymore';
const ui = (props: Partial<Parameters<typeof TeamBoard>[0]> & { data?: ChTeamBoardData } = {}) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <TeamBoard data={PREVIEW_TEAM_BOARD} {...props} />
    </ToastProvider>
  </LazyMotion>
);

beforeEach(() => {
  window.history.replaceState(null, '', BOARD);
  // Reduce Motion skips the ball's flight, which measures an SVG path jsdom can't.
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('prefers-reduced-motion'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  phone.mockReturnValue(false);
  cleanup();
});

it.each([false, true])('navigates from the page title to peer card headings (phone %s)', (mobile) => {
  phone.mockReturnValue(mobile);
  render(ui({ initialStation: 'putting' }));
  expect(screen.getByRole('heading', { name: 'Putting', level: 2 })).toBeTruthy();
  const levels = screen.getAllByRole('heading').map((el) => Number(el.tagName.slice(1)));
  expect(levels[0]).toBe(1);
  levels.slice(1).forEach((level, i) => expect(level).toBeLessThanOrEqual(levels[i]! + 1));
});

describe('the spot pattern line (W-TEAM-6)', () => {
  const spot = (over: Partial<ChTeamBoardData>) =>
    render(
      <LazyMotion features={domAnimation}>
        <SpotCard data={{ ...PREVIEW_TEAM_BOARD, patterns: [], ...over } as ChTeamBoardData} station="approach" onRead={() => {}} onPlayer={() => {}} />
      </LazyMotion>,
    );
  const NONE = /No shared pattern here yet/;

  it('with no retry passed in, a failed board refreshes itself: the live route has no function to give it (FID-TEAM-1)', () => {
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, players: { list: [], error: true } } }));
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('a failed players read is one card: the notice holds Re-check, with no second card (#2859)', () => {
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, record: undefined, players: { list: [], error: true } } as ChTeamBoardData }));
    const failed = document.querySelector('.ch-htb-failed')!;
    expect(failed.textContent).toContain('The team’s reads didn’t load');
    expect(failed.querySelector('.recfoot')).not.toBeNull();
    expect(document.querySelector('.ch-htb-orphan-rck')).toBeNull();
  });

  it('a failed read says it did not load, never that there is no pattern', () => {
    spot({ patternsStatus: 'failed' });
    expect(screen.getByText('This part didn’t load')).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it('with no row gives the needs-three line', () => {
    spot({ patternsStatus: 'ok' });
    expect(screen.getByText(NONE)).toBeTruthy();
  });
});

describe('addresses that open a sheet (W-TEAM-14)', () => {
  it('an insight not on the board opens the gone card, once, and the address is cleaned', async () => {
    window.history.replaceState(null, '', `${BOARD}?open=read&insight=nope`);
    const replace = vi.spyOn(window.history, 'replaceState');
    render(ui({ initialInsight: 'nope' }));
    expect(await screen.findByText(GONE)).toBeTruthy();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
    replace.mockRestore();
  });

  it('a player not on the board leaves the plain board, with the address cleaned', async () => {
    window.history.replaceState(null, '', `${BOARD}?player=nope`);
    render(ui({ initialPlayer: 'nope' }));
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.queryByText(GONE)).toBeNull();
    expect(screen.queryByRole('link', { name: /’s page/ })).toBeNull();
  });

  it('a player on the board opens their sheet', async () => {
    const p = PREVIEW_TEAM_BOARD.players.list[0]!;
    window.history.replaceState(null, '', `${BOARD}?player=${p.id}`);
    render(ui({ initialPlayer: p.id }));
    expect(await screen.findByRole('link', { name: new RegExp(`Open ${p.first}’s page`) })).toBeTruthy();
  });

  it('the sheet leads with one line and the way into the file, and never repeats the file’s own section (its glance: team-detail.test.tsx)', async () => {
    const p = PREVIEW_TEAM_BOARD.players.list.find((x) => x.rounds > 0)!;
    window.history.replaceState(null, '', `${BOARD}?player=${p.id}`);
    render(ui({ initialPlayer: p.id }));
    const open = await screen.findByRole('link', { name: new RegExp(`Open ${p.first}’s page`) });
    expect(open.getAttribute('href')).toContain(p.id);
    expect(screen.queryByText(`Where ${p.first} gains and loses`)).toBeNull();
    expect(screen.getByText(new RegExp(`${p.rounds} rounds? · .* a round to Tour`))).toBeTruthy();
  });
});

describe('a part off or failed (W-TEAM-15)', () => {
  it('off: the record card is absent, not empty', () => {
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, record: undefined } as ChTeamBoardData }));
    expect(document.querySelector('[data-ch-team-card="work"]')).not.toBeNull();
    expect(screen.queryByText('Track record unavailable right now')).toBeNull();
  });

  it('failed: the record says so with no number, and the rest of the board draws', () => {
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, record: { status: 'failed' } } as ChTeamBoardData }));
    expect(screen.getByText('Track record unavailable right now')).toBeTruthy();
    expect(document.querySelector('[data-ch-team-card="work"]')).not.toBeNull();
  });

  it('a failed brief says Working on did not load, and Try again calls back', async () => {
    const onRetry = vi.fn();
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, brief: { status: 'failed' } } as ChTeamBoardData, onRetry }));
    const card = document.querySelector('[data-ch-team-card="work"]') as HTMLElement;
    expect(card.textContent).toContain('This part didn’t load');
    card.querySelector('button')?.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('the board’s counts and windows say only what they are (one number, one source)', () => {
  it('rounds from last season still draw the hole, under words that never call them this season', () => {
    // 1 August: every counted round in the rolling year is from before the season, so the season's count is none.
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, teamTotal: { ...PREVIEW_TEAM_BOARD.teamTotal, rounds: 40, seasonRounds: 0 }, course: { ...PREVIEW_TEAM_BOARD.course, history: null } } }));
    const text = document.body.textContent ?? '';
    // The head's words for this count are `boardRoundsWords` (one-team-figure.test.ts): "no rounds yet this season".
    expect(text).not.toMatch(/\d+ rounds this season/);
    // The hole is drawn (it reads each player's last ten, across seasons) and says that window.
    expect(text).toContain('Each player’s last 10');
    expect(document.querySelector('[data-ch-team-card="hole"]')).not.toBeNull();
  });

  it('Team against Tour says all time: it reads standing rows, not the season’s rounds', () => {
    render(ui({ initialStation: 'course' }));
    const text = document.body.textContent ?? '';
    expect(text).toContain('Team against Tour · all time');
    expect(text).not.toContain('Team against Tour · this season');
  });

  it('the Tour comparison streams on its own (N13-13): the rows wait as their shape, and land without holding the hole', async () => {
    let land: (rows: ChTeamBoardData['course']['against']) => void = () => {};
    const against = new Promise<Awaited<ChTeamBoardData['course']['against']>>((r) => {
      land = r as typeof land;
    });
    const rows = await Promise.resolve(PREVIEW_TEAM_BOARD.course.against);
    await act(async () => {
      render(ui({ initialStation: 'course', data: { ...PREVIEW_TEAM_BOARD, course: { ...PREVIEW_TEAM_BOARD.course, against } } }));
    });
    expect(document.querySelector('[data-ch-team-card="hole"]')).not.toBeNull();
    expect(screen.getByLabelText('Loading the Tour comparison')).toBeTruthy();
    await act(async () => {
      land(rows);
      await against;
    });
    await waitFor(() => expect(screen.queryByLabelText('Loading the Tour comparison')).toBeNull());
    expect(document.body.textContent).toContain('Team against Tour · all time');
  });

  it('a Tour comparison whose read failed says so in its own place, not as an empty card', async () => {
    const against = Promise.resolve(null);
    await act(async () => {
      render(ui({ initialStation: 'course', data: { ...PREVIEW_TEAM_BOARD, course: { ...PREVIEW_TEAM_BOARD.course, against } } }));
      await against;
    });
    expect(await screen.findByText('This part didn’t load')).toBeTruthy();
  });
});

describe('the preview’s crowded board, staging’s shape on the owner’s walk (W9 to W11, 11 Nov)', () => {
  it('folds Putting’s extra coins into "+3", draws one picture in three This week rows at their end, and one row for a shared focus', () => {
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <PreviewCoachHelmTeam state="crowded" />
        </ToastProvider>
      </LazyMotion>,
    );
    expect([...document.querySelectorAll('.scn.is-more')].map((g) => g.textContent)).toEqual(['+3']);
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-ch-team-card="today"] .tile')];
    expect(tiles).toHaveLength(3);
    expect(tiles.map((t) => !!t.querySelector('.tv'))).toEqual([false, true, false]);
    for (const t of tiles) expect(t.firstElementChild?.classList.contains('tt')).toBe(true);
    const work = document.querySelector('[data-ch-team-card="work"]') as HTMLElement;
    // Ten focus areas and the fixture's one proposal, which has no target yet and so no bar.
    expect(work.querySelector('.meta')!.textContent).toBe('11 focus areas');
    expect(work.querySelectorAll('.wk.is-shared')).toHaveLength(1);
    expect(work.querySelectorAll('.tgtbar')).toHaveLength(2);
    // The stored "Eli: …" titles read without the name beside Eli's coin.
    expect(document.body.textContent).not.toMatch(/(\w+): \1: /);
  });
});

describe('why the hole’s figures sit below zero (Q1, owner 12 Nov 2026)', () => {
  const said = (tour: 'pga' | 'lpga' | undefined) => {
    render(ui({ data: { ...PREVIEW_TEAM_BOARD, team: { ...PREVIEW_TEAM_BOARD.team, sgTour: tour } } as ChTeamBoardData }));
    const foot = document.querySelector('[data-ch-team-card="hole"] .hfoot')!.textContent ?? '';
    const all = document.body.textContent ?? '';
    cleanup();
    return { foot, times: all.split('below zero is normal for nearly everyone else').length - 1 };
  };
  it('says it once, under the hole, naming the team’s own Tour, or no tour when the team row did not load', () => {
    expect(said('pga')).toEqual({ foot: expect.stringContaining('Measured against PGA Tour pros, so below zero is normal for nearly everyone else. Players stand where they lose most.'), times: 1 });
    expect(said('lpga').foot).toContain("Measured against the Tour, adjusted for the women’s game");
    expect(said(undefined).foot).toContain('Measured against Tour pros');
  });

  // #2860: the desk opened on the hole card with its h1 hidden (1 × 1 px), so the only visible name was the 14 px top-bar label.
  it('the desk draws a visible page head: the CoachHelm title and the team scope as its meta line', () => {
    render(ui());
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe('CoachHelm');
    expect(h1.classList.contains('ch-sr-only')).toBe(false);
    expect(h1.closest('header')?.textContent).toContain(PREVIEW_TEAM_BOARD.team.name);
  });

  // F-0024 (audit, 13 Nov 2026): the desk's hint said "Tap a spot" to a mouse. One verb that is right for a mouse, a trackpad and an
  // iPad that gets the desk layout.
  it('the desk’s hint under the hole names no input', () => {
    const { foot } = said('pga');
    expect(foot).toMatch(/Choose a spot$/);
    expect(foot).not.toMatch(/\bTap\b/);
  });
});
