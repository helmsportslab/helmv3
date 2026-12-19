import { LazyMotion, domAnimation } from 'motion/react';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Round entry's plumbing (P011, Q-81): which addresses are Clubhouse's and which page draws them, the setup screen's
 * ports over the course library and the engine's `start(form)`, how the engines' notices become Clubhouse states,
 * and what the round does once it has posted (the tick, the review, the way out of a slow submit). The engines and the
 * screens are in round-entry-wiring.test.tsx and round-entry-continue.test.tsx.
 */

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  flag: { on: true },
  session: { current: null as unknown },
  tables: { current: {} as import('./supabase-fake').ChFakeTables },
  haptic: vi.fn(),
  getPlayerQualifiers: vi.fn(),
  getNextQualifierRoundNumber: vi.fn(),
  listCoursesStrict: vi.fn(),
  getRecentlyPlayedCourses: vi.fn(),
  getTeamSavedCourses: vi.fn(),
  getCourseDetail: vi.fn(),
  getTeeWithHoles: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(),
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('../lib/haptics', () => ({ haptic: mocks.haptic }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/lib/flags/is-enabled', () => ({ isFlagEnabled: () => mocks.flag.on }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(mocks.session.current) }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(mocks.tables));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({
  getPlayerQualifiers: (...args: unknown[]) => mocks.getPlayerQualifiers(...args),
  getNextQualifierRoundNumber: (...args: unknown[]) => mocks.getNextQualifierRoundNumber(...args),
}));
vi.mock('@/app/golf/actions/course-library', () => ({
  listCoursesStrict: (...args: unknown[]) => mocks.listCoursesStrict(...args),
  getRecentlyPlayedCourses: (...args: unknown[]) => mocks.getRecentlyPlayedCourses(...args),
  getTeamSavedCourses: (...args: unknown[]) => mocks.getTeamSavedCourses(...args),
  getCourseDetail: (...args: unknown[]) => mocks.getCourseDetail(...args),
  getTeeWithHoles: (...args: unknown[]) => mocks.getTeeWithHoles(...args),
}));
// The pages hand off to the screens: only which one, and with what, is read here.
vi.mock('@/clubhouse/routes/round-new', () => ({ ClubhouseNewRoundRoute: function ClubhouseNewRoundRoute() { return null; } }));
vi.mock('@/clubhouse/routes/round-continue', () => ({ ClubhouseContinueRoundRoute: function ClubhouseContinueRoundRoute() { return null; } }));
vi.mock('../screens/rounds/track/RoundTracking', () => ({
  RoundTracking: (props: { statusSlot?: ReactNode }) => <div data-testid="tracking">{props.statusSlot}</div>,
}));

