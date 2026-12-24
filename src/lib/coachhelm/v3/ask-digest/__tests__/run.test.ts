import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import type { DigestBatchClient, DigestBatchRequest, DigestBatchResult } from '../batch';
import { ASK_PATH, DEFAULT_DAILY_CAP_USD, digestPushMessage, namedPlayers, parseDailyCapUsd, runAskDigest, type DigestRunDeps, type DigestSources } from '../run';
import { DIGEST_TABLE } from '../store';
import { DIGEST_RESERVE_USD } from '../wording';
import { tournament } from './fixtures';

const NOW = new Date('2026-12-08T12:50:00.000Z');
const TEAM = 'team-1';
const EVENT = { kind: 'tournament' as const, id: '00000000-0000-0000-0000-0000000000e1', name: 'Spring Invitational', finishedAt: '2026-12-07T23:00:00.000Z' };

function tables(over: { push?: boolean; enabled?: boolean } = {}) {
  return {
    golf_teams: [{ id: TEAM, name: 'State', timezone: 'America/New_York', is_test: false }],
    golf_team_settings: [{ team_id: TEAM, timezone: 'America/Denver' }],
    golf_team_coachhelm_settings: [{ team_id: TEAM, enabled: over.enabled ?? true, preferences: over.push ? { ask_digest_push: true } : {} }],
    golf_team_coach_staff: [
      { team_id: TEAM, coach_id: 'coach-head' },
      { team_id: TEAM, coach_id: 'coach-asst' },
    ],
    golf_coaches: [
      { id: 'coach-head', user_id: 'user-head' },
      { id: 'coach-asst', user_id: 'user-asst' },
    ],
    [DIGEST_TABLE]: [] as Array<Record<string, unknown>>,
  };
}

function sources(figures = tournament()): DigestSources & { figures: ReturnType<typeof vi.fn> } {
  return {
    finishedEvents: vi.fn(async () => ({ events: [EVENT], failed: false })),
    figures: vi.fn(async () => figures),
  };
}

/** A scripted Message Batches client: records what was sent; `ended` and `answer` decide what a later tick collects. */
function fakeBatch(answer: (req: DigestBatchRequest) => DigestBatchResult['result']) {
  const sent: DigestBatchRequest[][] = [];
  let ended = false;
  const client: DigestBatchClient = {
    create: vi.fn(async (requests: DigestBatchRequest[]) => {
      sent.push(requests);
      return { id: `batch-${sent.length}` };
    }),
    status: vi.fn(async () => (ended ? 'ended' : 'in_progress')),
    results: (id: string) => ({
      async *[Symbol.asyncIterator]() {
        const batch = sent[Number(id.split('-')[1]) - 1] ?? [];
        for (const r of batch) yield { custom_id: r.custom_id, result: answer(r) } as DigestBatchResult;
      },
    }),
  };
  return { client, sent, end: () => (ended = true) };
}

const goodWording = (req: DigestBatchRequest): DigestBatchResult['result'] => {
  const body = JSON.parse(req.params.messages[0]!.content as string) as { lines: Array<{ id: string; text: string }> };
  const lines = body.lines.map((l) => (l.id === 'above' ? { id: 'above', text: 'Ava averaged 71.5 here, 2.3 better than her 73.8 season average.' } : { id: l.id, text: l.text }));
  return {
    type: 'succeeded',
    message: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ lines }), citations: null }], usage: { input_tokens: 1200, output_tokens: 600 } },
  } as never;
};

/** Consent lookups that answer yes for every id except the ones listed (5.1.2(i)). */
function everyoneConsents(except: { coaches?: string[]; players?: string[] } = {}): DigestRunDeps['consent'] {
  const answer = (no: string[] = []) => vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, !no.includes(id)] as const)));
  return { coaches: answer(except.coaches), players: answer(except.players) };
}

