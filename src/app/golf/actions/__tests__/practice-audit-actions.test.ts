import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The Practice actions' fixes from the audit of 1 Dec 2026: delete refuses a published plan and a delete that removed nothing,
 * library changes that touched no row fail, publish reads the team's zone from golf_team_settings, a save drops players who left
 * the team, and Discard edits puts the live version back without telling anyone (RULES R13, R16).
 */
type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number };
const answers = new Map<string, Result[]>();
const calls: Array<{ table: string; op: string }> = [];
const next = (table: string): Result => answers.get(table)?.shift() ?? { data: null, error: null };

function from(table: string) {
  let op = 'select';
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    limit: () => chain,
    order: () => chain,
    update: () => ((op = 'update'), chain),
    delete: () => ((op = 'delete'), chain),
    insert: () => ((op = 'insert'), chain),
    maybeSingle: () => (calls.push({ table, op }), Promise.resolve(next(table))),
    single: () => (calls.push({ table, op }), Promise.resolve(next(table))),
    then: (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => (calls.push({ table, op }), Promise.resolve(next(table)).then(ok, bad)),
  };
  return chain;
}
const rpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: (...a: unknown[]) => rpc(...a), auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/practice-plan/flag', () => ({ isPracticeTabEnabled: () => true, isPracticePlansEnabled: () => true }));
vi.mock('@/lib/golf/practice-fanout', () => ({ fanOutPracticePlan: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/server', () => ({ after: (fn: () => void) => fn() }));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn() }));
vi.mock('@/app/actions/messages', () => ({ sendMessage: vi.fn() }));

import { undoPracticePlanDraft } from '../coachhelm-practice-plans';
import { deletePracticePlan, savePracticePlan } from '../practice-plans';
import { discardPracticePlanEdits, publishPracticePlan, takeDownPracticePlan } from '../practice-publish';
import { archiveTeamDrill, deletePracticeTemplate } from '../practice-library';

const block = (id: string, len: number, place = 'Range') => ({ id, kind: 'team', title: id === 'w' ? 'Warm-up' : 'Chipping', len, coach: null, note: '', place, drill: null });
const own = { id: 'o', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { p1: 'Wedges', p2: 'Putts' } };
const body = (blocks: unknown[], players = ['p1', 'p2']) => ({ v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players, groups: [], variants: { main: { blocks }, rain: null } });
const set = (table: string, ...r: Result[]) => answers.set(table, r);

beforeEach(() => {
  answers.clear();
  calls.length = 0;
  rpc.mockReset();
});

describe('deletePracticePlan (RULES R16)', () => {
  it('refuses a published plan: take it down first', async () => {
    set('golf_practice_plans', { data: { status: 'published' }, error: null });
    const r = await deletePracticePlan({ planId: 'pl' });
    expect(r).toMatchObject({ success: false, error: 'This plan is published. Take it down first, then delete it.' });
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
  });
  it('a delete that removed no row is a failure, not a success', async () => {
    set('golf_practice_plans', { data: { status: 'draft' }, error: null }, { data: [], error: null });
    expect((await deletePracticePlan({ planId: 'pl' })).success).toBe(false);
  });
  it('a draft that is deleted says so', async () => {
    set('golf_practice_plans', { data: { status: 'draft' }, error: null }, { data: [{ id: 'pl' }], error: null });
    expect((await deletePracticePlan({ planId: 'pl' })).success).toBe(true);
  });
  // A plan taken down is a draft again, and its players' scores still hang off it: the delete would take them with it.
  it('keeps a taken-down plan that has players’ drill scores, and says how many', async () => {
    set('golf_practice_plans', { data: { status: 'draft' }, error: null }, { data: [{ id: 'pl' }], error: null });
    set('golf_practice_drill_results', { data: null, error: null, count: 3 });
    const r = await deletePracticePlan({ planId: 'pl' });
    expect(r).toMatchObject({ success: false, code: 'CH-17008', error: 'Players’ scores are saved in this plan (3 drill scores), so it can’t be deleted.' });
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
  });
  it('deletes nothing when the scores couldn’t be read', async () => {
    set('golf_practice_plans', { data: { status: 'draft' }, error: null }, { data: [{ id: 'pl' }], error: null });
    set('golf_practice_drill_results', { data: null, error: { message: 'timeout', code: '57014' } });
    const r = await deletePracticePlan({ planId: 'pl' });
    expect(r).toMatchObject({ success: false, error: 'Couldn’t check for players’ practice scores. Nothing was deleted. Try again.' });
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
  });
});

describe('undoPracticePlanDraft (CoachHelm’s Undo on a plan it just saved)', () => {
  const undo = () => undoPracticePlanDraft({ planId: 'pl', created: true, savedAt: new Date().toISOString() });
  it('takes the new draft back', async () => {
    set('golf_practice_plans', { data: [{ id: 'pl' }], error: null });
    expect(await undo()).toMatchObject({ success: true });
  });
  it('keeps a plan that has scores', async () => {
    set('golf_practice_plans', { data: [{ id: 'pl' }], error: null });
    set('golf_practice_drill_results', { data: null, error: null, count: 1 });
    expect((await undo()).success).toBe(false);
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
  });
  it('says so when no draft was there to take back, as when it was published in between', async () => {
    set('golf_practice_plans', { data: [], error: null });
    expect((await undo()).success).toBe(false);
  });
});

describe('library changes check they changed a row', () => {
  it('archive and template delete fail when no row was touched', async () => {
    set('golf_team_drills', { data: [], error: null });
    expect(await archiveTeamDrill({ drillId: 'd', archived: true })).toMatchObject({ success: false, code: 'CH-17006' });
    set('golf_practice_templates', { data: [], error: null });
    expect(await deletePracticeTemplate({ teamId: 't1', templateId: 'x' })).toMatchObject({ success: false, code: 'CH-17006' });
  });
  it('and succeed when one was', async () => {
    set('golf_team_drills', { data: [{ id: 'd' }], error: null });
    expect((await archiveTeamDrill({ drillId: 'd', archived: true })).success).toBe(true);
  });
});

describe('publish uses the team’s own zone (golf_team_settings)', () => {
  it('a Pacific team’s What changed reads Pacific times', async () => {
    set('golf_practice_plans', { data: { id: 'pl', title: 'Thursday', body: body([block('w', 60), block('c', 30)], ['p1']), event_id: 'ev', version: 4, published_version: 1 }, error: null });
    set('golf_practice_plan_versions', { data: { body: { v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1'], groups: [], blocks: [block('w', 30), block('c', 30)] } }, error: null });
    set('golf_events', { data: { start_time: '2026-11-05T19:00:00Z', end_time: '2026-11-05T22:00:00Z', team_id: 't1' }, error: null });
    set('golf_team_settings', { data: { timezone: 'America/Los_Angeles' }, error: null });
    set('golf_teams', { data: { timezone: 'America/New_York' }, error: null });
    rpc.mockResolvedValue({ data: [{ published_version: 2, document_id: null, first_publish: false, recipients: [] }], error: null });
    const r = await publishPracticePlan({ planId: 'pl', expectedVersion: 4, notify: 'now' });
    expect(r.success).toBe(true);
    const changes = (rpc.mock.calls[0]![1] as { p_changes: string[] }).p_changes.join(' ');
    // 19:00Z is 11:00 AM in Los Angeles and 2:00 PM in New York: Chipping moves from 11:30 to 12:00 Pacific.
    expect(changes).toMatch(/12:00/);
    expect(changes).not.toMatch(/3:00/);
    expect(calls.some((c) => c.table === 'golf_team_settings')).toBe(true);
  });
  // O-2 (Codex review on #3085): the scheduled publish runs on the service role, which golf_practice_plan_windows answers
  // nothing for, so publish reads the plan's own time from the plan row itself.
  it('times What changed from the plan’s own start, read from the plan row', async () => {
    set(
      'golf_practice_plans',
      { data: { id: 'pl', title: 'Thursday', body: body([block('w', 60), block('c', 30)], ['p1']), event_id: 'ev', version: 4, published_version: 1 }, error: null },
      { data: { starts_at: '2026-11-05T21:00:00Z', ends_at: '2026-11-05T23:00:00Z' }, error: null },
    );
    set('golf_practice_plan_versions', { data: { body: { v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1'], groups: [], blocks: [block('w', 30), block('c', 30)] } }, error: null });
    set('golf_events', { data: { start_time: '2026-11-05T19:00:00Z', end_time: '2026-11-05T22:00:00Z', team_id: 't1' }, error: null });
    set('golf_team_settings', { data: { timezone: 'America/Los_Angeles' }, error: null });
    rpc.mockResolvedValue({ data: [{ published_version: 2, document_id: null, first_publish: false, recipients: [] }], error: null });
    const r = await publishPracticePlan({ planId: 'pl', expectedVersion: 4, notify: 'now' });
    expect(r.success).toBe(true);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['golf_practice_plan_publish']);
    const changes = (rpc.mock.calls[0]![1] as { p_changes: string[] }).p_changes.join(' ');
    // The plan starts at 21:00Z, 1:00 PM in Los Angeles (the event: 11:00 AM). Chipping moves from 1:30 to 2:00.
    expect(changes).toMatch(/2:00/);
    expect(changes).not.toMatch(/12:00/);
  });
});

describe('save drops players who left the team', () => {
  it('sends the save a body with only active members', async () => {
    set('golf_practice_plans', { data: { team_id: 't1' }, error: null });
    set('golf_team_members', { data: [{ player_id: 'p1' }], error: null });
    rpc.mockResolvedValue({ data: [{ plan_id: 'pl', plan_version: 2, updated_at: '' }], error: null });
    await savePracticePlan({ planId: 'pl', expectedVersion: 1, title: 'T', step: 'blocks', body: body([own]) as never });
    const sent = (rpc.mock.calls.at(-1) as [string, { p_body: { players: string[] } }])[1].p_body;
    expect(sent.players).toEqual(['p1']);
    expect(JSON.stringify(sent)).not.toContain('Putts');
  });
});

describe('Discard edits (RULES R13)', () => {
  it('saves the live version, Own work lines included, then republishes telling nobody', async () => {
    set('golf_practice_plans', { data: { id: 'pl', status: 'published', published_version: 3, body: body([block('w', 90)]), step: 'review', active_variant: 'main' }, error: null }, { data: { team_id: 't1' }, error: null });
    set('golf_practice_plan_versions', { data: { title: 'Thursday', body: { v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2'], groups: [], blocks: [block('w', 30), { ...own, lines: {} }] } }, error: null });
    set('golf_practice_plan_lines', { data: [{ block_id: 'o', player_id: 'p1', line: 'Wedges' }, { block_id: 'o', player_id: 'p2', line: 'Putts' }], error: null });
    set('golf_team_members', { data: [{ player_id: 'p1' }, { player_id: 'p2' }], error: null });
    rpc.mockResolvedValueOnce({ data: [{ plan_id: 'pl', plan_version: 8, updated_at: '' }], error: null }).mockResolvedValueOnce({ data: [{ published_version: 4 }], error: null });
    const r = await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 7 });
    expect(r).toMatchObject({ success: true, version: 4 });
    const [saveName, save] = rpc.mock.calls[0] as [string, { p_expected_version: number; p_title: string; p_body: { variants: { main: { blocks: Array<{ len: number; lines?: Record<string, string> }> } } } }];
    expect(saveName).toBe('golf_practice_plan_save');
    expect(save.p_expected_version).toBe(7);
    expect(save.p_title).toBe('Thursday');
    expect(save.p_body.variants.main.blocks[0]?.len).toBe(30);
    expect(save.p_body.variants.main.blocks[1]?.lines).toEqual({ p1: 'Wedges', p2: 'Putts' });
    expect(rpc.mock.calls[1]).toEqual(['golf_practice_plan_publish', { p_plan_id: 'pl', p_expected_version: 8, p_changes: [], p_notified: false }]);
  });
  it('refuses a draft, and writes nothing when the live lines can’t be read', async () => {
    set('golf_practice_plans', { data: { id: 'pl', status: 'draft', published_version: null, body: body([]), step: 'blocks' }, error: null });
    expect((await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 1 })).success).toBe(false);
    set('golf_practice_plans', { data: { id: 'pl', status: 'published', published_version: 3, body: body([block('w', 30)]), step: 'blocks' }, error: null });
    set('golf_practice_plan_versions', { data: { title: 'T', body: {} }, error: null });
    set('golf_practice_plan_lines', { data: null, error: { message: 'boom' } });
    expect((await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 1 })).success).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

/**
 * Codex review of PR #2714: a republish freezes each drill as the bank has it now (migration 010600), so Discard would hand players
 * a drill edited since the publish. The cards below are what that publish froze and what it would freeze from these rows.
 */
describe('Discard edits never republishes a drill that changed since publish', () => {
  const teamRow = { id: 'd1', name: 'Ladder putting', area: 'putting', kind: 'skill', minutes: 15, players: 'any', equipment: ['tees'], setup: 'Tees at 3, 6 and 9 feet', goal: 'Hole 9 of 12', scoring: [{ label: 'Make', points: 1 }], levels: { par: '6', birdie: '9' }, tags: ['lag'], media_url: null, diagram: 'auto' };
  const libRow = { id: 'g1', title: 'Clock drill', category: 'putting', duration_min: 10, description: 'Twelve putts around the hole', tags: null, video_url: null };
  // Key order as Postgres writes jsonb (shorter keys first), not as the rows above: the comparison must not care.
  const frozen = {
    'lib:g1': { src: 'lib', name: 'Clock drill', tags: null, setup: 'Twelve putts around the hole', minutes: 10, category: 'putting', diagram: 'auto', mediaUrl: null },
    'team:d1': { src: 'team', area: 'putting', goal: 'Hole 9 of 12', kind: 'skill', name: 'Ladder putting', tags: ['lag'], setup: 'Tees at 3, 6 and 9 feet', levels: { par: '6', birdie: '9' }, diagram: 'auto', minutes: 15, players: 'any', scoring: [{ label: 'Make', points: 1 }], mediaUrl: null, equipment: ['tees'] },
  };
  const drillBlock = { ...block('w', 30), drill: { src: 'team', id: 'd1' } };
  const libBlock = { ...block('c', 30), drill: { src: 'lib', id: 'g1' } };
  const arrange = (team: Result, lib: Result = { data: [libRow], error: null }) => {
    set('golf_practice_plans', { data: { id: 'pl', team_id: 't1', status: 'published', published_version: 3, body: body([drillBlock, libBlock]), step: 'review', active_variant: 'main' }, error: null }, { data: { team_id: 't1' }, error: null });
    set('golf_practice_plan_versions', { data: { title: 'Thursday', body: { v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2'], groups: [], blocks: [drillBlock, libBlock], drills: frozen } }, error: null });
    set('golf_practice_plan_lines', { data: [], error: null });
    set('golf_team_members', { data: [{ player_id: 'p1' }, { player_id: 'p2' }], error: null });
    set('golf_team_drills', team);
    set('golf_drills', lib);
    rpc.mockImplementation(async (fn: string) => (fn === 'golf_practice_plan_save' ? { data: [{ plan_id: 'pl', plan_version: 8, updated_at: '' }], error: null } : fn === 'golf_practice_plan_publish' ? { data: [{ published_version: 4 }], error: null } : { data: null, error: null }));
  };

  it('a drill edited in the library: the draft is set back, nothing is republished, any schedule is cleared, and the note says why', async () => {
    arrange({ data: [{ ...teamRow, goal: 'Hole 10 of 12' }], error: null });
    const r = await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 7 });
    expect(r).toMatchObject({ success: true, version: 3 });
    expect(r.success && r.note).toMatch(/changed in your library since you published/);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['golf_practice_plan_save', 'golf_practice_plan_set_publish_at']);
    expect(rpc.mock.calls[1]![1]).toEqual({ p_plan_id: 'pl', p_publish_at: null });
  });
  it('a drill deleted from the library counts as changed too (the publish would drop its card)', async () => {
    arrange({ data: [], error: null });
    await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 7 });
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain('golf_practice_plan_publish');
  });
  it('every drill as it was frozen: republished telling nobody, as before', async () => {
    arrange({ data: [teamRow], error: null });
    const r = await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 7 });
    expect(r).toMatchObject({ success: true, version: 4 });
    expect(r.success && r.note).toBeFalsy();
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['golf_practice_plan_save', 'golf_practice_plan_publish']);
  });
  it('writes nothing when the drills can’t be read', async () => {
    arrange({ data: null, error: { message: 'boom' } });
    expect(await discardPracticePlanEdits({ planId: 'pl', expectedVersion: 7 })).toMatchObject({ success: false, code: 'CH-17003' });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('take down clears a scheduled publish (RULES F6, migration review 2 Dec)', () => {
  it('takes the plan down, then cancels its publish time so the cron can’t put it back up', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'golf_practice_plan_take_down' ? { data: [{ plan_version: 5, recipients: [] }], error: null } : { data: null, error: null }));
    const r = await takeDownPracticePlan({ planId: 'p1', expectedVersion: 4, notify: false });
    expect(r.success).toBe(true);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['golf_practice_plan_take_down', 'golf_practice_plan_set_publish_at']);
    expect(rpc).toHaveBeenLastCalledWith('golf_practice_plan_set_publish_at', { p_plan_id: 'p1', p_publish_at: null });
  });
  it('does not clear anything when the take down was refused', async () => {
    rpc.mockImplementation(async () => ({ data: null, error: { message: 'practice_plan_stale' } }));
    const r = await takeDownPracticePlan({ planId: 'p1', expectedVersion: 4, notify: false });
    expect(r.success).toBe(false);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['golf_practice_plan_take_down']);
  });
});
