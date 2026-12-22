import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import type { CoachChatContext } from '../context';
import type { PlayerChatContext, ToolContext, ToolResult } from '../engine/tool';
import { person } from './pgrst-double';

vi.mock('server-only', () => ({}));

// The readers a verified answer delegates to, replaced by doubles that record the input they were given. The point under test
// is that the verified read IS the existing read with a fixed input: it computes nothing of its own.
const calls = vi.hoisted(() => [] as Array<{ tool: string; input: unknown }>);
const results = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../readers', async (importOriginal) => {
  const real = await importOriginal<typeof import('../readers')>();
  const double = (tool: { name: string; input: unknown }) => ({
    ...tool,
    run: async (_ctx: unknown, input: unknown) => {
      calls.push({ tool: tool.name, input });
      return results.get(tool.name) ?? envelope();
    },
  });
  return { ...real, getTeamStats: double(real.getTeamStats), getPlayerStats: double(real.getPlayerStats), getSeason: double(real.getSeason), getRounds: double(real.getRounds) };
});

vi.mock('../readers-direct', async (importOriginal) => {
  const real = await importOriginal<typeof import('../readers-direct')>();
  return {
    ...real,
    getSchedule: {
      ...real.getSchedule,
      run: async (_ctx: unknown, input: unknown) => {
        calls.push({ tool: 'get_schedule', input });
        return results.get('get_schedule') ?? envelope();
      },
    },
  };
});

import { getVerifiedAnswer, matchVerified, VERIFIED_IDS, VERIFIED_READS, verifiedHint, verifiedMarkOf } from '../verified-answers';
import { toolsFor } from '../registry';
import { ToolEnvelope } from '../provenance';

function envelope(over: Partial<ToolResult> = {}): ToolResult {
  return {
    summary: 'Team putting, last 10 rounds.',
    measurements: [
      {
        metric_id: 'sg_putting',
        metric_label: 'SG putting',
        unit: 'strokes',
        value: 0.31,
        entity: { kind: 'team', id: 'team-1', label: 'Team' },
        window_start: '2026-10-01',
        window_end: '2026-11-02',
        sample_size: 40,
        sample_unit: 'rounds',
        as_of: '2026-11-10T00:00:00Z',
        coverage: 'complete',
        coverage_note: null,
        source: 'Team Stats page',
        method: 'team_stats_window',
        denominator: null,
        benchmark: null,
        comparisons: [
          { kind: 'team', label: 'Team average', value: 0.2, place_percent: null, place: null, place_of: null, note: null, missing_reason: null },
          { kind: 'level', label: 'Players on Helm', value: 0.1, place_percent: null, place: null, place_of: null, note: null, missing_reason: null },
        ],
        direction: 'higher_better',
      },
    ],
    series: [],
    coverage: 'complete',
    coverage_note: null,
    as_of: '2026-11-10T00:00:00Z',
    window_label: 'last 10 rounds',
    model_text: 'Team, strokes gained putting, last 10 rounds: +0.31',
    ...over,
  } as ToolResult;
}

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const NOAH = '00000000-0000-4000-8000-000000000003';
const roster = [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz'), person(NOAH, 'Noah Kim')];
const coach: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: 'America/New_York', roster };
const maya: PlayerChatContext = { ...coach, roster: [person(MAYA, 'Maya Ortiz')], player_id: MAYA };
const ctxFor = (who: CoachChatContext | PlayerChatContext): ToolContext => ({ sb: {} as never, who, conversationId: 'conv-1', surface: 'player_id' in who ? 'player' : 'ask', loaders: {}, signal: new AbortController().signal, reads: new Map() });