function deps(sb: unknown, over: Partial<DigestRunDeps> = {}): DigestRunDeps & { pushes: Array<{ userId: string; title: string; body: string; url: string }>; faults: string[] } {
  const pushes: Array<{ userId: string; title: string; body: string; url: string }> = [];
  const faults: string[] = [];
  return {
    sb: sb as never,
    now: NOW,
    sources: sources(),
    batch: null,
    dailyCapUsd: 1,
    consent: everyoneConsents(),
    push: async (userId, m) => {
      pushes.push({ userId, ...m });
    },
    fault: async (step, code) => {
      faults.push(`${step}:${code}`);
    },
    pushes,
    faults,
    ...over,
  };
}

describe('runAskDigest', () => {
  it('does nothing, quietly, until the held migration is applied (42P01 / PGRST205)', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      const missing = { from: () => ({ select: () => ({ limit: async () => ({ data: null, error: { code, message: 'relation does not exist' } }) }) }) };
      const d = deps(missing, { sources: sources() });
      const s = await runAskDigest(d);
      expect(s.set_up).toBe(false);
      expect(s.errors).toBe(0);
      expect(d.faults).toEqual([]);
      expect(d.sources.finishedEvents).not.toHaveBeenCalled();
    }
  });

  it('reads each team on the clock its coach picked in Settings', async () => {
    const d = deps(createFakeSupabase({ tables: tables() }));
    await runAskDigest(d);
    expect(vi.mocked(d.sources.finishedEvents).mock.calls[0]?.[0]).toMatchObject({ id: TEAM, timezone: 'America/Denver' });
  });

  it('writes one digest per coach per event with the template words, and a re-run writes nothing twice', async () => {
    const t = tables();
    const sb = createFakeSupabase({ tables: t });
    const first = await runAskDigest(deps(sb));
    expect(first.digests_written).toBe(2);
    const rows = t[DIGEST_TABLE];
    expect(rows.map((r) => r.coach_id).sort()).toEqual(['coach-asst', 'coach-head']);
    expect(rows[0]).toMatchObject({ team_id: TEAM, event_kind: 'tournament', event_id: EVENT.id, event_name: EVENT.name, wording: 'template' });
    expect((rows[0]!.lines as Array<{ text: string }>)[0]!.text).toBe('Ava: 71.5 a round here against a season average of 73.8 (2.3 better).');

    const again = deps(sb);
    const second = await runAskDigest(again);
    expect(second.digests_written).toBe(0);
    expect(t[DIGEST_TABLE]).toHaveLength(2);
    // Both coaches have it, so the figures are not even read again.
    expect(again.sources.figures).not.toHaveBeenCalled();
  });

  it('sends the day\'s new digests in one batch, then takes the checked wording when the batch ends', async () => {
    const t = tables();
    const sb = createFakeSupabase({ tables: t });
    const batch = fakeBatch((req) => (req.custom_id === t[DIGEST_TABLE][1]!.id ? ({ type: 'errored', error: { type: 'error', error: { type: 'api_error', message: 'x' } } } as never) : goodWording(req)));

    const first = await runAskDigest(deps(sb, { batch: batch.client }));
    expect(first.sent_to_model).toBe(2);
    expect(batch.sent).toHaveLength(1);
    expect(batch.sent[0]).toHaveLength(2);
    for (const r of t[DIGEST_TABLE]) expect(r).toMatchObject({ wording: 'pending', wording_batch_id: 'batch-1', cost_usd: DIGEST_RESERVE_USD });

    // Not ended yet: nothing changes.
    const waiting = await runAskDigest(deps(sb, { batch: batch.client }));
    expect(waiting.batches_collected).toBe(0);
    expect(t[DIGEST_TABLE][0]!.wording).toBe('pending');

    batch.end();
    const done = await runAskDigest(deps(sb, { batch: batch.client }));
    expect(done.batches_collected).toBe(1);
    // Six lines came back and passed the check (five of them unchanged from the template).
    expect(done.lines_model).toBe(6);
    const [ok, failed] = t[DIGEST_TABLE];
    expect(ok!.wording).toBe('model');
    expect((ok!.lines as Array<{ text: string }>)[0]!.text).toBe('Ava averaged 71.5 here, 2.3 better than her 73.8 season average.');
    expect(Number(ok!.cost_usd)).toBeCloseTo(0.0084, 6);
    expect(failed!.wording).toBe('template');
    expect(failed!.cost_usd).toBe(0);
    expect((failed!.lines as Array<{ text: string }>)[0]!.text).toBe('Ava: 71.5 a round here against a season average of 73.8 (2.3 better).');
    // Nothing asked twice.
    expect(batch.sent).toHaveLength(1);
  });

  it('holds the day\'s cost cap: past it a digest keeps the template', async () => {
    const t = tables();
    const sb = createFakeSupabase({ tables: t });
    const batch = fakeBatch(goodWording);
    const s = await runAskDigest(deps(sb, { batch: batch.client, dailyCapUsd: DIGEST_RESERVE_USD * 1.5 }));
    expect(s.sent_to_model).toBe(1);
    expect(s.over_cap).toBe(1);
    expect(t[DIGEST_TABLE].filter((r) => r.wording === 'template')).toHaveLength(1);

    const zero = createFakeSupabase({ tables: tables() });
    const none = await runAskDigest(deps(zero, { batch: fakeBatch(goodWording).client, dailyCapUsd: 0 }));
    expect(none.sent_to_model).toBe(0);
    expect(none.over_cap).toBe(2);
  });

  it('sends a digest to the model only when its coach and every player it names have allowed CoachHelm to use Anthropic', async () => {
    const t = tables();
    const sb = createFakeSupabase({ tables: t });
    const batch = fakeBatch(goodWording);
    // The assistant coach has not said yes: their digest keeps the template, the head coach's is worded.
    const s = await runAskDigest(deps(sb, { batch: batch.client, consent: everyoneConsents({ coaches: ['coach-asst'] }) }));
    expect(s.sent_to_model).toBe(1);
    expect(s.no_consent).toBe(1);
    expect(batch.sent[0]).toHaveLength(1);
    const asst = t[DIGEST_TABLE].find((r) => r.coach_id === 'coach-asst')!;
    expect(asst.wording).toBe('template');
    expect(asst.cost_usd).toBe(0);
    // Settled for good: the next tick neither reads it again nor counts it again.
    expect(asst.wording_requested_at).toBe(NOW.toISOString());
    const next = await runAskDigest(deps(sb, { batch: batch.client, consent: everyoneConsents({ coaches: ['coach-asst'] }) }));
    expect(next.no_consent).toBe(0);
    expect(batch.sent).toHaveLength(1);

    // A player a line names has not said yes: no digest that names them goes to the model, whoever the coach is.
    const t2 = tables();
    const sb2 = createFakeSupabase({ tables: t2 });
    await runAskDigest(deps(sb2));
    const named = namedPlayers(t2[DIGEST_TABLE][0]!.lines as never)!;
    expect(named.length).toBeGreaterThan(0);
    const batch2 = fakeBatch(goodWording);
    const s2 = await runAskDigest(deps(sb2, { batch: batch2.client, consent: everyoneConsents({ players: [named[0]!] }) }));
    expect(s2.sent_to_model).toBe(0);
    expect(s2.no_consent).toBe(2);
    expect(batch2.sent).toHaveLength(0);
  });

  it('sends nothing when consent cannot be read (fails closed)', async () => {
    const t = tables();
    const sb = createFakeSupabase({ tables: t });
    const batch = fakeBatch(goodWording);
    const broken = { coaches: vi.fn(async () => Promise.reject(new Error('down'))), players: vi.fn(async () => new Map<string, boolean>()) };
    const d = deps(sb, { batch: batch.client, consent: broken });
    const s = await runAskDigest(d);
    expect(s.sent_to_model).toBe(0);
    expect(batch.sent).toHaveLength(0);
    expect(d.faults).toContain('word.consent:consent_read_failed');
    expect(t[DIGEST_TABLE].every((r) => r.wording === 'template')).toBe(true);
  });

  it('keeps the template without a model key', async () => {
    const t = tables();
    const s = await runAskDigest(deps(createFakeSupabase({ tables: t }), { batch: null }));
    expect(s.digests_written).toBe(2);
    expect(s.sent_to_model).toBe(0);
    expect(t[DIGEST_TABLE].every((r) => r.wording === 'template')).toBe(true);
  });

  it('pushes nothing while the team setting is off (the default)', async () => {
    const d = deps(createFakeSupabase({ tables: tables() }));
    const s = await runAskDigest(d);
    expect(s.pushed).toBe(0);
    expect(d.pushes).toEqual([]);
  });

  it('with the team setting on, pushes each coach once, with no player name or figure in the push', async () => {
    const t = tables({ push: true });
    const sb = createFakeSupabase({ tables: t });
    const d = deps(sb);
    const s = await runAskDigest(d);
    expect(s.pushed).toBe(2);
    expect(d.pushes.map((p) => p.userId).sort()).toEqual(['user-asst', 'user-head']);
    for (const p of d.pushes) {
      expect(p.url).toBe(ASK_PATH);
      expect(`${p.title} ${p.body}`).not.toMatch(/Ava|Ben|Cal|71\.5|73\.8/);
    }
    expect(d.pushes[0]!.title).toBe('Spring Invitational: your digest');
    const again = deps(sb);
    expect((await runAskDigest(again)).pushed).toBe(0);
  });

  it('waits for the model\'s wording before pushing, up to two hours', async () => {
    const t = tables({ push: true });
    const sb = createFakeSupabase({ tables: t });
    const batch = fakeBatch(goodWording);
    const first = deps(sb, { batch: batch.client });
    expect((await runAskDigest(first)).pushed).toBe(0);
    const later = deps(sb, { batch: batch.client, now: new Date(NOW.getTime() + 2 * 3600_000 + 1) });
    expect((await runAskDigest(later)).pushed).toBe(2);
  });

  it('writes nothing for a team whose CoachHelm is switched off', async () => {
    const t = tables({ enabled: false });
    const d = deps(createFakeSupabase({ tables: t }));
    const s = await runAskDigest(d);
    expect(s.teams).toBe(0);
    expect(t[DIGEST_TABLE]).toEqual([]);
  });

  it('writes nothing from figures that did not read, or from an event too thin for two lines', async () => {
    const t = tables();
    const failed = deps(createFakeSupabase({ tables: t }), { sources: { finishedEvents: async () => ({ events: [EVENT], failed: false }), figures: async () => null } });
    expect((await runAskDigest(failed)).figures_failed).toBe(1);
    expect(t[DIGEST_TABLE]).toEqual([]);

    const thin = tournament({ players: [], bestRound: null, swingHole: null, team: { event: null, season: null, players: 0 } });
    const s = await runAskDigest(deps(createFakeSupabase({ tables: t }), { sources: sources(thin) }));
    expect(s.skipped_thin).toBe(1);
    expect(t[DIGEST_TABLE]).toEqual([]);
  });

  it('logs codes only: a failing batch create names no player and no figure', async () => {
    const t = tables();
    const d = deps(createFakeSupabase({ tables: t }), {
      batch: { create: async () => Promise.reject(new Error('Ava 71.5 overloaded')), status: async () => 'ended', results: () => ({ async *[Symbol.asyncIterator]() {} }) },
    });
    const s = await runAskDigest(d);
    expect(s.errors).toBe(1);
    expect(d.faults).toEqual(['word.create:batch_create_failed']);
    // The rows stay unasked, for the next tick.
    expect(t[DIGEST_TABLE].every((r) => r.wording === 'template' && r.wording_requested_at === null)).toBe(true);
  });
});

