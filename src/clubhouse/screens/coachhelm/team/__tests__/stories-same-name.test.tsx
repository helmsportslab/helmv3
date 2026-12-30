// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));

import { toChMondayBrief } from '../../../../data/coachhelm-monday-brief-shape';
import type { ChCoachBrief } from '../../../../data/coachhelm-coach-brief-shape';
import type { ChTeamBoardData, ChTeamPlayer } from '../../../../data/coachhelm-team-shape';
import { PREVIEW_TEAM_BOARD } from '../../../../preview/fixtures-coachhelm-team';
import { ToastProvider } from '../../../../ui/Toast';
import { TeamBoard } from '../TeamBoard';

/** Two players called Eli Brandt: each one's story draws their own round, coin and course, matched by player id. */
const NAME = 'Eli Brandt';
const base = PREVIEW_TEAM_BOARD.players.list[0] as ChTeamPlayer;
// A coin is drawn hollow under five rounds, which tells the two apart on screen.
const twin = (id: string, early: boolean): ChTeamPlayer => ({ ...base, id, name: NAME, first: 'Eli', early, rounds: early ? 3 : 10, reads: { needs: [], working: [] } });

const read = (n: 1 | 2, title: string) => ({ kind: 'read', insight_id: `r${n}`, player_id: `pl-${n}`, player_name: NAME, title, ladder: 'likely', strokes: 0.5, rounds_behind: 0 });
// The rows come from the live shaping, so the id has to survive it.
const rows = toChMondayBrief({ items: [read(1, 'Two doubles from penalties'), read(2, 'Lag putts come up short')], counts: { new: 2, cleared: 0, contradicted: 0, out_of_date: 0 }, cleared: [], week_start: '2026-10-26', week_end: '2026-11-01' } as never).rows;

const partOf = (b: ChTeamBoardData['brief']) => (b as { value: ChCoachBrief }).value;
const DATA = {
  ...PREVIEW_TEAM_BOARD,
  roster: { count: 2, error: false },
  players: { list: [twin('pl-1', false), twin('pl-2', true)], error: false },
  brief: { status: 'ok', value: { ...partOf(PREVIEW_TEAM_BOARD.brief), reads: rows, working: [] } },
  storyRounds: {
    status: 'ok',
    value: {
      'pl-1': { date: '2026-10-29', course: 'Hilltop', tracked: 2, holes: [{ n: 1, toPar: 2 }, { n: 2, toPar: 2 }] },
      'pl-2': { date: '2026-10-27', course: 'Lakeside', tracked: 2, holes: [{ n: 1, toPar: -1 }, { n: 2, toPar: 0 }] },
    },
  },
} as ChTeamBoardData;

const show = async (props: Partial<Parameters<typeof TeamBoard>[0]> = {}) => {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <TeamBoard data={DATA} {...props} />
      </ToastProvider>
    </LazyMotion>,
  );
  await act(async () => {});
};
const tile = (title: string) => screen.getByText(title, { selector: '.tile b' }).closest('button') as HTMLElement;
const holes = (el: Element, sel: string) => [...el.querySelectorAll(sel)].map((h) => h.className.replace('sto-hole', '').trim());

beforeEach(() => {
  window.history.replaceState(null, '', '/golf/dashboard/coachhelm');
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('prefers-reduced-motion'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(cleanup);

describe('two players who share a name', () => {
  it('each tile draws its own player’s round and coin', async () => {
    await show();
    const first = tile('Two doubles from penalties');
    const second = tile('Lag putts come up short');
    expect(holes(first, '.tv-holes i')).toEqual(['is-double', 'is-double']);
    expect(holes(second, '.tv-holes i')).toEqual(['is-birdie', '']);
    const coin = (el: HTMLElement) => el.querySelector('.tm')!.firstElementChild!.outerHTML;
    expect(coin(first)).not.toBe(coin(second));
  });

  it('the desktop panel opens on the player whose story it is', async () => {
    await show();
    const coins: string[] = [];
    for (const [title, where, cls] of [
      ['Two doubles from penalties', 'Thursday at Hilltop', ['is-double', 'is-double']],
      ['Lag putts come up short', 'Tuesday at Lakeside', ['is-birdie', '']],
    ] as const) {
      act(() => tile(title).click());
      const panel = document.querySelector('.insp') as HTMLElement;
      expect(within(panel).getByText(NAME)).toBeTruthy();
      expect(panel.textContent).toContain(where);
      expect(holes(panel, '.sto-hole')).toEqual(cls);
      coins.push(panel.querySelector('.insh')!.firstElementChild!.outerHTML);
    }
    expect(coins[0]).not.toBe(coins[1]);
  });

  it('a course’s "from this week" line opens the story of the player who played there', async () => {
    await show({ initialOpen: { kind: 'course', id: 'lake' } });
    const panel = document.querySelector('.insp') as HTMLElement;
    const link = [...panel.querySelectorAll('button')].find((b) => /Tuesday/.test(b.textContent ?? ''))!;
    act(() => link.click());
    expect(document.querySelector('.insp')!.textContent).toContain('Lag putts come up short');
  });
});

it('the desktop panel is solid, so the board behind it never shows through', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-team.css'), 'utf8');
  const fills = [...css.matchAll(/^\.ch-htb \.insp(?:\.on)? \{([^}]*)\}/gm)].flatMap((m) => [...m[1]!.matchAll(/background(?:-color)?:\s*([^;]+);/g)].map((b) => b[1]));
  expect(fills).toEqual(['var(--ch-fsheet-bg)']);
});
