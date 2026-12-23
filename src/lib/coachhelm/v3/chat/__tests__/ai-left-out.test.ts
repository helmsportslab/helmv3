/**
 * A player who has said no to CoachHelm's AI: a coach's Ask reads none of their rounds. Every figure read runs on the roster
 * and the screens without them, says how many people are missing, and answers a question about them by name plainly. Tasks,
 * the schedule and the app's own pages still know the whole roster.
 */
import { describe, expect, it, vi } from 'vitest';
import { leaveOut, FIGURE_READS } from '../ai-left-out';
import { seenGoalBase, seenRound } from '../card-truth';
import type { CoachChatContext } from '../context';
import type { ReadTool, ToolContext, ToolResult } from '../engine/tool';
import { toolsFor } from '../registry';
import { resolveScreenContext } from '../context/screen-context';
import type { QualifierBoardScreen, RosterScreen, RoundReviewLoad, ScreenLoaders, TeamRoundRow, TeamRoundsScreen, TeamStatsScreen, TournamentsLoad } from '../screen-loaders';
import { person, pgrst, type Tables } from './pgrst-double';

vi.mock('server-only', () => ({}));

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const NOAH = '00000000-0000-4000-8000-000000000003';
const everyone = [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz'), person(NOAH, 'Noah Kim')];
const base: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: 'America/New_York', roster: everyone } as CoachChatContext;
const coach: CoachChatContext = { ...base, ai_left_out: [{ id: MAYA, name: 'Maya Ortiz' }] };

const ctxFor = (who: CoachChatContext, loaders: ScreenLoaders = {}, tables: Tables = {}): ToolContext =>
  ({ sb: pgrst(tables).sb, who, conversationId: 'conv-1', surface: 'ask', loaders, signal: new AbortController().signal, reads: new Map() }) as ToolContext;
const tool = (who: CoachChatContext, name: string) => toolsFor('ask', who).find((t) => t.name === name) as ReadTool<unknown>;
const run = (who: CoachChatContext, name: string, input: unknown, loaders?: ScreenLoaders, tables?: Tables): Promise<ToolResult> => tool(who, name).run(ctxFor(who, loaders, tables), input);
/** What the model is given: its lines, or the envelope when it has none. */
const given = (r: ToolResult): string => r.model_text ?? JSON.stringify(r);

const row = (playerId: string, player: string, score: number): TeamRoundRow =>
  ({ id: `r-${playerId}-${score}`, date: '2026-11-02', course: 'Pine Hill', type: 'tournament', holes: 18, score, toPar: score - 72, putts: 31, countable: true, playerId, player }) as TeamRoundRow;
const teamRounds = async (): Promise<TeamRoundsScreen> => ({
  seasonStart: '2026-08-01',
  rounds: { list: [row(ELI, 'Eli Brandt', 74), row(MAYA, 'Maya Ortiz', 68)], error: false },
  rosterError: false,
  season: { rounds: 1, players: 1, avg: 74, underPar: 0, best: null },
});