/** Two digests already written by an earlier tick (template words, not asked for, not pushed), and no event finishing now. */
function written(over: { push?: boolean } = {}) {
  const t = tables(over);
  t[DIGEST_TABLE] = ['coach-head', 'coach-asst'].map((coach_id, i) => ({
    id: `dg-${i + 1}`,
    team_id: TEAM,
    coach_id,
    event_kind: 'tournament',
    event_id: EVENT.id,
    event_name: EVENT.name,
    finished_at: EVENT.finishedAt,
    lines: [{ id: 'above', kind: 'above', text: 'Ava: 71.5 a round here against a season average of 73.8 (2.3 better).', question: 'q', figures: ['71.5', '73.8', '2.3'], first: 'Ava' }],
    figures: {},
    wording: 'template',
    wording_batch_id: null,
    wording_requested_at: null,
    wording_settled_at: null,
    cost_usd: 0,
    push_sent_at: null,
    created_at: new Date(NOW.getTime() - 10 * 60_000).toISOString(),
  }));
  return t;
}
const noEvents = (): DigestSources => ({ finishedEvents: async () => ({ events: [], failed: false }), figures: async () => null });

describe('runAskDigest, runs that overlap and runs that stop part way', () => {
  it('two runs at once send each digest to the model once and push each coach once', async () => {
    const t = written({ push: true });
    const sb = createFakeSupabase({ tables: t });
    const batch = fakeBatch(goodWording);
    const a = deps(sb, { batch: batch.client, sources: noEvents(), now: new Date(NOW.getTime() + 3 * 3600_000) });
    const b = deps(sb, { batch: batch.client, sources: noEvents(), now: new Date(NOW.getTime() + 3 * 3600_000) });
    const [sa, sbb] = await Promise.all([runAskDigest(a), runAskDigest(b)]);
    const requested = batch.sent.flat().map((r) => r.custom_id).sort();
    expect(requested).toEqual(['dg-1', 'dg-2']);
    expect(sa.sent_to_model + sbb.sent_to_model).toBe(2);
    // The rows were claimed (pending) before either run got to the push step, so neither pushes yet; the wait then lets one run push.
    const later = new Date(NOW.getTime() + 6 * 3600_000);
    const [pa, pb] = await Promise.all([runAskDigest(deps(sb, { batch: batch.client, sources: noEvents(), now: later })), runAskDigest(deps(sb, { batch: batch.client, sources: noEvents(), now: later }))]);
    expect(pa.pushed + pb.pushed).toBe(2);
    expect(a.pushes.length + b.pushes.length).toBe(0);
  });

  it('two runs at once push a settled digest once', async () => {
    const t = written({ push: true });
    const sb = createFakeSupabase({ tables: t });
    const a = deps(sb, { sources: noEvents() });
    const b = deps(sb, { sources: noEvents() });
    await Promise.all([runAskDigest(a), runAskDigest(b)]);
    expect([...a.pushes, ...b.pushes].map((p) => p.userId).sort()).toEqual(['user-asst', 'user-head']);
  });

  it('a batch whose id cannot be written is not sent again, and the sweep settles it on the template', async () => {
    const t = written();
    const fake = createFakeSupabase({ tables: t }) as unknown as { from: (table: string) => Record<string, (...a: unknown[]) => unknown> };
    const refused: Record<string, unknown> = {};
    for (const k of ['in', 'eq', 'is']) refused[k] = () => refused;
    refused.then = (ok: (v: unknown) => unknown) => Promise.resolve(ok({ data: null, error: { code: '57014', message: 'canceling statement' } }));
    const sb = {
      from(table: string) {
        const q = fake.from(table);
        if (table !== DIGEST_TABLE) return q;
        return { ...q, update: (patch: Record<string, unknown>) => ('wording_batch_id' in patch ? refused : q.update!(patch)) };
      },
    };
    const batch = fakeBatch(goodWording);
    const first = deps(sb, { batch: batch.client, sources: noEvents() });
    const s = await runAskDigest(first);
    expect(s.sent_to_model).toBe(2);
    expect(first.faults).toEqual(['word.mark:57014']);
    expect(t[DIGEST_TABLE].every((r) => r.wording === 'pending' && r.wording_batch_id === null)).toBe(true);

    // An hour on: not sent again (they are claimed), and not yet stale.
    const hour = await runAskDigest(deps(sb, { batch: batch.client, sources: noEvents(), now: new Date(NOW.getTime() + 3600_000) }));
    expect(hour.sent_to_model).toBe(0);
    expect(batch.sent).toHaveLength(1);

    // Past two hours the sweep settles them on the template, still marked as asked for, so no later tick sends them.
    await runAskDigest(deps(sb, { batch: batch.client, sources: noEvents(), now: new Date(NOW.getTime() + 2 * 3600_000 + 60_000) }));
    for (const r of t[DIGEST_TABLE]) expect(r).toMatchObject({ wording: 'template', wording_batch_id: null, cost_usd: DIGEST_RESERVE_USD });
    expect(t[DIGEST_TABLE].every((r) => r.wording_requested_at !== null)).toBe(true);
    await runAskDigest(deps(sb, { batch: batch.client, sources: noEvents(), now: new Date(NOW.getTime() + 3 * 3600_000) }));
    expect(batch.sent).toHaveLength(1);
  });

  it('a refused batch puts the claimed digests back, unreserved, and a later tick asks again', async () => {
    const t = written();
    const sb = createFakeSupabase({ tables: t });
    let calls = 0;
    const flaky = fakeBatch(goodWording);
    const client: DigestBatchClient = {
      ...flaky.client,
      create: async (reqs) => {
        calls += 1;
        if (calls === 1) throw new Error('overloaded');
        return flaky.client.create(reqs);
      },
    };
    await runAskDigest(deps(sb, { batch: client, sources: noEvents() }));
    for (const r of t[DIGEST_TABLE]) expect(r).toMatchObject({ wording: 'template', wording_requested_at: null, cost_usd: 0 });
    const again = await runAskDigest(deps(sb, { batch: client, sources: noEvents(), now: new Date(NOW.getTime() + 3600_000) }));
    expect(again.sent_to_model).toBe(2);
  });

  it('pushes no coach who has left the team\'s staff', async () => {
    const t = written({ push: true });
    t.golf_team_coach_staff = t.golf_team_coach_staff.filter((r) => r.coach_id !== 'coach-asst');
    const d = deps(createFakeSupabase({ tables: t }), { sources: noEvents() });
    await runAskDigest(d);
    expect(d.pushes.map((p) => p.userId)).toEqual(['user-head']);
  });

  it('deletes digests older than 30 days and keeps the rest', async () => {
    const t = written();
    t[DIGEST_TABLE][0]!.created_at = new Date(NOW.getTime() - 31 * 86_400_000).toISOString();
    await runAskDigest(deps(createFakeSupabase({ tables: t }), { sources: noEvents() }));
    expect(t[DIGEST_TABLE].map((r) => r.id)).toEqual(['dg-2']);
  });
});

