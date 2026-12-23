import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** PRAC-C48 and C51: a part of a practice page that failed to read says so with Try again, and a part that isn't there says nothing. Synthetic ids only. */
type Answer = { data?: unknown; error?: { code?: string; message: string } | null };
const BOOM = { code: 'XX000', message: 'boom' };
const MISSING = { code: 'PGRST205', message: 'Could not find the table' };
const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown>, rpc: {} as Record<string, unknown> }));
const who = vi.hoisted(() => ({ role: 'player' as 'player' | 'coach' }));

/** A table that answers with its fixture, filtered by `eq` where the fixture has rows, newest first, cut by `limit`. */
function from(table: string) {
  const answer = (db.tables[table] ?? { data: [], error: null }) as Answer;
  let rows = Array.isArray(answer.data) ? [...(answer.data as Array<Record<string, unknown>>)] : null;
  const done = () => Promise.resolve(answer.error ? { data: null, error: answer.error } : { data: rows ?? answer.data ?? null, error: null });
  const chain = {
    select: () => chain,
    eq: (k: string, v: unknown) => ((rows = rows?.filter((r) => !(k in r) || r[k] === v) ?? null), chain),
    in: (k: string, v: unknown[]) => ((rows = rows?.filter((r) => !(k in r) || v.includes(r[k])) ?? null), chain),
    order: () => ((rows = rows?.sort((a, b) => String(b.entered_at).localeCompare(String(a.entered_at))) ?? null), chain),
    limit: (n: number) => ((rows = rows?.slice(0, n) ?? null), chain),
    maybeSingle: () => Promise.resolve(answer.error ? { data: null, error: answer.error } : { data: rows ? (rows[0] ?? null) : (answer.data ?? null), error: null }),
    then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => done().then(ok, no),
  };
  return chain;
}
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: vi.fn(), notFound: vi.fn(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/practice' }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: async (fn: string) => db.rpc[fn] ?? { data: null, error: { code: 'PGRST202', message: 'none' } } }) }));
vi.mock('@/lib/golf/player-profiles', () => ({ readGolfPlayerProfiles: async () => ({ data: [], error: null }) }));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('../../../data/season', async (orig) => ({ ...(await orig<object>()), loadTeamZone: async () => 'America/New_York' }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ userId: 'u1', role: who.role, player: who.role === 'player' ? { id: 'p1' } : null }) }));
vi.mock('../../../routes/team', () => ({ resolveClubhouseTeam: async () => ({ teamId: 't1', role: who.role, playerId: who.role === 'player' ? 'p1' : null }) }));
vi.mock('../../../data/practice-plan', () => ({
  loadPlayerPlan: async () => ({ status: 'ready', plan: { title: 'Thursday practice' }, formatFailed: false }),
  loadPlayerPractice: async () => ({ status: 'ready', data: {} }),
  loadCoachPlan: async () => ({ status: 'ready', plan: {}, formatFailed: false, coach: { teamId: 't1', status: { status: 'published', cancelled: false }, start: new Date(), zone: 'UTC', body: { variants: { main: { blocks: [] } } }, variant: 'main', drift: [], roster: { out: [], missing: 0, ungrouped: 0 } } }),
  loadPlanDrills: vi.fn(),
  loadPlanDrift: vi.fn(),
}));
vi.mock('../../../data/practice-home', () => ({ loadCoachPracticeHome: vi.fn(), loadPlanForBuilder: vi.fn(), loadPlayerPracticeHome: async () => ({ status: 'ready', data: { next: { planId: PLAN, startsAt: null } } }) }));
vi.mock('../../coachhelm/plan/player/PlayerPractice', () => ({ PlayerPractice: ({ ownWork, scores }: { ownWork: ReactNode; scores: ReactNode }) => <main>{ownWork}{scores}</main> }));
vi.mock('../PlayerPracticeHome', () => ({ PlayerPracticeHome: ({ makeups, ownWork }: { makeups: ReactNode; ownWork: ReactNode }) => <main>{ownWork}{makeups}</main> }));
vi.mock('../CoachPlanPage', () => ({ CoachPlanPage: ({ notice, beside }: { notice: ReactNode; beside: ReactNode }) => <main>{notice}{beside}</main> }));
vi.mock('../PlanFollowUp', async (orig) => ({ ...(await orig<object>()), PlanFollowUp: () => <p>Follow-up</p> }));