describe('a figure read leaves out a player who said no', () => {
  it('get_rounds: none of their rounds, and the read says one player is missing and why', async () => {
    const out = await run(coach, 'get_rounds', { list: 10 }, { teamRounds });
    expect(given(out)).toContain('Eli Brandt');
    expect(JSON.stringify(out)).not.toContain('Maya');
    expect(JSON.stringify(out)).not.toContain(MAYA);
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toMatch(/1 player isn’t included: they said no to CoachHelm’s AI/);
    expect(given(out)).toContain('1 player isn’t included');
  });

  it('asked about them alone: a plain answer, and nothing is read', async () => {
    const playerStats = vi.fn(async () => null);
    const out = await run(coach, 'get_player_stats', { player_ids: [MAYA], window: 'last20', sections: ['summary'] }, { playerStats });
    expect(playerStats).not.toHaveBeenCalled();
    expect(given(out)).toMatch(/Maya Ortiz has said no to CoachHelm’s AI, so their rounds aren’t read here/);
    expect(out.evidence).toBe(false);
  });

  it('asked about them beside a teammate: the teammate is read and the gap is said by name', async () => {
    const out = await run(coach, 'get_rounds', { player_ids: [ELI, MAYA], list: 10 }, { teamRounds });
    expect(given(out)).toContain('74');
    expect(given(out)).not.toContain('68');
    expect(given(out)).toMatch(/Maya Ortiz has said no to CoachHelm’s AI/);
  });

  it('asked about a teammate alone: no note about anyone else', async () => {
    const out = await run(coach, 'get_rounds', { player_ids: [ELI], list: 10 }, { teamRounds });
    expect(given(out)).not.toMatch(/CoachHelm’s AI/);
  });

  it('a choice that couldn’t be read is left out too, and said as that', async () => {
    const who: CoachChatContext = { ...base, ai_left_out: [{ id: MAYA, name: 'Maya Ortiz', unread: true }] };
    const out = await run(who, 'get_rounds', { list: 10 }, { teamRounds });
    expect(JSON.stringify(out)).not.toContain(MAYA);
    expect(out.coverage_note).toMatch(/1 player isn’t included: their choice about CoachHelm’s AI couldn’t be checked/);
    expect(out.coverage_note).not.toMatch(/said no/);
  });

  it('get_round: their round isn’t read, and the answer doesn’t say it is another team’s', async () => {
    const roundReview = async () => ({ kind: 'ok', review: { playerId: MAYA, playerName: 'Maya Ortiz', course: 'Pine Hill', score: 68 } }) as unknown as RoundReviewLoad;
    const out = await run(coach, 'get_round', { round_id: '00000000-0000-4000-8000-0000000000aa' }, { roundReview });
    expect(given(out)).not.toContain('68');
    expect(given(out)).toMatch(/said no to CoachHelm’s AI/);
    expect(given(out)).not.toMatch(/not on this team/);
  });

  it('query_team_data: play tables lose their rows, a filter on them alone is answered plainly, replies to events keep everyone', async () => {
    const tables: Tables = {
      golf_rounds: { rows: [{ id: 'a', player_id: ELI, total_score: 74, round_date: '2026-11-02', status: 'completed', is_test: false }, { id: 'b', player_id: MAYA, total_score: 68, round_date: '2026-11-02', status: 'completed', is_test: false }] },
      golf_event_attendance: { rows: [{ player_id: ELI, status: 'yes', event_id: 'e' }, { player_id: MAYA, status: 'no', event_id: 'e' }] },
    };
    const rounds = await run(coach, 'query_team_data', { table: 'golf_rounds', columns: ['total_score', 'round_date'], filters: [], limit: 50 }, {}, tables);
    expect(JSON.stringify(rounds)).toContain('74');
    expect(JSON.stringify(rounds)).not.toContain('Maya');
    expect(given(rounds)).toContain('1 player isn’t included');
    const hers = await run(coach, 'query_team_data', { table: 'golf_rounds', columns: ['total_score'], filters: [{ column: 'player_id', op: 'eq', value: MAYA }], limit: 50 }, {}, tables);
    expect(given(hers)).toMatch(/Maya Ortiz has said no/);
    const replies = await run(coach, 'query_team_data', { table: 'golf_event_attendance', columns: ['status'], filters: [], limit: 50 }, {}, tables);
    expect(JSON.stringify(replies)).toContain('Maya Ortiz');
    expect(given(replies)).not.toMatch(/CoachHelm’s AI/);
  });

  it('query_team_data: a stored team average that counts them is not shown', async () => {
    const tables: Tables = { golf_player_standing: { rows: [{ player_id: ELI, metric_id: 'gir_pct', player_value: 61, team_avg: 58.7, team_pct: 80, team_n: 3 }] } };
    const input = { table: 'golf_player_standing', columns: ['metric_id', 'player_value', 'team_avg', 'team_pct', 'team_n'], filters: [], limit: 50 };
    expect(JSON.stringify(await run(base, 'query_team_data', input, {}, tables))).toContain('58.7');
    const out = await run(coach, 'query_team_data', input, {}, tables);
    expect(JSON.stringify(out)).toContain('61');
    expect(JSON.stringify(out)).not.toContain('58.7');
  });

  it('get_reference, a course: the team’s scoring by hole is worked out without them, and says so', async () => {
    const COURSE = '00000000-0000-4000-8000-0000000000c1';
    const round = (id: string, player_id: string) => ({ id, player_id, team_id: 'team-1', course_id: COURSE, status: 'completed', is_test: false, round_date: '2026-11-02' });
    const hole = (round_id: string, score: number) => ({ id: `${round_id}-h1`, round_id, hole_number: 1, par: 4, score });
    const tables: Tables = {
      golf_course_tees: { rows: [{ id: 'tee-1', course_id: COURSE }] },
      golf_course_tee_holes: { rows: [{ tee_id: 'tee-1', hole_number: 1, par: 4, yardage: 400, handicap_index: 1 }] },
      golf_rounds: { rows: [round('r-eli', ELI), round('r-maya', MAYA), round('r-left', 'not-on-the-team-now')] },
      golf_holes: { rows: [hole('r-eli', 5), hole('r-maya', 9), hole('r-left', 8)] },
    };
    const teamOn1 = (r: ToolResult) => (r.detail as { holes: Array<{ team: unknown }> }).holes[0]!.team;
    const out = await run(coach, 'get_reference', { topic: 'course', course_id: COURSE }, {}, tables);
    expect(teamOn1(out)).toMatchObject({ to_par: 1, rounds: 1 });
    expect(out.coverage_note).toMatch(/1 player isn’t included: they said no to CoachHelm’s AI/);
    // With nobody left out it is the players on the team today, as the other team reads are.
    expect(teamOn1(await run(base, 'get_reference', { topic: 'course', course_id: COURSE }, {}, tables))).toMatchObject({ to_par: 3, rounds: 2 });
  });

  it('nobody has said no: the read is exactly what it was', async () => {
    const out = await run(base, 'get_rounds', { list: 10 }, { teamRounds });
    expect(given(out)).toContain('Maya Ortiz');
    expect(given(out)).not.toMatch(/CoachHelm’s AI/);
  });
});

