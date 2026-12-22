import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { fakeSb, type FakeTable } from '@/lib/coachhelm/v3/chat/context/__tests__/fake-sb';
import type { ToolContext, ToolResult } from '@/lib/coachhelm/v3/chat/engine/tool';
import { workOutStat, type WorkOutInput } from '@/lib/coachhelm/v3/chat/work-out/tool';
import { evidenceBlocks, readNameOf } from '../data/coachhelm-chat-thread';

/**
 * A stat Ask works out itself (`work_out_stat`, 21 Dec 2026), from the tool's own output to the card a coach sees. No screen
 * defines such a stat, so its card says how it was counted; and a figure a hole keeps two decimals, or players read as level.
 */
const TEAM = '11111111-1111-4111-8111-111111111111';
const ROSTER = ['Eli Brandt', 'Maya Ortiz', 'Sam Lee'].map((name, i) => ({ id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${i + 1}`, name }));
const cards = ROSTER.flatMap((p, k) => ['04', '11', '18'].map((day, j) => ({ id: `r${k}${j}`, player: p.id, date: `2026-10-${day}`, scores: [1, -1, 0, k, 0, j - 1] })));
const tables: Record<string, FakeTable> = {
  golf_rounds: { rows: cards.map((c) => ({ id: c.id, player_id: c.player, team_id: TEAM, round_date: c.date, round_type: 'tournament', course_name: 'Hilltop', holes_played: 18, total_score: 76, score_to_par: 4, front_nine: 38, back_nine: 38, total_putts: 32, is_test: false, status: 'completed' })) },
  golf_holes: { rows: cards.flatMap((c) => Array.from({ length: 18 }, (_, i) => ({ id: `${c.id}-${i}`, round_id: c.id, hole_number: i + 1, par: 4, yardage: 380 + i * 6, score: 4 + c.scores[i % 6]!, putts: 2, fairway_hit: true, gir: true, sand_save: null, penalty_strokes: 0 }))) },
  golf_shots: { rows: [] },
};
const work = (over: Partial<WorkOutInput>): Promise<ToolResult> => {
  const sb = fakeSb(tables);
  const ctx = { sb: (sb as { sb?: unknown }).sb ?? sb, who: { team_id: TEAM, team_name: 'Rini University', timezone: 'America/New_York', gender: 'mens', coach_id: 'c1', roster: ROSTER }, conversationId: 'x', surface: 'ask', loaders: {}, signal: new AbortController().signal, reads: new Map() } as unknown as ToolContext;
  return workOutStat.run(ctx, workOutStat.input.parse({ name: 'Long par 4s', of: 'holes', where: [{ field: 'hole_yards', op: 'gt', value: 440 }], measure: 'average', field: 'to_par', window: 'season', ...over }) as WorkOutInput);
};
const drawn = async (over: Partial<WorkOutInput>) => evidenceBlocks(await work(over), 'America/New_York');
const HOW = 'The average score to par over holes where hole length is over 440 yards.';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-21T17:00:00Z'), toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

describe('a stat Ask worked out, on its card', () => {
  it('for one player is one figure, with how it was counted and the holes behind it', async () => {
    const [card, ...rest] = await drawn({ player_ids: [ROSTER[1]!.id] });
    expect(rest).toEqual([]);
    expect(card).toMatchObject({ kind: 'tiles', note: HOW, tiles: [{ label: 'Long par 4s', value: '+0.14', sub: '21 holes', tone: 'plain' }] });
  });

  it('for the roster ranks the players, then gives the team its own card; the definition is said once', async () => {
    const [ranking, team] = await drawn({ by: [{ field: 'player' }], better: 'lower' });
    expect(ranking).toMatchObject({ kind: 'ranking', note: HOW, rows: [{ label: 'Eli Brandt', display: 'E', of: '21 holes' }, { label: 'Maya Ortiz', display: '+0.14' }, { label: 'Sam Lee', display: '+0.29' }] });
    expect(team).toMatchObject({ kind: 'tiles', note: null, tiles: [{ value: '+0.14', sub: '63 holes' }] });
  });

  it('for two named players sets them side by side, with no column for the two together', async () => {
    const [card] = await drawn({ player_ids: [ROSTER[0]!.id, ROSTER[1]!.id] });
    expect(card?.kind).toBe('compare');
    expect(card?.kind === 'compare' && card.table.columns).toEqual(['Metric', 'Maya Ortiz', 'Eli Brandt']);
  });

  it('over bands is bars against the longest one, counted in holes', async () => {
    const [card] = await drawn({ where: [], by: [{ field: 'hole_yards', cuts: [400, 440] }] });
    expect(card?.kind).toBe('bars');
    if (card?.kind !== 'bars') return;
    expect(card.rows.map((r) => [r.label, r.display, r.of, Math.round(r.pct)])).toEqual([['400 yards or less', '+0.25', '36 holes', 100], ['400 to 440 yards', '+0.14', '63 holes', 56], ['Over 440 yards', '+0.14', '63 holes', 56]]);
    expect(card.source).toMatch(/^162 holes/);
  });

  it('over rounds is a line', async () => {
    const [card] = await drawn({ where: [], player_ids: [ROSTER[0]!.id], by: [{ field: 'round' }] });
    expect(card).toMatchObject({ kind: 'trend', toPar: true, note: 'The average score to par over all holes.' });
  });

  it('split two ways is one table with figures written as figures, never a chart a player', async () => {
    const blocks = await drawn({ where: [], by: [{ field: 'player' }, { field: 'nine' }] });
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ kind: 'table', table: { columns: ['Player', 'Nine', 'Long par 4s', 'Sample'] } });
    expect(blocks[0]?.kind === 'table' && blocks[0].table.rows.slice(2, 4)).toEqual([['Maya Ortiz', 'front nine', '+0.11', '27 holes'], ['Maya Ortiz', 'back nine', '+0.22', '27 holes']]);
  });

  it('that fits no hole says so', async () => {
    expect((await drawn({ where: [{ field: 'hole_yards', op: 'gt', value: 600 }] })).map((b) => b.kind)).toEqual(['empty']);
  });
});

describe('the holes or shots behind a figure', () => {
  it('are a table of where each was and what happened, under the name asked for', async () => {
    const read = await work({ name: 'Bogeys on long par 4s', measure: 'list', field: undefined, where: [{ field: 'to_par', op: 'gte', value: 1 }] });
    expect(readNameOf('work_out_stat', read)).toBe('Bogeys on long par 4s, Rini University, this season');
    const [block] = evidenceBlocks(read, 'America/New_York');
    if (block?.kind !== 'table') throw new Error('not a table');
    expect(block.table.columns).toEqual(['Hole', 'Score', 'Putts']);
    expect(block.table.rows[0]![0]).toMatch(/^(Eli Brandt|Maya Ortiz|Sam Lee), 18 October, hole \d+ \(par 4\)$/);
    expect(block.table.rows[0]!.slice(1)).toEqual(['5', '2']);
    expect(block.note).toMatch(/^The first 8 of \d+\. Every one of the holes where score to par is at least 1\.$/);
    expect(block.title).toBe('Bogeys on long par 4s, Rini University');
    expect(block.table.rows).toHaveLength(8);
  });
});
