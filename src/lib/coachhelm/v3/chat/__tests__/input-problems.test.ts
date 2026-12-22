import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('server-only', () => ({}));

import { inputProblems } from '../input-problems';
import { toolsFor } from '../registry';
import { blockProblem } from '../visuals/composition';

const coach = toolsFor('ask', { kind: 'coach', team: { teamId: 't', teamName: 'Team', roster: [] } } as never);
/** What the model is told when it calls a real tool with this input. */
const told = (name: string, input: unknown): string => {
  const parsed = coach.find((t) => t.name === name)!.input.safeParse(input);
  if (parsed.success) throw new Error(`${name} took the input`);
  return inputProblems(parsed.error.issues);
};
const chart = { type: 'chart', ref: 'e1', refs: null, metricId: null, metricIds: null, mark: 'bar', by: 'band', split: null, sort: null, reference: null, highlight: null, notes: null };
const visual = (block: object) => ({ kind: 'compose', title: 'Three-putts', lede: null, layout: null, blocks: [block], evidenceRefs: null, highlightedMetricId: null });

describe('what the model is told about an input that was not accepted', () => {
  it('names the field and what it wanted, inside a list that may be left out', () => {
    // It was "blocks: Invalid input", which says neither (rehearsal, 22 Dec 2026).
    expect(told('show_visual', visual({ ...chart, highlight: 'over 40 feet' }))).toBe('blocks.0.highlight: expected array, received string');
    expect(told('show_visual', visual({ ...chart, mark: 'pie' }))).toBe('blocks.0.mark: expected one of "bar"|"dot"|"line"|"diverging"');
    expect(told('show_visual', visual({ ...chart, notes: [{ on: 'a' }] }))).toBe('blocks.0.notes.0.text: expected string, received undefined');
  });

  it('says every problem once, a wrong choice with the choices', () => {
    expect(told('get_team_stats', { window: 'last15', round_type: null, from: null, to: null, rank_by: null, putting: 'yes' })).toBe(
      'window: expected one of "last5"|"last10"|"last20"|"season"|"last_season"; putting: expected boolean, received string',
    );
  });

  it('a field no tool has is named', () => {
    expect(told('get_team_stats', { window: null, round_type: null, from: null, to: null, rank_by: null, putting: null, best_rounds: null })).toBe('input: Unrecognized key: "best_rounds"');
  });

  it('a value that fits none of several types is told all of them', () => {
    const schema = z.object({ value: z.union([z.string(), z.number(), z.array(z.string()), z.null()]) });
    const parsed = schema.safeParse({ value: { a: 1 } });
    expect(inputProblems(parsed.error!.issues)).toBe('value: expected string or number or array, received object');
  });

  it('opens the shape the input came closest to', () => {
    const schema = z.object({ v: z.union([z.object({ kind: z.literal('a'), n: z.number(), m: z.number() }), z.object({ kind: z.literal('b'), n: z.number() })]) });
    expect(inputProblems(schema.safeParse({ v: { kind: 'b', n: 'x' } }).error!.issues)).toBe('v.n: expected number, received string');
  });

  it('a block that could not be drawn says why in the same words', () => {
    const parsed = z.object({ refs: z.union([z.array(z.string()), z.null()]) }).safeParse({ refs: 'e1' });
    expect(blockProblem(parsed.error!)).toBe('refs: expected array, received string');
  });

  it('no line runs on', () => {
    const parsed = z.object({ f: z.enum(Array.from({ length: 200 }, (_, i) => `field_${i}`) as [string, ...string[]]) }).safeParse({ f: 'x' });
    expect(inputProblems(parsed.error!.issues).length).toBeLessThanOrEqual(300);
  });
});
