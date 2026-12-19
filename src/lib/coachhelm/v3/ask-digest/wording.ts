/**
 * CoachHelm Ask digests: the model's part, which is wording only.
 *
 * The request carries the template lines with the figures each one prints; the model rewrites each line as one short sentence and
 * returns JSON (structured output). Every rewritten line is then checked against its template (`checkLine`): it must keep each figure
 * exactly, add no other number, keep the player's first name, stay short, and name no outside benchmark. A line that fails keeps the
 * template's words; the figures never come from the model.
 *
 * Model settings for this surface live here, in one place: Claude Opus 5.5 at effort `low` (thinking is always on for this model and
 * cannot be disabled; `low` is the documented lever for short, simple work). Sent through the Message Batches API at half price
 * (`batch.ts`), which accepts neither `fallbacks` nor streaming: a refusal or an errored request is the template.
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { DigestEventFigures, DigestLine } from './types';

export const DIGEST_MODEL = 'claude-opus-5-5';
export const DIGEST_EFFORT = 'low' as const;
/** Thinking included; a digest's answer is about 150 tokens. */
export const DIGEST_MAX_TOKENS = 4_000;
/** A rewritten line longer than this is not a digest line. */
export const LINE_MAX_CHARS = 160;

/**
 * Message Batches price: half the model's standard rate. Claude Opus 5.5 is $4 / $20 per million input / output tokens; a cache read is
 * 0.05x of input on this model ($0.20 standard) and a write 1.25x (neither used: the prefix is under the model's minimum cacheable length).
 */
export const BATCH_RATE_USD_PER_MTOK = { input: 2.0, output: 10.0 } as const;
/**
 * What one request is reserved at before it runs, so the day's cap holds while a batch is in flight. Measured shape: ~1,200 input tokens,
 * up to ~1,000 output tokens at effort `low` (thinking included) -> about $0.012 at batch rates; reserved high.
 */
export const DIGEST_RESERVE_USD = 0.02;

/** Benchmarks the owner never wants in a digest (no division, level or high-school comparison), in any spelling. */
const OUTSIDE_BENCHMARK = /\b(division|naia|njcaa|juco|high[-\s]?school|national (?:average|ranking)|conference average|tour average|pga|lpga|scratch golfer|benchmark)/i;
/** "D1", "D-II", "DIII": capitals only, so a player called Di is not refused. */
const DIVISION_SHORT = /\bD-?(?:I{1,3}|[123])\b/;
const NUMBER = /[+−-]?\d+(?:\.\d+)?/g;

/** The system prompt: identical for every request, so nothing about a team or a player is in it. */
export const DIGEST_SYSTEM = [
  'You write the lines of a short digest a college golf coach reads in their app after a tournament or a qualifier.',
  'You are given lines already written from computed figures. Rewrite each line as one plain, natural sentence a coach would say.',
  'Rules:',
  '- Keep every figure listed for the line exactly as written (same digits, decimal places and sign characters). Add no other number, word-number or ranking.',
  '- Keep the player\'s first name when the line has one. Do not use he, she, him or her.',
  '- Compare a player only with their own season or the team, as the line does. Never mention a division, level, conference, national or high-school figure, or any benchmark.',
  '- Say only what the line says. No advice, no praise words, no exclamation marks, no emoji.',
  `- At most ${LINE_MAX_CHARS} characters per line.`,
  'Return every line, with its id unchanged.',
].join('\n');

/** The JSON the model returns: `{ lines: [{ id, text }] }`. */
export const DIGEST_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    lines: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, text: { type: 'string' } },
        required: ['id', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['lines'],
  additionalProperties: false,
} as const;