describe('parseDailyCapUsd', () => {
  it('falls back to $1 when unset, empty, blank, negative or not a number; honours 0 and a real number', () => {
    for (const raw of [undefined, '', '   ', '-2', 'abc']) expect(parseDailyCapUsd(raw)).toBe(DEFAULT_DAILY_CAP_USD);
    expect(DEFAULT_DAILY_CAP_USD).toBe(1);
    expect(parseDailyCapUsd('0')).toBe(0);
    expect(parseDailyCapUsd(' 2.5 ')).toBe(2.5);
  });
});

describe('namedPlayers', () => {
  const line = (over: Record<string, unknown>) => ({ id: 'x', kind: 'above', text: '', question: '', figures: [], ...over }) as never;
  it('lists every player a line names, once', () => {
    expect(namedPlayers([line({ playerId: 'p1' }), line({ kind: 'qualifier', playerIds: ['p1', 'p2'] }), line({ kind: 'hole' })])).toEqual(['p1', 'p2']);
  });
  it('refuses a squad line that names players without listing them (written before playerIds)', () => {
    expect(namedPlayers([line({ kind: 'qualifier' })])).toBeNull();
  });
});

describe('digestPushMessage', () => {
  it('names the event and a count only', () => {
    expect(digestPushMessage('Fall qualifier', 1)).toEqual({ title: 'Fall qualifier: your digest', body: '1 thing from the event, ready in Ask.', url: ASK_PATH });
  });
});