describe('the questions coaches ask most, recognised from the words alone', () => {
  it.each([
    ['How is the team putting?', 'team_putting', null],
    ['Who’s putting the best?', 'team_putting', null],
    ['How have we putted over the last 10 rounds?', 'team_putting', null],
    ['What should we work on in our game?', 'team_weakness', null],
    ['Where is the team losing the most strokes?', 'team_weakness', null],
    ['Who is struggling with their game right now?', 'who_struggling', null],
    ['Who’s playing the worst right now?', 'who_struggling', null],
    ['Who’s playing the best?', 'who_playing_best', null],
    ['What is our scoring average lately?', 'team_scoring', null],
    ['What’s the team scoring average over the last 10 rounds?', 'team_scoring', null],
    ['What’s the team scoring average this season?', 'team_season_scoring', null],
    ['How are we doing on approach shots?', 'team_approach', null],
    ['How is the team hitting greens in regulation?', 'team_greens', null],
    ['How are we driving it?', 'team_driving', null],
    ['How is the team hitting fairways?', 'team_fairways', null],
    ['How’s our short game?', 'team_short_game', null],
    ['What’s coming up?', 'schedule_next', null],
    ['What’s on the schedule this week?', 'schedule_next', null],
    ['What is coming up tomorrow?', 'schedule_next', null],
    ['What’s on our calendar next week?', 'schedule_next', null],
    ['Show me the latest rounds', 'recent_rounds', null],
    ['How is Maya playing?', 'player_form', MAYA],
    ['How’s Eli Brandt putting?', 'player_putting', ELI],
  ])('%s -> %s', (question, id, playerId) => {
    expect(matchVerified(question, roster)).toEqual({ id, playerId, question: expect.any(String) });
  });

  it.each([
    // The review's probes (11 Dec 2026): each matched an entry it does not answer.
    'How can we improve our recruiting?',
    'What should we work on at practice tomorrow',
    'Is Jake playing in Saturday’s tournament?',
    'Is Jake playing this weekend',
    'How is Jake doing in class?',
    'who is behind on posting rounds',
    'who are the top recruits',
    'what is next on our recruiting list',
    'what’s next',
    'how many three putts did we have',
    'What putting drills should we do',
    'who played last weekend',
    // What is coming up is the next 14 days: nothing further out, and no single kind of event.
    'What’s coming up in March?',
    'What’s coming up next month?',
    'What is coming up this spring?',
    'What’s coming up this season?',
    'when is our next tournament',
    'what is our next qualifier',
    // A scoring average without its window could be the season or recent form.
    'What’s our scoring average?',
    'What is the team scoring average?',
    // A why question is a diagnosis: deeper effort and ordinary reads, never a saved figure.
    'Why is our putting so bad?',
    'Why did scoring drop?',
    // A broad entry without a word about play.
    'Who is struggling?',
    'What should we work on?',
    'How is Maya doing?',
    // A comparison: with a teammate, a division, a level or high school, never a saved figure.
    'How is Maya putting compared with Eli?',
    'How does our putting compare to D1 teams?',
    'How does our scoring average look for our level?',
    'How is our putting better than last year?',
    // Another window than the saved one.
    'How is the team putting since October?',
    'How have we putted over the last 5 rounds?',
    'What was our scoring average in September?',
    'How did we putt last week?',
    'How did we putt in tournament rounds?',
    // A request to write or draw something.
    'Draft a message about our putting',
    'Chart the team’s putting',
    // Two players, or a player on a team question.
    'How are Maya and Eli putting?',
    'Who is struggling with their game, Maya?',
    // Two topics at once, or no topic.
    'How are we putting and driving?',
    'hello',
    '',
    'What did we schedule last week?',
  ])('no match: %s', (question) => {
    expect(matchVerified(question, roster)).toBeNull();
  });

  it('the hint names the id (and the player id) only, never the coach’s words', () => {
    expect(verifiedHint({ id: 'team_putting', playerId: null, question: 'How is the team putting?' })).toBe('This question has a verified answer. Call get_verified_answer with id "team_putting" first and answer from its figures, saying what they cover.');
    expect(verifiedHint({ id: 'player_form', playerId: MAYA, question: 'How is this player playing?' })).toContain(`id "player_form" and player_id "${MAYA}"`);
  });

  it('every catalogue entry reads through a read the coach’s Ask already offers, and the verified read is a coach’s only', () => {
    const ask = toolsFor('ask', coach).map((t) => t.name);
    for (const name of VERIFIED_READS) expect(ask).toContain(name);
    // Last but one since 21 Dec 2026: work_out_stat joined the end, so every definition before it keeps its place in the cached prefix.
    expect(ask.slice(-2)).toEqual(['get_verified_answer', 'work_out_stat']);
    expect(toolsFor('player', maya).map((t) => t.name)).not.toContain('get_verified_answer');
    expect(VERIFIED_IDS.length).toBeGreaterThanOrEqual(10);
    expect(VERIFIED_IDS.length).toBeLessThanOrEqual(20);
  });
});

