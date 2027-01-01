import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import type { ChDeepInsight } from '../../../../data/coachhelm-dive-shape';
import type { ChInsight } from '../../../../data/coachhelm-shape';
import { useFocusActions } from '../../parts';
import type { ChCoachHelmWrites } from '../../writes';
import { ReadPanel } from '../panels';

/** W-TEAM-11, W-TEAM-12, W-LNS-12, AC-READ-07: the shared read sheet, by viewer. */

const PLAYER = { id: 'p1', name: 'Eli Stone', first: 'Eli', rounds: 8, early: false };
const writes: ChCoachHelmWrites = { assign: vi.fn(async () => ({ success: true })), dismiss: vi.fn(async () => ({ success: true })), undo: vi.fn(async () => ({ success: true })) };

const read = (over: Partial<ChInsight> = {}): ChInsight =>
  ({
    id: 'i1',
    title: 'Approach from 175',
    lede: 'Most misses come from long range.',
    kind: 'finding',
    area: 'approach',
    metric: 'sg_approach',
    stale: false,
    declined: false,
    evidence: { label: 'GIR', window: 'Last 10' },
    engine: { cause: { word: 'Likely' } },
    compare: { own: 40, team: 48, tour: 52, unit: '%', higherBetter: true },
    assignAs: { title: 't', description: 'd' },
    ...over,
  }) as unknown as ChInsight;

function Host(props: { role?: 'coach' | 'player'; ins?: ChInsight; readOn?: boolean; roster?: ReadonlyArray<{ id: string }>; fileHost?: boolean }) {
  const fa = useFocusActions(writes);
  return <ReadPanel read={props.ins ?? read()} player={PLAYER} fa={fa} roster={props.roster ?? [{ id: 'p1' }]} onClose={() => {}} role={props.role ?? 'coach'} fileHost={props.fileHost} />;
}
const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);
const show = (props: Parameters<typeof Host>[0] = {}) => render(<Host {...props} />, { wrapper: Wrap });

afterEach(() => cleanup());

describe('the comparison (W-TEAM-11)', () => {
  it('draws the team row only when the read carries a pool figure', () => {
    show();
    expect(screen.getByText('Team')).toBeTruthy();
    expect(screen.queryByText('Team: not measured for this read')).toBeNull();
  });

  it('with no pool it says so and draws no team figure', () => {
    show({ ins: read({ compare: { own: 40, team: null, tour: 52, unit: '%', higherBetter: true } as ChInsight['compare'] }) });
    expect(screen.queryByText('Team')).toBeNull();
    expect(screen.getByText('Team: not measured for this read')).toBeTruthy();
  });
});

describe('one figure, one unit', () => {
  it('a gap the read calls points is points in the comparison too, and a rate stays a rate', () => {
    const { unmount } = show({ ins: read({ value: '23 pts' }) });
    expect(document.body.textContent).toContain('40 pts');
    expect(document.body.textContent).not.toContain('40%');
    unmount();
    show({ ins: read({ value: '40%' }) });
    expect(document.body.textContent).toContain('40%');
  });
});

describe('by viewer (W-LNS-12, AC-READ-07)', () => {
  it('a coach sees the cause word and Assign; the team sheet offers no Dismiss (W-TEAM-12)', () => {
    show();
    expect(screen.getByText('Cause: Likely')).toBeTruthy();
    expect(document.body.textContent).toContain('Eli Stone');
    expect(screen.getByRole('button', { name: 'Assign as focus' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Dismiss/ })).toBeNull();
  });

  it('a player gets no cause word, no Assign and no name, even when the host passes the writes', () => {
    show({ role: 'player' });
    expect(screen.getByText('Approach from 175')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Cause:');
    expect(document.body.textContent).not.toContain('Eli Stone');
    expect(screen.queryByRole('button', { name: 'Assign as focus' })).toBeNull();
  });
});

describe('Open the full read (W-TEAM-12)', () => {
  const link = () => screen.queryByRole('link', { name: /Open the full read/ })?.getAttribute('href') ?? null;

  it('Read on: the read page, with the player', () => {
    show({ readOn: true });
    expect(link()).toBe('/golf/dashboard/coachhelm?view=read&player=p1&insight=i1');
  });

  it('a player not on the loaded roster gets no link', () => {
    show({ roster: [{ id: 'someone-else' }] });
    expect(link()).toBeNull();
  });

});

/**
 * Coach audit 13 Nov 2026 (§3a): the drawer's header said "last 10 rounds" (the player's board count) over a read made from
 * 37 rounds since 27 Feb. It says the read's own rounds when the read has them.
 */
describe('the header names the read’s own rounds', () => {
  it('"37 rounds since Feb 27", not the player’s board count', () => {
    show({ ins: read({ evidence: { label: 'Putts made 5-10 ft', window: '237 days', sample: '191 putts', span: '37 rounds since Feb 27' } } as never) });
    expect(screen.getByText(/37 rounds since Feb 27/)).toBeTruthy();
    expect(screen.queryByText(/last 8 rounds/)).toBeNull();
  });

  it('a read without its own count keeps the player’s', () => {
    show();
    expect(screen.getByText(/last 8 rounds/)).toBeTruthy();
  });
});

describe('GAP-H-24 no empty chrome', () => {
  it('the player’s sheet has no empty line under the area’s name', () => {
    const { container } = show({ role: 'player' });
    const head = container.querySelector('.insh .c') as HTMLElement;
    expect(head.querySelector('b')).not.toBeNull();
    expect(head.querySelectorAll('span')).toHaveLength(0);
  });

  it('a read with no drill and no next step closes the drill slot: no “Still gathering” filler', () => {
    const { container } = show({ ins: read({ week: null }) });
    expect(container.querySelector('.drill')).toBeNull();
    expect(document.body.textContent).not.toContain('Still gathering');
  });

  it('a read with its own next step and no drill keeps the slot, under its own name', () => {
    show({ ins: read({ week: { title: null, text: 'Hit ten 7-irons to a 30-foot circle.', meta: null } }) });
    expect(screen.getByText('What to work on')).toBeTruthy();
    expect(screen.getByText('Hit ten 7-irons to a 30-foot circle.')).toBeTruthy();
  });

  it('a drill keeps its card', () => {
    show({ ins: read({ week: { title: 'Ladder drill', text: null, meta: '12 min · intermediate' } }) });
    expect(screen.getByText('Ladder drill')).toBeTruthy();
  });
});

describe('the read’s strip in words (EAR-C41)', () => {
  const deep = (strip: number[]) => ({ base: read(), rounds: { strip, list: strip.map((v, i) => ({ id: `r${i}`, date: `Sep ${i + 1}`, toPar18: v, toPar: `+${v}` })).reverse() }, where: null, closes: null, firmness: null }) as unknown as ChDeepInsight;
  const panel = (strip: number[], penalties?: Array<{ label: string; value: number }>) =>
    render(<ReadPanel read={read()} player={PLAYER} roster={[{ id: 'p1' }]} onClose={() => {}} deep={deep(strip)} penalties={penalties} />, { wrapper: Wrap });

  it('says the rounds and the average, and prints the newest', () => {
    panel([4, 2, 0, 6]);
    expect(screen.getByText('Score to par over 4 rounds: average 3.0 over par, newest round +6.')).toBeTruthy();
    expect(screen.getByText(/^Newest \+6/)).toBeTruthy();
  });

  it('does the same for penalties', () => {
    panel([], [1, 0, 2].map((value) => ({ label: '', value })));
    expect(screen.getByText('Penalties over 3 rounds: average 1.0 a round, newest round 2.')).toBeTruthy();
  });
});