const PLAN = '00000000-0000-4000-8000-000000000001';
const { PracticeHomeRoute, PracticePlanRoute } = await import('../../../routes/practice');
const { loadPlanScores } = await import('../../../data/practice-scores');
const { planScores } = await import('@/lib/golf/practice-scores');

const DRILLS = { data: ['a', 'b'].map((d) => ({ team_id: 't1', block_id: `b-${d}`, drill_id: d, name: d, score_format: { type: 'makes', attempts: 10 }, scoring: [] })), error: null };
const result = (id: string, drill: string, at: string, plan = `plan-${id}`) => ({ id, plan_id: plan, block_id: `b-${drill}`, drill_id: drill, player_id: 'p1', format: 'makes', value: 5, attempts: 10, entered_at: at });
const said = () => document.querySelector('[data-ch-code="CH-17122"]');
const page = async (route: 'plan' | 'home') => render((route === 'plan' ? await PracticePlanRoute({ planId: PLAN }) : await PracticeHomeRoute({})) as ReactElement);

beforeEach(() => {
  who.role = 'player';
  db.tables = {};
  db.rpc = { golf_practice_plan_scored_drills: DRILLS, golf_practice_my_makeups: { data: [], error: null } };
});
afterEach(cleanup);

describe('a part that failed to read says so; one that isn’t there says nothing (PRAC-C48)', () => {
  it.each(['plan', 'home'] as const)('a player’s %s page: their scores, their own work, or both', async (route) => {
    await page(route);
    expect(said()).toBeNull();
    cleanup();
    db.tables = { golf_practice_drill_results: { error: BOOM } };
    await page(route);
    expect(said()?.textContent).toContain('Your scores didn’t load');
    expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
    cleanup();
    db.tables = { golf_practice_drill_results: { error: BOOM }, golf_practice_plan_lines: { error: BOOM } };
    await page(route);
    expect(said()?.textContent).toContain('Your scores and your own work didn’t load');
    cleanup();
    db.tables = { golf_practice_drill_results: { error: MISSING }, golf_practice_plan_lines: { error: MISSING } };
    await page(route);
    expect(said()).toBeNull();
  });

  it('a coach’s plan page: the scores, and the follow-up', async () => {
    who.role = 'coach';
    const plan = { data: [{ id: PLAN, team_id: 't1', kind: 'event', status: 'published', event_id: 'e1', published_version: 1 }] };
    db.tables = { golf_practice_plans: plan };
    await page('plan');
    expect(said()).toBeNull();
    cleanup();
    db.tables = { golf_practice_plans: plan, golf_practice_drill_results: { error: BOOM }, golf_practice_plan_lines: { error: BOOM } };
    await page('plan');
    expect(said()?.textContent).toContain('The scores and own work didn’t load');
    expect(screen.getByText('Follow-up')).toBeTruthy();
    cleanup();
    db.tables = { golf_practice_plans: { error: BOOM } };
    await page('plan');
    expect(said()?.textContent).toContain('Own work and make-ups didn’t load');
  });
});

describe('a player’s last few scores, for each drill (PRAC-C51)', () => {
  it('a drill done daily never uses up another drill’s, and this plan’s own are read whatever came later', async () => {
    const daily = Array.from({ length: 220 }, (_, i) => result(`a${i}`, 'a', new Date(Date.UTC(2026, 10, 30) - i * 3_600_000).toISOString()));
    const older = ['2026-08-03', '2026-08-02', '2026-08-01'].map((d, i) => result(`b${i}`, 'b', `${d}T12:00:00Z`));
    db.tables = { golf_practice_drill_results: { data: [...daily, ...older, result('mine', 'a', '2026-07-01T12:00:00Z', PLAN)] } };
    const got = await loadPlanScores(PLAN, { role: 'player', playerId: 'p1' });
    if (!got || got === 'failed') throw new Error('the scores did not read');
    const { today, earlier } = planScores(got.results, { planId: PLAN, startsAt: null });
    expect([earlier.filter((r) => r.drillId === 'a').length, earlier.filter((r) => r.drillId === 'b').length]).toEqual([5, 3]);
    expect(today.map((r) => r.id)).toEqual(['mine']);
  });
});
