import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The publish action against a stand-in for Supabase. It reads the same column names the migration creates, so a wrong column fails here as it does on the database. The RPC itself is not run. */
const COLUMNS = ['id', 'title', 'body', 'event_id', 'version', 'published_version', 'active_variant'];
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
const revalidated = vi.hoisted(() => [] as string[]);
vi.mock('next/cache', () => ({ revalidatePath: (path: string) => revalidated.push(path) }));
vi.mock('next/server', () => ({ after: (fn: () => void) => fn() }));

import { publishPracticePlan } from '../practice-publish';
import { fanOutPracticePlan } from '@/lib/golf/practice-fanout';

const block = (place: string) => ({ id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place, drill: null });
const common = { v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1'], groups: [] };
const nested = (place: string) => ({ ...common, variants: { main: { blocks: [block(place)] }, rain: null } });
/** As `golf_practice_plan_publish` froze it. */
const frozen = (place: string) => ({ ...common, variant: 'main', blocks: [block(place)], title: 'Thursday', drills: {} });
const published = (version: number, first: boolean) => ({ data: [{ published_version: version, document_id: 'd1', first_publish: first, recipients: [{ user_id: 'u1' }] }], error: null });

beforeEach(() => {
  rpc.mockReset();
  vi.mocked(fanOutPracticePlan).mockClear();
  plan = { id: 'plan-1', title: 'Thursday', body: nested('Range'), event_id: 'ev', version: 1, published_version: null };
  liveBody = null;
  ownLines = { data: [], error: null };
});

describe('publishPracticePlan', () => {
  it('reads columns the plans table has, so a first publish reaches the RPC', async () => {
    rpc.mockResolvedValue(published(1, true));
    const res = await publishPracticePlan({ planId: 'plan-1', expectedVersion: 1, notify: 'now' });
    expect(res).toMatchObject({ success: true, version: 1, recipients: 1, firstPublish: true });
    expect(rpc).toHaveBeenCalledWith('golf_practice_plan_publish', expect.objectContaining({ p_plan_id: 'plan-1', p_expected_version: 1, p_changes: [], p_notified: true }));
    expect(vi.mocked(fanOutPracticePlan).mock.calls[0]![2]).toBe('published');
  });

  it('refreshes every page that shows the plan, so a coach’s next look is the published one (EAR-C73)', async () => {
    revalidated.length = 0;
    rpc.mockResolvedValue(published(1, true));
    await publishPracticePlan({ planId: 'plan-1', expectedVersion: 1, notify: 'now' });
    for (const path of ['/golf/dashboard', '/golf/dashboard/practice', '/golf/dashboard/practice/plan/plan-1', '/golf/dashboard/calendar']) expect(revalidated).toContain(path);
    // The old address only redirects: refreshing it did nothing.
    expect(revalidated).not.toContain('/golf/dashboard/team');
  });

  it('the first alert says when to be there, not only when it starts (PRAC-C5)', async () => {
    rpc.mockResolvedValue(published(1, true));
    await publishPracticePlan({ planId: 'plan-1', expectedVersion: 1, notify: 'now' });
    expect(JSON.stringify(vi.mocked(fanOutPracticePlan).mock.calls.at(-1)!)).toMatch(/2:00\sPM, be there at 1:45\sPM · You start on Range/);
    plan = { ...plan, body: { ...nested('Range'), arrivalBufferMin: 0 } };
    await publishPracticePlan({ planId: 'plan-1', expectedVersion: 1, notify: 'now' });
    expect(JSON.stringify(vi.mocked(fanOutPracticePlan).mock.calls.at(-1)!)).toMatch(/2:00\sPM · You start on Range/);
  });

  it('a republish diffs against the frozen version and sends the RPC strings', async () => {
    plan = { ...plan, version: 4, published_version: 1, body: nested('Back green') };
    liveBody = frozen('Range');
    rpc.mockResolvedValue(published(2, false));
    const res = await publishPracticePlan({ planId: 'plan-1', expectedVersion: 4, notify: 'now' });
    expect(res.success).toBe(true);
    const args = rpc.mock.calls[0]![1] as { p_changes: unknown[]; p_notified: boolean };
    expect(args.p_notified).toBe(true);
    expect(args.p_changes.length).toBeGreaterThan(0);
    for (const c of args.p_changes) expect(typeof c).toBe('string');
    expect(vi.mocked(fanOutPracticePlan).mock.calls[0]![2]).toBe('updated');
  });

  it('a wording-only republish tells nobody', async () => {
    plan = { ...plan, version: 4, published_version: 1, body: nested('Range') };
    liveBody = frozen('Range');
    rpc.mockResolvedValue(published(2, false));
    await publishPracticePlan({ planId: 'plan-1', expectedVersion: 4, notify: 'now' });
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_changes: [], p_notified: false });
    expect(fanOutPracticePlan).not.toHaveBeenCalled();
  });

  it('with the rain plan on, the rain layout is what is compared and told (PRAC-C12)', async () => {
    plan = { ...plan, version: 5, published_version: 1, active_variant: 'rain', body: { ...nested('Range'), variants: { main: { blocks: [block('Range')] }, rain: { blocks: [block('Indoor bay')] } } } };
    liveBody = frozen('Range');
    rpc.mockResolvedValue(published(2, false));
    await publishPracticePlan({ planId: 'plan-1', expectedVersion: 5, notify: 'now' });
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_notified: true });
    expect(JSON.stringify(vi.mocked(fanOutPracticePlan).mock.calls[0]![3])).toContain('Indoor bay');
  });

  it('with the rain plan on, a rain layout with nothing in it is refused (PRAC-C12)', async () => {
    plan = { ...plan, active_variant: 'rain', body: { ...nested('Range'), variants: { main: { blocks: [block('Range')] }, rain: { blocks: [] } } } };
    expect(await publishPracticePlan({ planId: 'plan-1', expectedVersion: 1, notify: 'now' })).toMatchObject({ success: false, code: 'CH-17116' });
    expect(rpc).not.toHaveBeenCalled();
  });

  describe('who a republish tells (PRAC-C1)', () => {
    const own = (lines: Record<string, string>) => ({ id: 'o', kind: 'own', title: 'Own work', len: 30, coach: null, note: '', place: 'Range', lines });
    const two = { ...common, players: ['p1', 'p2'] };
    const draft = (place: string, lines: Record<string, string>) => ({ ...two, variants: { main: { blocks: [block(place), own(lines)] }, rain: null } });
    const RECIPIENTS = [{ user_id: 'u1', role: 'player', player_id: 'p1' }, { user_id: 'u2', role: 'player', player_id: 'p2' }, { user_id: 'uc', role: 'coach', coach_id: 'c1' }];
    const republish = async (body: unknown) => {
      plan = { ...plan, version: 4, published_version: 1, body };
      liveBody = { ...two, variant: 'main', blocks: [block('Range'), own({})], title: 'Thursday', drills: {} };
      rpc.mockResolvedValue({ data: [{ published_version: 2, document_id: 'd1', first_publish: false, recipients: RECIPIENTS }], error: null });
      return publishPracticePlan({ planId: 'plan-1', expectedVersion: 4, notify: 'now' });
    };
    const notices = () => vi.mocked(fanOutPracticePlan).mock.calls[0]![3];

    it('two players with different changes get two different lines, and the count is the people told', async () => {
      ownLines = { data: [{ block_id: 'o', player_id: 'p1', line: 'Wedges' }, { block_id: 'o', player_id: 'p2', line: 'Lag' }], error: null };
      const res = await republish(draft('Back green', { p1: 'Bunkers', p2: 'Lag' }));
      const by = new Map(notices().flatMap((n) => n.userIds.map((u) => [u, n.body])));
      expect(by.get('u1')).toBe('Go to Back green at 2:00 PM, not Range · 1 more change');
      expect(by.get('u2')).toBe('Go to Back green at 2:00 PM, not Range');
      expect(by.get('uc')).toBe('The plan changed for 2 players');
      expect(res).toMatchObject({ recipients: 3 });
    });

    it('a player whose plan is the same is not told, and is not counted', async () => {
      ownLines = { data: [{ block_id: 'o', player_id: 'p1', line: 'Wedges' }, { block_id: 'o', player_id: 'p2', line: 'Lag' }], error: null };
      const res = await republish(draft('Range', { p1: 'Bunkers', p2: 'Lag' }));
      expect(notices().flatMap((n) => n.userIds).sort()).toEqual(['u1', 'uc']);
      expect(res).toMatchObject({ recipients: notices().flatMap((n) => n.userIds).length });
      // The words of one player's own work never reach the version, the alert or another player.
      expect(JSON.stringify([rpc.mock.calls, notices()])).not.toContain('Bunkers');
    });

    it('own work that is the same is not a change, even when its lines could not be read', async () => {
      ownLines = { data: null, error: { message: 'timeout' } };
      const res = await republish(draft('Range', { p1: 'Wedges' }));
      expect(rpc.mock.calls[0]![1]).toMatchObject({ p_changes: [], p_notified: false });
      expect(fanOutPracticePlan).not.toHaveBeenCalled();
      expect(res).toMatchObject({ success: true, recipients: 0 });
    });
  });
});