import NewRoundPage from '@/app/golf/(dashboard)/dashboard/rounds/new/page';
import { PlayersOnlyRounds } from '@/clubhouse/shell/NotRebuilt';
import ContinueRoundPage from '@/app/golf/(dashboard)/dashboard/rounds/continue/[id]/page';
import { ClubhouseContinueRoundRoute } from '@/clubhouse/routes/round-continue';
import { ClubhouseNewRoundRoute } from '@/clubhouse/routes/round-new';
import { isRebuilt, rebuiltHref } from '../shell/nav';
import { useAction, type ActionCopy } from '../lib/use-action';
import { noticeToast, useRoundPorts } from '../screens/rounds/entry/ports';
import { POSTED_INK_DELAY_MS, POSTED_OPEN_MS, REVIEW_STUCK_MS, RoundRuntime, SUBMIT_SLOW_MS } from '../screens/rounds/entry/RoundRuntime';
import { cardHoles, monthDay, outcomeOf, recoveryFacts, summaryHoles, thrownReason, trackingRound, type ChRoundSession } from '../screens/rounds/entry/session';
import { libraryCourseWithTees, listCoursesRead, listTeesRead, placeParts, startRefusal, teeFrom, teeHolesRead, toStartForm } from '../screens/rounds/entry/setup-reads';
import { chReport } from '../lib/track';
// PMAC-03: the list is read by the route on the server now, with the same rules.
import { loadSetupQualifiers } from '../data/setup-qualifiers';
import type { ChSetupForm } from '../screens/rounds/setup/shape';
import { ClubhouseMarker } from '../shell/context';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`) as HTMLElement | null;
const ID = 'a0000000-0000-4000-8000-000000000001';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.flag.on = true;
  mocks.session.current = { userId: 'u1', role: 'player', player: { id: 'p1' }, coach: null };
  mocks.tables.current = {};
});
afterEach(() => vi.useRealTimers());

// ── Whose addresses these are ──

describe('112401 Round entry: the addresses (110105, 110109)', () => {
  it('110105 /rounds/new, /rounds/recover and /rounds/continue/[id] are a player’s in Clubhouse, and a coach’s are not', () => {
    expect([isRebuilt('/golf/dashboard/rounds/new', 'player'), isRebuilt('/golf/dashboard/rounds/new/', 'player')]).toEqual([true, true]);
    expect(isRebuilt(`/golf/dashboard/rounds/continue/${ID}`, 'player')).toBe(true);
    expect([isRebuilt('/golf/dashboard/rounds/new', 'coach'), isRebuilt(`/golf/dashboard/rounds/continue/${ID}`, 'coach')]).toEqual([false, false]);
    expect([isRebuilt('/golf/dashboard/rounds/continue', 'player'), isRebuilt('/golf/dashboard/rounds/continue/not-an-id', 'player'), isRebuilt('/golf/dashboard/rounds/new/x', 'player')]).toEqual([false, false, false]);
    // Recovery is rebuilt (swap audit F-02): where the engines send a submit that could not reach the server. A coach has none.
    expect([isRebuilt('/golf/dashboard/rounds/recover', 'player'), isRebuilt('/golf/dashboard/rounds/recover', 'coach')]).toEqual([true, false]);
  });

  it('110109 a round still being played opens in the rebuilt Continue: the controls that lead to round entry are drawn for a player, and never for a coach', () => {
    expect(rebuiltHref('/golf/dashboard/rounds/new', 'player')).toBe('/golf/dashboard/rounds/new');
    expect(rebuiltHref(`/golf/dashboard/rounds/continue/${ID}`, 'player')).toBe(`/golf/dashboard/rounds/continue/${ID}`);
    expect(rebuiltHref('/golf/dashboard/rounds/new', 'coach')).toBeNull();
  });
});

describe('Round entry: the pages', () => {
  it('110114 /rounds/new draws Clubhouse’s round for a player', async () => {
    const el = (await NewRoundPage()) as ReactElement<{ playerId: string }>;
    expect(el.type).toBe(ClubhouseNewRoundRoute);
    expect(el.props.playerId).toBe('p1');
  });

  it('/rounds/new tells a coach that only players log rounds', async () => {
    mocks.session.current = { userId: 'u2', role: 'coach', player: null, coach: { id: 'c1' } };
    const el = (await NewRoundPage()) as ReactElement;
    expect(el.type).not.toBe(ClubhouseNewRoundRoute);
    // Clubhouse's players-only state (CH-11390, GAP-R-11), never the retired Fairway page.
    expect(el.type).toBe(PlayersOnlyRounds);
  });

  const roundRow = { id: ID, player_id: 'p1', status: 'in_progress', course_name: 'Finley GC', course_id: null, tee_id: null, holes_played: 9, current_hole: 4, round_type: 'practice', round_date: '2026-10-14', updated_at: '2026-10-14T12:00:00.000Z', qualifier_id: null, qualifier_round_number: null, back_nine: null, draft_data: null, notes: null };
  const qualifierEntries = vi.fn(() => ({ data: [] }));
  function loaded() {
    mocks.tables.current = {
      golf_rounds: { data: roundRow },
      golf_holes: { data: [1, 2, 3].map((n) => ({ hole_number: n, par: 4, score: 4, putts: 2, fairway_hit: true, gir: true, penalty_strokes: 0, yardage: 380, up_and_down: null, sand_save: null })) },
      golf_shots: { data: [] },
      golf_qualifier_entries: qualifierEntries,
    };
  }

  it('110114 /rounds/continue/[id] hands the loaded round to Clubhouse, without a type editor or the qualifier reads', async () => {
    loaded();
    const el = (await ContinueRoundPage({ params: Promise.resolve({ id: ID }) })) as ReactElement<Record<string, unknown>>;
    expect(el.type).toBe(ClubhouseContinueRoundRoute);
    expect(el.props).toMatchObject({ roundId: ID, playerId: 'p1', startHoleIndex: 3, serverDataTimestamp: '2026-10-14T12:00:00.000Z' });
    expect((el.props.holes as unknown[]).length).toBe(9);
    expect((el.props.setupData as { courseName: string }).courseName).toBe('Finley GC');
    expect(el.props.roundTypeEditor).toBeUndefined();
    expect(qualifierEntries).not.toHaveBeenCalled();
  });

  // A round that is no longer in progress is the page's own case, decided before it draws anything:
  // rounds/continue/[id]/page.completed-round.test.tsx.
});

describe('Round entry: loading (CH-11407)', () => {
  it('CH-11407 each entry route’s loading is Clubhouse’s skeleton', async () => {
    const New = (await import('@/app/golf/(dashboard)/dashboard/rounds/new/loading')).default;
    const Continue = (await import('@/app/golf/(dashboard)/dashboard/rounds/continue/[id]/loading')).default;
    for (const Loading of [New, Continue]) {
      const inside = render(
        <ClubhouseMarker {...{ role: 'player' as const }}>
          <Loading />
        </ClubhouseMarker>,
      );
      expect(code('CH-11407')).not.toBeNull();
      inside.unmount();
    }
  });

  it('a round to continue loads in the tracking screen’s boxes, not the entry form’s (GAP-S-18)', async () => {
    const Continue = (await import('@/app/golf/(dashboard)/dashboard/rounds/continue/[id]/loading')).default;
    const { container } = render(
      <ClubhouseMarker {...{ role: 'player' as const }}>
        <Continue />
      </ClubhouseMarker>,
    );
    const main = container.querySelector('main[data-ch-code="CH-11407"]')!;
    expect(main.classList.contains('ch-rt')).toBe(true);
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.querySelector('.ch-rt-top')).not.toBeNull();
    expect(main.querySelector('.ch-rt-body .ch-rt-hero')).not.toBeNull();
    expect(main.querySelector('.ch-rt-panel .ch-rt-bar')).not.toBeNull();
    expect(container.querySelector('.ch-rd')).toBeNull();
  });
});

// ── useAction: what a round action needs beyond a plain toast ──

describe('Round entry: useAction options (CH-1903, CH-11007)', () => {
  function Probe({ result, copy }: { result: { success: boolean; error?: string }; copy: ActionCopy }) {
    const a = useAction('rounds.probe', async () => result, copy);
    return (
      <button type="button" onClick={() => void a.run()}>
        run
      </button>
    );
  }
  const shown = (result: { success: boolean; error?: string }, copy: Partial<ActionCopy>) => {
    render(
      <ToastProvider>
        <Probe result={result} copy={{ done: 'Done', failed: 'Couldn’t', code: 'CH-11007', ...copy }} />
      </ToastProvider>,
    );
    return userEvent.setup();
  };

  it('quiet says and ticks nothing, for a failure and for a success: another surface owns the outcome', async () => {
    const user = shown({ success: false, error: 'busy?' }, { quiet: true });
    await user.click(screen.getByRole('button', { name: 'run' }));
    expect(document.querySelector('.ch-toast')).toBeNull();
    expect(mocks.haptic).not.toHaveBeenCalled();
  });

  it('retry: false drops the action, and a string names it', async () => {
    const user = shown({ success: false, error: 'Nope.' }, { retry: false });
    await user.click(screen.getByRole('button', { name: 'run' }));
    await waitFor(() => expect(code('CH-11007')).not.toBeNull());
    // No action: its only button is the mouse's Dismiss.
    expect(within(code('CH-11007')!).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Dismiss notification']);
  });

  it('retry names the action', async () => {
    const user = shown({ success: false, error: 'Nope.' }, { retry: 'Start anyway' });
    await user.click(screen.getByRole('button', { name: 'run' }));
    await waitFor(() => expect(within(code('CH-11007')!).getByRole('button', { name: 'Start anyway' })).toBeTruthy());
  });

  it('111404 a run kept from a render that saw the action pending still runs once the action has settled (a toast’s Retry)', async () => {
    const kept: Array<() => Promise<unknown>> = [];
    let calls = 0;
    let release: () => void = () => undefined;
    function Kept() {
      const a = useAction(
        'rounds.kept',
        async () => {
          calls += 1;
          if (calls === 1) await new Promise<void>((resolve) => (release = resolve));
          return { success: true };
        },
        { done: 'Done', failed: 'Couldn’t' },
      );
      if (a.pending) kept.push(a.run);
      return (
        <button type="button" onClick={() => void a.run()}>
          run
        </button>
      );
    }
    render(
      <ToastProvider>
        <Kept />
      </ToastProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'run' }));
    await waitFor(() => expect(kept.length).toBeGreaterThan(0));
    release();
    await waitFor(() => expect(screen.getByText('Done')).toBeTruthy());
    await act(async () => {
      await kept[0]!();
    });
    expect(calls).toBe(2);
  });

  it('111404 two calls in one tick run the action once, before any render has seen it pending', async () => {
    let calls = 0;
    let go: () => Promise<unknown> = async () => undefined;
    function Twice() {
      const a = useAction(
        'rounds.twice',
        async () => {
          calls += 1;
          return { success: true };
        },
        { done: 'Done', failed: 'Couldn’t' },
      );
      go = a.run;
      return null;
    }
    render(
      <ToastProvider>
        <Twice />
      </ToastProvider>,
    );
    await act(async () => {
      await Promise.all([go(), go()]);
    });
    expect(calls).toBe(1);
  });

  it('offline follows the copy’s own reading, not only the browser’s', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const user = shown({ success: true }, { done: 'Done', offline: () => false });
    await user.click(screen.getByRole('button', { name: 'run' }));
    await waitFor(() => expect(screen.getByText('Done')).toBeTruthy());
    expect(code('CH-1903')).toBeNull();
  });
});

// ── The setup screen's ports ──

describe('Round entry: setup over the course library and the engine (ChSetupPorts)', () => {
  const course = (id: string, name: string, city = 'Chapel Hill', state = 'NC') => ({ id, name, city, state, total_par: 72 });

  it("a course card's photo is the uploaded one, else the bundled photo of the real course, else none (the picker's scene)", async () => {
    mocks.listCoursesStrict.mockResolvedValue([
      { ...course('u', 'Uploaded GC'), image_url: 'https://example.test/u.webp' },
      course('p', 'Pebble Beach Golf Links'),
      course('n', 'Nowhere Muni'),
    ]);
    mocks.getRecentlyPlayedCourses.mockResolvedValue([]);
    mocks.getTeamSavedCourses.mockResolvedValue([]);
    const r = await listCoursesRead();
    expect(r.ok && r.data.map((c) => [c.id, c.image])).toEqual([
      ['u', 'https://example.test/u.webp'],
      ['p', '/courses/real/pebble-beach.webp'],
      ['n', null],
    ]);
  });

  it('CH-11510 the library is grouped recent, then team, then the rest, each course once', async () => {
    mocks.listCoursesStrict.mockResolvedValue([course('a', 'Alpha'), course('b', 'Beta'), course('c', 'Gamma', 'Durham', '')]);
    mocks.getRecentlyPlayedCourses.mockResolvedValue([course('b', 'Beta')]);
    mocks.getTeamSavedCourses.mockResolvedValue([{ course: course('a', 'Alpha') }, { course: course('b', 'Beta') }]);
    const r = await listCoursesRead();
    expect(r).toEqual({
      ok: true,
      data: [
        { id: 'b', name: 'Beta', place: 'Chapel Hill, NC', city: 'Chapel Hill', state: 'NC', par: 72, teeCount: null, group: 'recent', lastPlayed: null, image: null },
        { id: 'a', name: 'Alpha', place: 'Chapel Hill, NC', city: 'Chapel Hill', state: 'NC', par: 72, teeCount: null, group: 'team', lastPlayed: null, image: null },
        // A course with no state keeps its city as the city, and no state (the start saves these two, 112402).
        { id: 'c', name: 'Gamma', place: 'Durham', city: 'Durham', state: null, par: 72, teeCount: null, group: 'library', lastPlayed: null, image: null },
      ],
    });
  });

  it('CH-11209 a library that fails to read is a failure, never an empty library; a failing recent list is not', async () => {
    mocks.listCoursesStrict.mockRejectedValue(new Error('boom'));
    mocks.getRecentlyPlayedCourses.mockResolvedValue([]);
    mocks.getTeamSavedCourses.mockResolvedValue([]);
    expect(await listCoursesRead()).toEqual({ ok: false, error: 'boom' });
    mocks.listCoursesStrict.mockResolvedValue([course('a', 'Alpha')]);
    mocks.getRecentlyPlayedCourses.mockRejectedValue(new Error('recent failed'));
    const r = await listCoursesRead();
    expect(r.ok && r.data.map((c) => c.id)).toEqual(['a']);
  });

  it('CH-11208 the tees of a course, and a course that cannot be read is a failure (CH-11311 is a course with none)', async () => {
    mocks.getCourseDetail.mockResolvedValueOnce({ course: {}, tees: [{ id: 't1', course_id: 'a', tee_name: 'Blue', tee_color: 'blue', category: 'mens', total_yards: 6984, total_par: 72, course_rating: 73.1, slope_rating: 133, holes_count: 18, is_draft: false }, { id: 't2', course_id: 'a', tee_name: 'Gold', tee_color: null, category: 'custom', total_yards: null, total_par: null, course_rating: null, slope_rating: null, holes_count: 9, is_draft: true }] });
    const r = await listTeesRead('a');
    expect(r.ok && r.data).toEqual([
      { id: 't1', name: 'Blue', color: 'blue', category: 'Men’s', yards: 6984, par: 72, rating: 73.1, slope: 133, holesCount: 18, draft: false },
      { id: 't2', name: 'Gold', color: 'gold', category: null, yards: null, par: null, rating: null, slope: null, holesCount: 9, draft: true },
    ]);
    mocks.getCourseDetail.mockResolvedValueOnce(null);
    expect((await listTeesRead('zzz')).ok).toBe(false);
    expect(teeFrom({ id: 'x', tee_name: 'Championship', tee_color: null, category: null, holes_count: 18, is_draft: false } as never).color).toBeNull();
  });

  it('a tee list lost to a dropped request is asked for once more before it is a failure (Sentry f0f5e4f94b94)', async () => {
    vi.mocked(chReport).mockClear();
    const detail = { course: {}, tees: [{ id: 't1', course_id: 'a', tee_name: 'Black', tee_color: 'black', category: 'mens', total_yards: 7100, total_par: 71, course_rating: 74.7, slope_rating: 141, holes_count: 18, is_draft: false }] };
    mocks.getCourseDetail.mockRejectedValueOnce(new TypeError('Load failed')).mockResolvedValueOnce(detail);
    const again = await listTeesRead('a');
    expect(again.ok && again.data.map((t) => t.id)).toEqual(['t1']);
    expect(mocks.getCourseDetail).toHaveBeenCalledTimes(2);
    expect(chReport).not.toHaveBeenCalled();
    // Dropped twice: a failure the picker answers with Try again, recorded once.
    mocks.getCourseDetail.mockClear();
    mocks.getCourseDetail.mockRejectedValue(new TypeError('Load failed'));
    expect((await listTeesRead('a')).ok).toBe(false);
    expect(mocks.getCourseDetail).toHaveBeenCalledTimes(2);
    expect(chReport).toHaveBeenCalledTimes(1);
    // A server error is its answer and is not asked twice.
    mocks.getCourseDetail.mockClear();
    mocks.getCourseDetail.mockRejectedValue(new Error('permission denied'));
    expect((await listTeesRead('a')).ok).toBe(false);
    expect(mocks.getCourseDetail).toHaveBeenCalledTimes(1);
    mocks.getCourseDetail.mockReset();
  });

  it('a hand-typed course the picker lists, with a tee to play, is named so Start can ask for its tee (Sentry f0f5e4f94b944baf9613f62b3746e18c)', async () => {
    const typed = (over: Record<string, unknown> = {}) => ({ courseId: null, courseName: 'Pine Needles', place: null, city: null, state: 'NC', teeId: null, teeName: 'Black', teeColor: null, rating: 74.7, slope: 141, yards: null, ...over }) as never;
    const tee = (over: Record<string, unknown> = {}) => ({ id: 't1', course_id: 'p', tee_name: 'Black', tee_color: 'black', category: 'mens', total_yards: 7000, total_par: 71, course_rating: 74.7, slope_rating: 141, holes_count: 18, is_draft: false, ...over });
    const listed = (...c: Array<ReturnType<typeof course>>) => {
      mocks.listCoursesStrict.mockResolvedValue(c);
      mocks.getRecentlyPlayedCourses.mockResolvedValue([]);
      mocks.getTeamSavedCourses.mockResolvedValue([]);
    };
    listed(course('p', 'Pine Needles', 'Southern Pines', 'NC'));
    mocks.getCourseDetail.mockReset();
    mocks.getCourseDetail.mockResolvedValue({ course: {}, tees: [tee()] });
    expect(await libraryCourseWithTees(typed({ courseName: ' pine  needles ' }))).toEqual({ id: 'p', name: 'Pine Needles' });
    // Not hand-typed: a library tee, a library course, or a saved course start as they always have.
    expect(await libraryCourseWithTees(typed({ teeId: 't1' }))).toBeNull();
    expect(await libraryCourseWithTees(typed({ courseId: 'p' }))).toBeNull();
    expect(await libraryCourseWithTees(typed({ savedId: 's1' }))).toBeNull();
    // A different state, and a name the picker does not list, are a hand-typed course.
    expect(await libraryCourseWithTees(typed({ state: 'SC' }))).toBeNull();
    listed(course('q', 'Other Club'));
    expect(await libraryCourseWithTees(typed())).toBeNull();
    // The picker disables a draft tee and sends the player to add the course by hand: only drafts, or no tees, never block.
    listed(course('p', 'Pine Needles', 'Southern Pines', 'NC'));
    mocks.getCourseDetail.mockResolvedValue({ course: {}, tees: [tee({ is_draft: true })] });
    expect(await libraryCourseWithTees(typed())).toBeNull();
    mocks.getCourseDetail.mockResolvedValue({ course: {}, tees: [] });
    expect(await libraryCourseWithTees(typed())).toBeNull();
    mocks.getCourseDetail.mockResolvedValue({ course: {}, tees: [tee({ is_draft: true }), tee({ id: 't2' })] });
    expect(await libraryCourseWithTees(typed())).toEqual({ id: 'p', name: 'Pine Needles' });
    // A list that cannot be read never stops a round, and says so.
    vi.mocked(chReport).mockClear();
    mocks.listCoursesStrict.mockRejectedValue(new Error('boom'));
    expect(await libraryCourseWithTees(typed())).toBeNull();
    expect(chReport).toHaveBeenCalled();
    mocks.getCourseDetail.mockReset();
  });

  it('a setup read that throws (a tab left open across a deploy) is recorded even as a stale action, as Fairway’s picker was', async () => {
    mocks.getCourseDetail.mockRejectedValueOnce(new Error('Failed to find Server Action "7f3a". This request might be from an older or newer deployment.'));
    expect((await listTeesRead('a')).ok).toBe(false);
    expect(chReport).toHaveBeenLastCalledWith(expect.any(Error), {
      surface: 'rounds',
      action: 'rounds.tees',
      extra: { featureArea: 'round_tracking', bypassStaleActionFilter: true },
    });
  });

  it('CH-11210 a tee’s card in hole order, a missing yardage left blank; a tee that cannot be read is a failure', async () => {
    mocks.getTeeWithHoles.mockResolvedValueOnce({ id: 't1', holes: [{ hole_number: 2, par: 3, yardage: 150 }, { hole_number: 1, par: 4, yardage: null }] });
    expect(await teeHolesRead('t1')).toEqual({ ok: true, data: [{ n: 1, par: 4, yards: '' }, { n: 2, par: 3, yards: '150' }] });
    mocks.getTeeWithHoles.mockResolvedValueOnce(null);
    expect((await teeHolesRead('t1')).ok).toBe(false);
  });

  it('CH-11211 the qualifiers: a coach-closed one is left out, a full one and one in progress say why they cannot be played, and a failed list is null', async () => {
    const q = (id: string, over = {}) => ({ id, name: `Q ${id}`, status: 'in_progress', numRounds: 3, roundsCompleted: 0, courseName: 'Finley GC', ...over });
    mocks.getPlayerQualifiers.mockResolvedValue({ success: true, data: [q('open'), q('closed', { status: 'completed' }), q('full', { roundsCompleted: 3 }), q('active'), q('gone')] });
    mocks.getNextQualifierRoundNumber.mockImplementation(async (id: string) =>
      id === 'active'
        ? { success: true, data: { nextRoundNumber: 1, availableRounds: [1], activeRoundId: 'r-9' } }
        : id === 'gone'
          ? { success: false, error: 'x' }
          : id === 'full'
            ? { success: false, code: 'qualifier_round_limit_reached', error: 'This qualifier is still open, but your coach configured 3 rounds.' }
            : { success: true, data: { nextRoundNumber: 2, availableRounds: [2, 3] } },
    );
    const list = (await loadSetupQualifiers())!;
    expect(list.map((x) => x.id)).toEqual(['open', 'full', 'active', 'gone']);
    expect(list[0]).toMatchObject({ nextRound: 2, rounds: 3, completed: 0, blocked: null, courseName: 'Finley GC', teeId: null });
    expect(list[1]).toMatchObject({ nextRound: null, blocked: 'All 3 rounds are in. Ask your coach to add a round if you need another.' });
    expect(list[2]).toMatchObject({ nextRound: null, blocked: 'A round is already in progress. Continue it from Rounds.' });
    expect(list[3]!.nextRound).toBeNull();
    mocks.getPlayerQualifiers.mockResolvedValue({ success: false, error: 'nope' });
    expect(await loadSetupQualifiers()).toBeNull();
  });

  const holes = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, yards: String(380 + i) }));
  const form: ChSetupForm = {
    pick: { courseId: 'c1', courseName: 'Finley GC', place: 'Chapel Hill, NC', teeId: 't1', teeName: 'Blue', teeColor: 'blue', rating: 73.1, slope: 133, yards: 6984 },
    type: 'practice',
    date: '2026-10-14',
    count: 18,
    nine: 'front',
    holes,
    baseline: holes,
    qualifierId: 'stale',
    qualifierRound: 2,
    saveCourse: false,
  };

  it('110110 the setup form is the engine’s start form: the chosen nine numbered 1 to 9, the tee’s figures as text, the qualifier only for a qualifier round', () => {
    expect(toStartForm(form)).toMatchObject({
      setup: { courseName: 'Finley GC', courseCity: 'Chapel Hill', courseState: 'NC', courseRating: '73.1', courseSlope: '133', teesPlayed: 'Blue', roundType: 'practice', roundDate: '2026-10-14' },
      qualifierId: null,
      qualifierRoundNumber: null,
      courseId: 'c1',
      teeId: 't1',
      saveCourse: false,
    });
    const back = toStartForm({ ...form, count: 9, nine: 'back', type: 'qualifier' });
    expect(back.holes.map((h) => h.holeNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(back.holes[0]).toEqual({ holeNumber: 1, par: 4, yardage: 389 });
    expect([back.qualifierId, back.qualifierRoundNumber]).toEqual(['stale', 2]);
    const typed = toStartForm({ ...form, pick: { ...form.pick!, courseId: null, teeId: null, rating: null, slope: null, place: null }, saveCourse: true });
    expect(typed).toMatchObject({ courseId: null, teeId: null, saveCourse: true, setup: { courseRating: '', courseSlope: '', courseCity: '', courseState: '' } });
    expect(placeParts('Washington, D.C., US')).toEqual({ city: 'Washington, D.C.', state: 'US' });
    expect(placeParts('Pittsboro')).toEqual({ city: 'Pittsboro', state: '' });
    expect(placeParts(null)).toEqual({ city: '', state: '' });
  });

  it('CH-11007 CH-11014 CH-11015 CH-11016 CH-11907 CH-1903 each refusal of a start is the surface that owns it', () => {
    const r = (reason: string, extra = {}) => startRefusal({ ok: false, reason, error: 'Said.', ...extra } as never);
    expect(r('in_progress_exists', { roundId: 'x' })).toEqual({ ok: false, error: 'Said.', kind: 'handled' });
    expect(r('in_flight')).toMatchObject({ kind: 'handled' });
    expect(r('already_started')).toMatchObject({ kind: 'handled' });
    expect(r('qualifier_round_active', { roundId: 'q-1' })).toMatchObject({ kind: 'handled', open: 'q-1' });
    expect(r('qualifier_round_unavailable')).toMatchObject({ kind: 'final', code: 'CH-11014' });
    expect(r('qualifier_unverified')).toEqual({ ok: false, error: 'Said.', code: 'CH-11015' });
    expect(r('duplicate_completed_round')).toEqual({ ok: false, error: 'Said.', code: 'CH-11016', retry: 'Start anyway' });
    expect(r('offline')).toEqual({ ok: false, error: 'Said.', code: 'CH-1903' });
    for (const reason of ['invalid', 'server_rejected', 'transport']) expect(r(reason)).toEqual({ ok: false, error: 'Said.' });
  });
});

// ── The engines' notices ──

describe('Round entry: the engines’ notices (CH-11902, CH-11903 to CH-11908)', () => {
  it('each notice the engines word for the Fairway toast has Clubhouse’s words and its own code', () => {
    expect(noticeToast('Auto-save is having trouble. Your draft is saved locally, but server sync may be delayed.', 'warning')).toMatchObject({ code: 'CH-11903', tone: 'error', title: 'Saving is slow' });
    expect(noticeToast('Auto-save is having trouble. Your data is cached locally.', 'warning').code).toBe('CH-11903');
    expect(noticeToast('This device could not save a quick local backup of your shots. They are still being saved to a slower backup and to the server.', 'warning').code).toBe('CH-11904');
    expect(noticeToast('Round saved on this device. Opening recovery flow.', 'warning')).toMatchObject({ code: 'CH-11905', body: 'It couldn’t reach the server. Restore it on the next screen to submit it.' });
    expect(noticeToast('Saved as a practice round.', 'success')).toEqual({ title: 'Saved as a practice round', code: 'CH-11906' });
    expect(noticeToast('Saved as a practice round. Reloading…', 'success').code).toBe('CH-11906');
    expect(noticeToast('Something new.', 'info')).toEqual({ tone: 'done', title: 'Something new.', code: 'CH-11908' });
    expect(noticeToast('Something bad.', 'error')).toEqual({ tone: 'error', title: 'Something bad.', code: 'CH-11908' });
  });

  function ports() {
    return renderHook(() => useRoundPorts(), { wrapper: ({ children }) => <ToastProvider>{children}</ToastProvider> });
  }

  it('CH-11902 both wordings of a round changed elsewhere are the Reload toast, in a capture or not', async () => {
    const { result } = ports();
    act(() => result.current.ports.showToast('This round was updated on another device. Please reload.', 'error'));
    await waitFor(() => expect(within(code('CH-11902')!).getByRole('button', { name: 'Reload' })).toBeTruthy());
    const run = await act(() => result.current.capture(async () => result.current.ports.showToast('This round was updated on another device. Reload to continue.', 'error')));
    expect(run.notices).toEqual({ errors: [], conflict: true });
  });

  it('CH-11908 an error inside a capture is handed back, not drawn; outside one it is drawn with the error tick, so nothing is lost', async () => {
    const { result } = ports();
    const run = await act(() => result.current.capture(async () => result.current.ports.showToast('Failed to save round. Please try again.', 'error')));
    expect(run.notices.errors).toEqual(['Failed to save round. Please try again.']);
    expect(document.querySelector('.ch-toast')).toBeNull();
    expect(mocks.haptic).not.toHaveBeenCalled();
    act(() => result.current.ports.showToast('Failed to save round. Please try again.', 'error'));
    await waitFor(() => expect(code('CH-11908')).toHaveTextContent('Failed to save round.'));
    expect(mocks.haptic).toHaveBeenCalledWith('error');
  });

  it('a capture reports a throw, and two overlapping captures both hear an error', async () => {
    const { result } = ports();
    const thrown = await act(() => result.current.capture(async () => Promise.reject(new Error('down'))));
    expect(outcomeOf(thrown)).toEqual({ failed: true, conflict: false, reason: 'down' });
    const [a, b] = await act(() =>
      Promise.all([
        result.current.capture(async () => {
          await Promise.resolve();
          result.current.ports.showToast('Bad.', 'error');
        }),
        result.current.capture(async () => {
          await Promise.resolve();
        }),
      ]),
    );
    expect([a.notices.errors, b.notices.errors]).toEqual([['Bad.'], ['Bad.']]);
    expect(outcomeOf({ notices: { errors: [], conflict: false } })).toEqual({ failed: false, conflict: false, reason: undefined });
  });

  it('a dropped connection’s bare throw has no reason worth saying', () => {
    expect(thrownReason(new TypeError('Failed to fetch'))).toBeUndefined();
    expect(thrownReason(new Error('Load failed'))).toBeUndefined();
    expect(thrownReason(new Error('This round is locked.'))).toBe('This round is locked.');
    expect(thrownReason('x')).toBeUndefined();
  });
});

// ── The round's own words ──

describe('Round entry: what the round says about itself', () => {
  it('names the round, the tees and the day; the card and the summary read the saved stats', () => {
    expect(monthDay('2026-10-14')).toBe('Oct 14');
    expect(monthDay('')).toBeNull();
    expect(trackingRound({ courseName: ' Finley GC ', teesPlayed: 'Blue', roundType: 'qualifier' })).toEqual({ course: 'Finley GC', teeLabel: 'Blue', teeColor: 'blue', type: 'qualifier' });
    expect(trackingRound({ courseName: '', teesPlayed: '', roundType: '' })).toEqual({ course: 'Your round', teeLabel: null, teeColor: null, type: null });
    const hs = [{ number: 1, par: 4, yardage: 380, score: 5 }, { number: 2, par: 3, yardage: 150, score: null }];
    const st = [{ putts: 2, score: 5, fairwayHit: true, greenInRegulation: false }, undefined] as never;
    expect(cardHoles(hs, st)).toEqual([{ number: 1, par: 4, score: 5, putts: 2 }, { number: 2, par: 3, score: null, putts: null }]);
    expect(summaryHoles(hs, st)).toEqual([{ number: 1, par: 4, score: 5, putts: 2, fairwayHit: true, gir: false }, { number: 2, par: 3, score: null, putts: null, fairwayHit: null, gir: false }]);
    expect(recoveryFacts(null)).toEqual({ course: null, tees: null, type: null, holesDone: 0, holesTotal: null, savedAt: null });
  });
});

// ── The round, once it is posted or stuck ──

function fakeSession(over: Partial<ChRoundSession> = {}): ChRoundSession {
  return {
    round: { course: 'Finley GC', teeLabel: 'Blue', teeColor: 'blue', type: 'practice' },
    heading: 'Finley GC · Blue · Oct 14',
    holes: Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: 4, yardage: 380, score: 4 })),
    currentHoleIndex: 8,
    setCurrentHoleIndex: vi.fn(),
    completedHoleStats: [],
    activeHoleShots: [],
    activeShotNumber: 1,
    onHoleComplete: vi.fn(async () => true),
    onHoleStatsUpdate: vi.fn(),
    onSaveShot: vi.fn(),
    onAutoSave: vi.fn(async () => {}),
    autoSaveDisabled: false,
    error: '',
    setError: vi.fn(),
    roundConflictBlocked: false,
    offline: () => false,
    engineExitOpen: false,
    setEngineExitOpen: vi.fn(),
    saveForLater: vi.fn(async () => {}),
    deleteRound: vi.fn(async () => {}),
    pendingFinalStats: null,
    showFinishConfirm: false,
    setShowFinishConfirm: vi.fn(),
    submit: vi.fn(async () => {}),
    submitting: false,
    completedRoundId: null,
    qualifierClosed: false,
    submitRetry: vi.fn(),
    submitGoBack: vi.fn(),
    submitSaveAndExit: vi.fn(async () => {}),
    submitDiscard: vi.fn(async () => {}),
    saveAsPractice: vi.fn(async () => {}),
    recovery: { open: false, data: null, restoring: false },
    restoreRecovery: vi.fn(),
    discardRecovery: vi.fn(),
    closeRecovery: vi.fn(),
    ...over,
  };
}
const capture = async <T,>(run: () => Promise<T>) => {
  try {
    return { value: await run(), notices: { errors: [], conflict: false } };
  } catch (thrown) {
    return { thrown, notices: { errors: [], conflict: false } };
  }
};
const ROUTES = { library: '/golf/dashboard/rounds', review: (id: string) => `/golf/dashboard/rounds/${id}` };
function runtime(session: ChRoundSession, held = false) {
  const ui = (s: ChRoundSession) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <RoundRuntime session={s} capture={capture} routes={ROUTES} errorsHeld={held} />
      </ToastProvider>
    </LazyMotion>
  );
  const view = render(ui(session));
  return { ...view, again: (s: ChRoundSession) => view.rerender(ui(s)) };
}

describe('Round entry: a round that posts, is slow, or fails (CH-11603, CH-11005, CH-11909)', () => {
  it('110902 CH-11603 a posted round ticks once and opens its review after a beat, once, however often the screen redraws', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const view = runtime(fakeSession({ submitting: true, completedRoundId: 'r-77' }));
    // W2: the posted tick (`posted`; lib/haptics.ts plays success until signatures are approved) lands with the drawn check's ink, POSTED_INK_DELAY_MS after the ring.
    expect(mocks.haptic.mock.calls.filter(([k]) => k === 'posted')).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(POSTED_INK_DELAY_MS));
    expect(mocks.haptic.mock.calls.filter(([k]) => k === 'posted')).toHaveLength(1);
    expect(document.querySelector('.ch-rt-subm__ok[data-draw] .ch-rt-subm__tick .ch-rt-subm__ink svg')).not.toBeNull();
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /View round review/ }).getAttribute('href')).toBe('/golf/dashboard/rounds/r-77?just=submitted');
    // The router the page hands out is a new object (as Next's can be) when the screen redraws.
    mocks.router = { ...mocks.router };
    view.again(fakeSession({ submitting: true, completedRoundId: 'r-77' }));
    act(() => void vi.advanceTimersByTime(POSTED_OPEN_MS + 10));
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
    expect(mocks.router.replace).toHaveBeenCalledWith('/golf/dashboard/rounds/r-77?just=submitted');
    expect(mocks.haptic.mock.calls.filter(([k]) => k === 'posted')).toHaveLength(1);
    // MO-1: the sheet fades as the review opens (its dialog closes on the lifetime's fade).
    expect(screen.queryByRole('link', { name: /View round review/ })).toBeNull();
  });

  it('MO-1 View round review opens the review through the same one push; the timer then does nothing more', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    runtime(fakeSession({ submitting: true, completedRoundId: 'r-77' }));
    // Fetched whole while the tick draws, so the push lands on the review's hero rather than its skeleton.
    expect(mocks.router.prefetch).toHaveBeenCalledWith('/golf/dashboard/rounds/r-77?just=submitted', { kind: 'full' });
    const link = screen.getByRole('link', { name: /View round review/ });
    act(() => void fireEvent.click(link));
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
    expect(mocks.router.replace).toHaveBeenCalledWith('/golf/dashboard/rounds/r-77?just=submitted');
    act(() => void vi.advanceTimersByTime(POSTED_OPEN_MS + 10));
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
  });

  it('MO-1 a review that never opens brings the sheet back, its button the way on', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    runtime(fakeSession({ submitting: true, completedRoundId: 'r-77' }));
    act(() => void vi.advanceTimersByTime(POSTED_OPEN_MS + 10));
    expect(screen.queryByRole('link', { name: /View round review/ })).toBeNull();
    act(() => void vi.advanceTimersByTime(REVIEW_STUCK_MS + 400));
    expect(screen.getByRole('link', { name: /View round review/ })).toBeTruthy();
  });

  it('CH-11909 saving for over 15 seconds says it is slow and names the way out; a quicker one says nothing', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    runtime(fakeSession({ submitting: true }));
    act(() => void vi.advanceTimersByTime(SUBMIT_SLOW_MS - 1000));
    expect(code('CH-11909')).toBeNull();
    act(() => void vi.advanceTimersByTime(1500));
    expect(code('CH-11909')).toHaveTextContent('This is taking longer than usual.');
    expect(within(code('CH-11909')!).getByRole('link', { name: 'Rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
  });

  it('CH-11005 a submit that failed offers Try again and Go back, so a failure that will not clear is not a dead end', async () => {
    const s = fakeSession({ submitting: true, error: 'The server said no.' });
    runtime(s);
    const user = userEvent.setup();
    expect(code('CH-11005')).toHaveTextContent('The round didn’t post');
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    expect(s.submitGoBack).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(s.submitRetry).toHaveBeenCalledTimes(1);
  });

  it('CH-11910 every hole is in but the finish sheet is closed: a note offers it again', async () => {
    const s = fakeSession({ pendingFinalStats: [], showFinishConfirm: false });
    runtime(s);
    await userEvent.setup().click(within(code('CH-11910')!).getByRole('button', { name: 'Review and post' }));
    expect(s.setShowFinishConfirm).toHaveBeenCalledWith(true);
    runtime(fakeSession({ pendingFinalStats: [], showFinishConfirm: true }));
    expect(document.querySelectorAll('[data-ch-code="CH-11910"]')).toHaveLength(1);
  });

  it('CH-11902 CH-11013 the Reload note replaces the error note, an open dialog holds the error, and Dismiss clears it', async () => {
    const blocked = fakeSession({ error: 'This round was updated on another device. Please reload.', roundConflictBlocked: true });
    const view = runtime(blocked);
    expect(code('CH-11902')).not.toBeNull();
    expect(code('CH-11013')).toBeNull();
    const plain = fakeSession({ error: 'This hole has not saved yet.' });
    view.again(plain);
    expect(code('CH-11013')).toHaveTextContent('This hole has not saved yet.');
    await userEvent.setup().click(within(code('CH-11013')!).getByRole('button', { name: 'Dismiss' }));
    expect(plain.setError).toHaveBeenCalledWith('');
    view.unmount();
    runtime(fakeSession({ error: 'A restore failed.' }), true);
    expect(code('CH-11013')).toBeNull();
  });

  it('CH-11506 the engine’s own Exit flag (the back button) opens the Exit sheet, and Keep playing closes both', async () => {
    const s = fakeSession({ engineExitOpen: true });
    runtime(s);
    await waitFor(() => expect(code('CH-11506')).toHaveAttribute('open'));
    await userEvent.setup().click(within(code('CH-11506')!).getByRole('button', { name: /Keep playing/ }));
    expect(s.setEngineExitOpen).toHaveBeenCalledWith(false);
  });
});