/** One Message Batches request for one digest. `custom_id` is the digest row's id (a uuid: within the API's 64-character limit). */
export function digestBatchRequest(customId: string, figures: Pick<DigestEventFigures, 'kind' | 'eventName'>, lines: readonly DigestLine[]): Anthropic.Messages.BatchCreateParams.Request {
  const payload = {
    event: { kind: figures.kind, name: figures.eventName },
    lines: lines.map((l) => ({ id: l.id, text: l.text, figures: l.figures, ...(l.first ? { first_name: l.first } : {}) })),
  };
  return {
    custom_id: customId,
    params: {
      model: DIGEST_MODEL,
      max_tokens: DIGEST_MAX_TOKENS,
      system: DIGEST_SYSTEM,
      output_config: { effort: DIGEST_EFFORT, format: { type: 'json_schema', schema: DIGEST_OUTPUT_SCHEMA as unknown as Record<string, unknown> } },
      messages: [{ role: 'user', content: JSON.stringify(payload) }],
    },
  };
}

const norm = (s: string) => s.replace(/−/g, '-');

/** Why a rewritten line was refused, for the run's counts (never the text itself). */
export type LineRefusal = 'empty' | 'too_long' | 'figure_missing' | 'extra_number' | 'name_missing' | 'benchmark';

/** Whether a rewritten line may replace its template. Null when it may. */
export function checkLine(template: DigestLine, text: string): LineRefusal | null {
  const t = text.trim();
  if (t.length < 8) return 'empty';
  if (t.length > LINE_MAX_CHARS) return 'too_long';
  if (OUTSIDE_BENCHMARK.test(t) || DIVISION_SHORT.test(t)) return 'benchmark';
  if (template.first && !t.includes(template.first)) return 'name_missing';
  const n = norm(t);
  for (const f of template.figures) if (!n.includes(norm(f))) return 'figure_missing';
  // Every number the line prints must be one of the template's figures (or a part of one, as "+1.9" holds "1.9").
  const allowed = new Set(template.figures.flatMap((f) => [norm(f), norm(f).replace(/^[+-]/, '')]));
  for (const m of n.match(NUMBER) ?? []) {
    if (!allowed.has(m) && !allowed.has(m.replace(/^[+-]/, ''))) return 'extra_number';
  }
  return null;
}

/** The model's message, read: its JSON lines by id, or null when there is none to read (a refusal, a cut-off answer, bad JSON). */
export function parseWording(message: Pick<Anthropic.Messages.Message, 'content' | 'stop_reason'>): Map<string, string> | null {
  if (message.stop_reason !== 'end_turn') return null;
  const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  try {
    const parsed = JSON.parse(text) as { lines?: Array<{ id?: unknown; text?: unknown }> };
    if (!Array.isArray(parsed.lines)) return null;
    const out = new Map<string, string>();
    for (const l of parsed.lines) if (typeof l.id === 'string' && typeof l.text === 'string') out.set(l.id, l.text.trim());
    return out;
  } catch {
    return null;
  }
}

/**
 * The digest's lines after the model: each line takes the model's words when they pass `checkLine`, else keeps the template's. `used` is
 * how many lines took the model's words; `refused` counts the reasons the others did not (for the run summary, never the text).
 */
export function mergeWording(lines: readonly DigestLine[], words: Map<string, string> | null): { lines: DigestLine[]; used: number; refused: Partial<Record<LineRefusal, number>> } {
  const refused: Partial<Record<LineRefusal, number>> = {};
  let used = 0;
  const out = lines.map((l) => {
    const w = words?.get(l.id);
    if (w == null) return l;
    const why = checkLine(l, w);
    if (why) {
      refused[why] = (refused[why] ?? 0) + 1;
      return l;
    }
    used += 1;
    return { ...l, text: w };
  });
  return { lines: out, used, refused };
}

/** What one batch request cost, at batch rates, from the usage the API reported. */
export function batchCostUsd(usage: Pick<Anthropic.Messages.Usage, 'input_tokens' | 'output_tokens'> & { cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }): number {
  const input = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) * 1.25 + (usage.cache_read_input_tokens ?? 0) * 0.05;
  return (input / 1_000_000) * BATCH_RATE_USD_PER_MTOK.input + (usage.output_tokens / 1_000_000) * BATCH_RATE_USD_PER_MTOK.output;
}