describe('what still knows the whole roster', () => {
  it('a tool that reads no figures is handed the context as it is', () => {
    const names = toolsFor('ask', coach).map((t) => t.name);
    for (const n of FIGURE_READS) expect(names).toContain(n);
    for (const n of ['get_schedule', 'find_in_app', 'find_thread', 'get_messages', 'draft_message', 'create_event']) expect(FIGURE_READS.has(n)).toBe(false);
  });

  it('find_in_app still opens their page', async () => {
    const out = await run(coach, 'find_in_app', { player_id: MAYA, screen: 'player' }).catch((e: Error) => ({ model_text: e.message }) as ToolResult);
    expect(given(out)).not.toMatch(/said no/);
  });
});

describe('leaveOut: the screens a figure read uses', () => {
  const out = new Set([MAYA]);

  it('the roster page loses the player and its pooled average', async () => {
    const roster = async () => ({ teamName: 'x', season: null, players: [{ id: ELI, name: 'Eli Brandt' }, { id: MAYA, name: 'Maya Ortiz' }], teamAvg: 71, playersError: false, statsError: false }) as unknown as RosterScreen;
    const page = await leaveOut({ roster }, out).roster!();
    expect(page!.players.map((p) => p.id)).toEqual([ELI]);
    expect(page!.teamAvg).toBeNull();
  });

  it('a qualifier board loses their row and their place in the picks', async () => {
    const board = async () => ({ board: { rows: [{ playerId: MAYA, position: 1 }, { playerId: ELI, position: 2 }], unscored: [{ playerId: MAYA }] }, selections: [{ playerId: MAYA }, { playerId: ELI }] }) as unknown as QualifierBoardScreen;
    const page = await leaveOut({ qualifierBoard: board }, out).qualifierBoard!('q');
    expect(JSON.stringify(page)).not.toContain(MAYA);
    // The place a teammate holds on the real board does not move.
    expect(page!.board!.rows[0]).toMatchObject({ playerId: ELI, position: 2 });
  });

  it('tournaments lose their scores', async () => {
    const tournaments = async () => ({ kind: 'ready', data: { players: [{ id: MAYA }, { id: ELI }], events: [{ id: 'e', playerRounds: [{ playerId: MAYA, total: 68 }, { playerId: ELI, total: 74 }] }], errors: {} } }) as unknown as TournamentsLoad;
    expect(JSON.stringify(await leaveOut({ tournaments }, out).tournaments!())).not.toContain(MAYA);
  });

  it('a loader that is absent stays absent, and one that found nothing stays null', async () => {
    expect(leaveOut({}, out)).toEqual({});
    expect(await leaveOut({ teamRounds: async () => null }, out).teamRounds!()).toBeNull();
  });

  it('a page whose pooled figures the route already read without them passes through', async () => {
    const page = { avg: 74 } as unknown as TeamStatsScreen;
    expect(await leaveOut({ teamStats: async () => page }, out).teamStats!('last10')).toBe(page);
  });
});

describe('the screen the chat was opened from', () => {
  it('a left-out player’s round is not described to the model', async () => {
    const ROUND = '00000000-0000-4000-8000-0000000000bb';
    const tables: Tables = { golf_rounds: { rows: [{ id: ROUND, player_id: MAYA, team_id: 'team-1', round_date: '2026-11-02', course_name: 'Pine Hill', total_score: 68 }] } };
    const input = { screen: 'round', round_id: ROUND } as unknown as Parameters<typeof resolveScreenContext>[2];
    expect((await resolveScreenContext(pgrst(tables).sb, base, input))?.round?.score).toBe(68);
    expect((await resolveScreenContext(pgrst(tables).sb, coach, input))?.round).toBeNull();
  });
});

describe('a card that would read their rounds', () => {
  const ROUND = '00000000-0000-4000-8000-0000000000bc';
  const tables: Tables = { golf_rounds: { rows: [{ id: ROUND, player_id: MAYA, team_id: 'team-1', round_date: '2026-11-02', course_name: 'Pine Hill', total_score: 68 }] } };

  it('a round note is refused before the round is read, with the reason', async () => {
    expect((await seenRound(pgrst(tables).sb, base, ROUND, MAYA)).score).toBe(68);
    await expect(seenRound(pgrst(tables).sb, coach, ROUND, MAYA)).rejects.toThrow(/Maya Ortiz has said no to CoachHelm’s AI/);
  });

  it('a goal’s starting point is refused the same way', async () => {
    await expect(seenGoalBase(pgrst(tables).sb, coach, MAYA, 'scoring_average', 70)).rejects.toThrow(/Maya Ortiz has said no to CoachHelm’s AI/);
  });
});
