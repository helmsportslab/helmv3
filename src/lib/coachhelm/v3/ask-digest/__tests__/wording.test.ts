import { describe, expect, it } from 'vitest';
import { selectDigestLines } from '../select';
import { batchCostUsd, checkLine, digestBatchRequest, DIGEST_EFFORT, DIGEST_MODEL, DIGEST_SYSTEM, mergeWording, parseWording } from '../wording';
import { tournament } from './fixtures';

const lines = selectDigestLines(tournament());
const above = lines.find((l) => l.kind === 'above')!;
const sg = lines.find((l) => l.kind === 'sg')!;

describe('digestBatchRequest', () => {
  it('asks Claude Opus 5.5 at low effort for JSON, with the lines and their figures and nothing about the team in the system prompt', () => {
    const req = digestBatchRequest('00000000-0000-0000-0000-000000000001', { kind: 'tournament', eventName: 'Spring Invitational' }, lines);
    expect(req.custom_id).toBe('00000000-0000-0000-0000-000000000001');
    expect(req.custom_id.length).toBeLessThanOrEqual(64);
    expect(req.params.model).toBe(DIGEST_MODEL);
    expect(DIGEST_MODEL).toBe('claude-opus-5-5');
    expect(req.params.output_config?.effort).toBe(DIGEST_EFFORT);
    expect(req.params.output_config?.format?.type).toBe('json_schema');
    // Batches accept neither streaming nor fallbacks; thinking is not sent (always on for this model, a 400 if disabled).
    expect(req.params).not.toHaveProperty('stream');
    expect(req.params).not.toHaveProperty('fallbacks');
    expect(req.params).not.toHaveProperty('thinking');
    expect(req.params.system).toBe(DIGEST_SYSTEM);
    expect(DIGEST_SYSTEM).not.toContain('Ava');
    const body = JSON.parse(req.params.messages[0]!.content as string);
    expect(body.lines[0]).toMatchObject({ id: 'above', figures: ['71.5', '73.8', '2.3'], first_name: 'Ava' });
  });

  it('tells the model never to compare with a division, level or high-school figure', () => {
    expect(DIGEST_SYSTEM).toMatch(/Never mention a division, level, conference, national or high-school figure/);
  });
});

describe('checkLine', () => {
  it('takes a rewrite that keeps every figure and the name', () => {
    expect(checkLine(above, 'Ava averaged 71.5 here, 2.3 better than her 73.8 season average.')).toBeNull();
    expect(checkLine(sg, 'Cal swung +1.9 a round in strokes gained against the season, mostly approach at +1.2.')).toBeNull();
    // The typographic minus and a hyphen-minus read the same.
    const round = lines.find((l) => l.kind === 'round')!;
    expect(checkLine(round, "Ava's 68 (-4) in round 2 was the round of the event.")).toBeNull();
  });

  it('refuses a rewrite that drops, changes or adds a figure', () => {
    expect(checkLine(above, 'Ava averaged 71.5 here, better than her season.')).toBe('figure_missing');
    expect(checkLine(above, 'Ava averaged 71.4 here, 2.3 better than her 73.8 season average.')).toBe('figure_missing');
    expect(checkLine(above, 'Ava averaged 71.5 here, 2.3 better than her 73.8 season average, 3 rounds.')).toBe('extra_number');
  });

  it('refuses a rewrite that loses the name, runs long, or names an outside benchmark', () => {
    expect(checkLine(above, 'She averaged 71.5 here, 2.3 better than her 73.8 season average.')).toBe('name_missing');
    expect(checkLine(above, `Ava averaged 71.5 here, 2.3 better than her 73.8 season average. ${'x'.repeat(120)}`)).toBe('too_long');
    expect(checkLine(above, 'Ava 71.5 here, 2.3 better than her 73.8, a D1 level week.')).toBe('benchmark');
    expect(checkLine(above, 'Ava 71.5 here, 2.3 better than her 73.8, above the Division average.')).toBe('benchmark');
    expect(checkLine(above, 'Ava 71.5 here, 2.3 better than her 73.8, like her high school days.')).toBe('benchmark');
  });
});

describe('parseWording and mergeWording', () => {
  const message = (text: string, stop: 'end_turn' | 'refusal' | 'max_tokens' = 'end_turn') => ({ stop_reason: stop, content: [{ type: 'text' as const, text, citations: null }] });

  it('takes each line that passes and keeps the template for the rest', () => {
    const words = parseWording(
      message(JSON.stringify({ lines: [{ id: 'above', text: 'Ava averaged 71.5 here, 2.3 better than her 73.8 season average.' }, { id: 'below', text: 'Ben had a rough week.' }] })) as never,
    );
    const merged = mergeWording(lines, words);
    expect(merged.used).toBe(1);
    expect(merged.refused).toEqual({ figure_missing: 1 });
    expect(merged.lines[0]!.text).toBe('Ava averaged 71.5 here, 2.3 better than her 73.8 season average.');
    expect(merged.lines[1]!.text).toBe(lines[1]!.text);
    // Questions and figures never come from the model.
    expect(merged.lines[0]!.question).toBe(lines[0]!.question);
  });

  it('reads a refusal, a cut-off answer or bad JSON as no wording (the template stands)', () => {
    expect(parseWording(message('{}', 'refusal') as never)).toBeNull();
    expect(parseWording(message('{"lines": [', 'max_tokens') as never)).toBeNull();
    expect(parseWording(message('not json') as never)).toBeNull();
    expect(mergeWording(lines, null).lines).toEqual(lines);
  });
});

describe('batchCostUsd', () => {
  it('prices at half the standard Opus 5.5 rate', () => {
    // 1M input at $2 + 1M output at $10 (batch rates).
    expect(batchCostUsd({ input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(12, 6);
    expect(batchCostUsd({ input_tokens: 1200, output_tokens: 600 })).toBeCloseTo(0.0084, 6);
  });
});
