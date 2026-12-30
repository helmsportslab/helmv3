import { beforeEach, describe, expect, it, vi } from 'vitest';

/** PRAC-C12: the rain switch and Discard after it, against a stand-in for Supabase that knows the plan table's columns. The database functions themselves are not run. */
const COLUMNS = ['id', 'title', 'body', 'event_id', 'version', 'published_version', 'active_variant', 'status', 'edited_after_publish', 'team_id', 'step'];
const rpc = vi.fn();
let plan: Record<string, unknown>;
let liveBody: unknown;
let ownLines: { data: unknown; error: { message: string } | null };

function from(table: string) {
  const chain: Record<string, unknown> = {
    // `golf_practice_plan_lines` is read as a list: the filter chain itself is awaited.
    ...(table === 'golf_practice_plan_lines' ? { then: (done: (v: unknown) => unknown) => Promise.resolve(ownLines).then(done) } : {}),
    select: (cols: string) => {
      if (table === 'golf_practice_plans') {
        const unknown = cols.split(',').map((c) => c.trim()).filter((c) => !COLUMNS.includes(c));
        if (unknown.length) (chain as { failed?: string }).failed = unknown.join();
      }
      return chain;
    },
    eq: () => chain,
    in: () => Promise.resolve({ data: [{ id: 'p1', user_id: 'u1' }], error: null }),
    maybeSingle: () => {
      const failed = (chain as { failed?: string }).failed;
      if (failed) return Promise.resolve({ data: null, error: { code: '42703', message: `column ${failed} does not exist` } });
      if (table === 'golf_practice_plans') return Promise.resolve({ data: plan, error: null });
      if (table === 'golf_practice_plan_versions') return Promise.resolve({ data: { body: liveBody }, error: null });
      if (table === 'golf_events') return Promise.resolve({ data: { start_time: '2026-11-05T19:00:00Z', end_time: '2026-11-05T22:00:00Z', team_id: 't1' }, error: null });
      return Promise.resolve({ data: { timezone: 'America/New_York' }, error: null });
    },
  };
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: (...a: unknown[]) => rpc(...a) }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/coachhelm/v3/practice-plan/flag', () => ({ isPracticeTabEnabled: () => true, isPracticePlansEnabled: () => true }));
vi.mock('@/lib/golf/practice-fanout', () => ({ fanOutPracticePlan: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/server', () => ({ after: (fn: () => void) => fn() }));

import { discardPracticePlanEdits, switchPracticeVariant } from '../practice-publish';
import { fanOutPracticePlan } from '@/lib/golf/practice-fanout';

const block = (place: string) => ({ id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place, drill: null });
const common = { v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1'], groups: [] };
const both = (dry: string, wet: string | null) => ({ ...common, variants: { main: { blocks: [block(dry)] }, rain: wet === null ? null : { blocks: wet ? [block(wet)] : [] } } });
/** As `golf_practice_plan_publish` froze it. */
const frozen = (place: string) => ({ ...common, variant: 'main', blocks: [block(place)], title: 'Thursday', drills: {} });

/** The three functions the switch and the discard may call; `fail` names one that is refused. */
const answers = (fail?: { fn: string; message: string }) =>
  rpc.mockImplementation(async (fn: string) => {
    if (fn === fail?.fn) return { data: null, error: { message: fail.message } };
    if (fn === 'golf_practice_plan_set_variant') return { data: 8, error: null };
    if (fn === 'golf_practice_plan_save') return { data: [{ plan_id: 'plan-1', plan_version: 9, updated_at: '' }], error: null };
    return { data: [{ published_version: 9, document_id: 'd1', first_publish: false, recipients: [{ user_id: 'u1' }] }], error: null };
  });
const called = () => rpc.mock.calls.map((c) => c[0]);
const toRain = { planId: 'plan-1', expectedVersion: 7, variant: 'rain' as const };

beforeEach(() => {
  rpc.mockReset();
  answers();
  vi.mocked(fanOutPracticePlan).mockClear();
  plan = { id: 'plan-1', team_id: 't1', title: 'Thursday', step: 'blocks', status: 'published', body: both('Range', 'Indoor bay'), event_id: 'ev', version: 7, published_version: 6, edited_after_publish: false, active_variant: 'main' };
  liveBody = frozen('Range');
  ownLines = { data: [], error: null };
});

describe('switchPracticeVariant', () => {
  it('a published plan: switches once, publishes the rain stops, and tells the players they change for', async () => {
    // The publish reads the plan again, as the switch left it.
    rpc.mockImplementationOnce(async () => {
      plan = { ...plan, active_variant: 'rain', version: 8 };
      return { data: 8, error: null };
    });
    expect(await switchPracticeVariant(toRain)).toEqual({ success: true, version: 9, recipients: 1 });
    expect(rpc.mock.calls[0]).toEqual(['golf_practice_plan_set_variant', { p_plan_id: 'plan-1', p_expected_version: 7, p_variant: 'rain' }]);
    expect(called()).toEqual(['golf_practice_plan_set_variant', 'golf_practice_plan_publish']);
    expect(rpc.mock.calls[1]![1]).toMatchObject({ p_expected_version: 8, p_notified: true });
    expect(JSON.stringify(vi.mocked(fanOutPracticePlan).mock.calls[0]![3])).toContain('Indoor bay');
  });

  it('a rain plan whose stops are the same tells nobody, though every block of it has an id of its own', async () => {
    const wet = { ...both('Range', 'Range'), variants: { main: { blocks: [block('Range')] }, rain: { blocks: [{ ...block('Range'), id: 'w-rain' }] } } };
    plan = { ...plan, body: wet };
    rpc.mockImplementationOnce(async () => {
      plan = { ...plan, active_variant: 'rain', version: 8 };
      return { data: 8, error: null };
    });
    expect(await switchPracticeVariant(toRain)).toEqual({ success: true, version: 9, recipients: 0 });
    expect(rpc.mock.calls[1]).toMatchObject(['golf_practice_plan_publish', { p_changes: [], p_notified: false }]);
    expect(fanOutPracticePlan).not.toHaveBeenCalled();
  });

  it('a draft only remembers the choice: nothing is published and nobody is told', async () => {
    plan = { ...plan, status: 'draft', published_version: null };
    expect(await switchPracticeVariant(toRain)).toEqual({ success: true, version: 8, recipients: 0 });
    expect(called()).toEqual(['golf_practice_plan_set_variant']);
    expect(fanOutPracticePlan).not.toHaveBeenCalled();
  });

  it.each([
    ['a plan that changed since', { version: 9 }, 'This plan changed somewhere else. Load the latest.'],
    ['a plan with no rain layout', { body: both('Range', null) }, 'This plan has no rain plan yet. Add one in Edit plan.'],
    ['a plan already on it', { active_variant: 'rain' }, 'The rain plan is already on.'],
    ['other edits waiting', { edited_after_publish: true }, 'Publish or discard your other edits first. The switch would send them to players too.'],
    ['an empty rain layout', { body: both('Range', '') }, 'Fix the rain plan first. Add a block to publish.'],
  ])('refuses %s, and writes nothing', async (_name, over, error) => {
    plan = { ...plan, ...over };
    expect(await switchPracticeVariant(toRain)).toMatchObject({ success: false, error, code: 'CH-17119' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('a refused switch publishes nothing', async () => {
    answers({ fn: 'golf_practice_plan_set_variant', message: 'practice_plan_stale' });
    expect(await switchPracticeVariant(toRain)).toMatchObject({ success: false, stale: true });
    expect(called()).toEqual(['golf_practice_plan_set_variant']);
  });

  it('a publish that fails after the switch says who still has what', async () => {
    answers({ fn: 'golf_practice_plan_publish', message: 'timeout' });
    expect(await switchPracticeVariant(toRain)).toMatchObject({ success: false, error: 'The rain plan is on, but players still have the dry plan. Publish to send it.' });
    expect(fanOutPracticePlan).not.toHaveBeenCalled();
  });
});

describe('discardPracticePlanEdits after a switch that never reached players', () => {
  it('goes back to the dry plan first, and keeps the rain layout', async () => {
    plan = { ...plan, active_variant: 'rain', edited_after_publish: true };
    expect(await discardPracticePlanEdits({ planId: 'plan-1', expectedVersion: 7 })).toMatchObject({ success: true });
    expect(called()).toEqual(['golf_practice_plan_set_variant', 'golf_practice_plan_save', 'golf_practice_plan_publish']);
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_variant: 'main', p_expected_version: 7 });
    const save = rpc.mock.calls[1]![1] as { p_expected_version: number; p_body: { variants: { main: { blocks: Array<{ place: string }> }; rain: { blocks: Array<{ place: string }> } } } };
    expect(save.p_expected_version).toBe(8);
    expect([save.p_body.variants.main.blocks[0]?.place, save.p_body.variants.rain.blocks[0]?.place]).toEqual(['Range', 'Indoor bay']);
  });
});