describe('get_verified_answer', () => {
  it('runs the existing read with the saved input and returns its figures unchanged, with the mark and one leading line', async () => {
    calls.length = 0;
    const out = await getVerifiedAnswer.run(ctxFor(coach), { id: 'team_putting' });
    expect(calls).toEqual([{ tool: 'get_team_stats', input: { window: 'last10', rank_by: 'sg_putting', putting: true } }]);
    const mark = { id: 'team_putting', question: 'How is the team putting?', basis: 'Team Stats page', window: 'last 10 rounds' };
    expect(out).toMatchObject({ verified: mark, summary: 'Team putting, last 10 rounds.' });
    expect(out.measurements[0]!.value).toBe(0.31);
    expect(out.model_text).toBe('Verified answer to "How is the team putting?": the figures the Team Stats page shows, last 10 rounds. State them as given.\nTeam, strokes gained putting, last 10 rounds: +0.31');
    // The mark survives the envelope's own schema, as the evidence store parses it, and the thread reads it back.
    const stored = ToolEnvelope.parse(out);
    expect(verifiedMarkOf(stored)).toEqual(mark);
  });

  it('never carries a comparison with a division or a level (owner rule): the team and Tour comparisons stay', async () => {
    const out = await getVerifiedAnswer.run(ctxFor(coach), { id: 'team_putting' });
    expect(out.measurements[0]!.comparisons!.map((c) => c.kind)).toEqual(['team']);
  });

  it('a player’s entry reads that player only, with the saved window', async () => {
    calls.length = 0;
    await getVerifiedAnswer.run(ctxFor(coach), { id: 'player_putting', player_id: ELI });
    expect(calls).toEqual([{ tool: 'get_player_stats', input: { player_ids: [ELI], window: 'last10', sections: ['putting'] } }]);
    const missing = await getVerifiedAnswer.run(ctxFor(coach), { id: 'player_putting' });
    expect(missing.coverage).toBe('unavailable');
    expect(missing).not.toHaveProperty('verified');
  });

  it('a read that found nothing is passed on as it is, with no mark', async () => {
    results.set('get_season', envelope({ coverage: 'unavailable', coverage_note: 'No rounds yet.', measurements: [], model_text: undefined }));
    const out = await getVerifiedAnswer.run(ctxFor(coach), { id: 'team_season_scoring' });
    expect(out.coverage).toBe('unavailable');
    expect(out).not.toHaveProperty('verified');
    results.delete('get_season');
  });

  it('a read that found nothing in its window is passed on with no mark (an empty calendar is not a verified answer)', async () => {
    results.set('get_schedule', envelope({ coverage: 'empty', coverage_note: 'Nothing on the calendar in the next 14 days.', measurements: [], model_text: undefined }));
    const out = await getVerifiedAnswer.run(ctxFor(coach), { id: 'schedule_next' });
    expect(out.coverage).toBe('empty');
    expect(out).not.toHaveProperty('verified');
    results.delete('get_schedule');
  });

  it('the recent-rounds mark says what its figures cover: every round on the Rounds page, the newest 10 listed', async () => {
    const out = await getVerifiedAnswer.run(ctxFor(coach), { id: 'recent_rounds' });
    expect((out as { verified?: { window: string | null } }).verified?.window).toBe('every round on the Rounds page, the newest 10 listed');
  });

  it('refuses a player’s context, and an input outside the catalogue', async () => {
    calls.length = 0;
    const out = await getVerifiedAnswer.run(ctxFor(maya), { id: 'team_putting' });
    expect(out.coverage).toBe('unavailable');
    expect(calls).toEqual([]);
    expect(getVerifiedAnswer.input.safeParse({ id: 'team_vs_d1' }).success).toBe(false);
    expect(z.toJSONSchema(getVerifiedAnswer.input, { io: 'input', unrepresentable: 'any' })).toMatchObject({ required: ['id'] });
  });

  it('a malformed mark on a stored envelope is ignored', () => {
    expect(verifiedMarkOf({ verified: { id: 'nope', question: 'x', basis: 'y', window: null } })).toBeNull();
    expect(verifiedMarkOf(null)).toBeNull();
  });
});
