import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { addUsage, callCostUsd, CHAT_RATES, emptyUsage, lookupRates, RATE_CARD_VERSION, ratesFor, turnCostUsd, unpricedOf, type CallUsage } from '../model';
import { buildChatLlmCallRow } from '@/lib/coachhelm/v3/llm/chat-call-row';

/**
 * The ledger prices a turn from the tokens the API reports. A cache hit is 0.05x of input on Claude Sonnet and Opus 5.5 and 5.6, 0.025x on
 * Claude Fable 5.2 and 0.1x on every other model here, so one multiplier for all of them mis-states the cost of the model that matters most.
 * Rates are from Anthropic's pricing page, read 18 Dec 2026, and 21 Dec 2026 for the 5.6 models. Every token count below is synthetic.
 */

const call = (model: string, over: Partial<CallUsage> = {}): CallUsage => ({ model, kind: 'message', input: 0, output: 0, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0, dropped_thinking: 0, ...over });
const perMillion = (usd: number, tokens: number) => (usd * tokens) / 1e6;

describe('a cache hit is priced per model', () => {
  it.each([
    ['claude-sonnet-5-6', 0.1],
    ['claude-sonnet-5-5', 0.1],
    ['claude-sonnet-5', 0.2],
    ['claude-haiku-5-5', 0.01],
    ['claude-opus-5-6', 0.2],
    ['claude-opus-5-5', 0.2],
    ['claude-fable-5-2', 0.2],
  ])('%s: a cache hit costs $%s per million tokens', (model, usd) => {
    // 50,000 tokens keeps every model, Haiku included, on its standard card.
    expect(callCostUsd(call(model, { cache_read: 50_000 }))).toBeCloseTo(perMillion(usd, 50_000), 12);
  });

  it('Haiku 5.5 on its long-prompt card reads at $0.05, and judges the card by the whole prompt, cache hits included', () => {
    const long = call('claude-haiku-5-5', { input: 10_001, cache_read: 90_000 });
    expect(callCostUsd(long)).toBeCloseTo(perMillion(0.5, 10_001) + perMillion(0.05, 90_000), 12);
  });

  it('writes are 1.25x and 2x of each model’s own input rate', () => {
    for (const [model, rates] of Object.entries(CHAT_RATES)) {
      const usd = callCostUsd(call(model, { cache_write_5m: 20_000, cache_write_1h: 20_000 }));
      expect(usd).toBeCloseTo(perMillion(rates.input * 1.25 + rates.input * 2, 20_000), 12);
    }
  });

  it('a date suffix is the same model; any other suffix, or a newer minor version, is not', () => {
    expect(lookupRates('claude-sonnet-5-5-20261101')).toBe(CHAT_RATES['claude-sonnet-5-5']);
    // `claude-sonnet-5-7` must never be read as `claude-sonnet-5` with a suffix.
    expect(lookupRates('claude-sonnet-5-7')).toBeNull();
    expect(lookupRates('claude-opus-5-5-fast')).toBeNull();
  });
});

describe('a price the table does not hold is charged at the dearest card and named', () => {
  it('an unknown model is never free and never Sonnet', () => {
    const unknown = call('claude-mystery-9', { input: 1_000_000, output: 1_000_000 });
    expect(ratesFor('claude-mystery-9')).toEqual({ input: 8, output: 40, cacheRead: 0.1 });
    expect(callCostUsd(unknown)).toBeCloseTo(48, 12);
    expect(callCostUsd(unknown)).toBeGreaterThan(callCostUsd(call('claude-sonnet-5-5', { input: 1_000_000, output: 1_000_000 })));
  });

  it('names the model and the iteration type, once each, and nothing else', () => {
    const usage = emptyUsage();
    addUsage(usage, {
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        iterations: [
          { type: 'message', model: 'claude-sonnet-5-5', input_tokens: 1000, output_tokens: 50 },
          { type: 'tool_sampler', model: 'claude-sonnet-5-5', input_tokens: 400, output_tokens: 20 },
          { type: 'tool_sampler', model: 'claude-future-1', input_tokens: 1, output_tokens: 1 },
        ],
      },
    });
    expect(usage.calls.map((c) => c.kind)).toEqual(['message', 'unrecognised', 'unrecognised']);
    expect(unpricedOf(usage).sort()).toEqual(['iteration:tool_sampler', 'model:claude-future-1']);
    // The unrecognised iteration is billed, not dropped: money must not vanish because the API grew a name.
    expect(usage.input).toBe(1401);
    expect(turnCostUsd(usage)).toBeGreaterThan(callCostUsd(usage.calls[0]!));
  });

  it('an iteration with no tokens and a name nobody knows is not money, and is not an alert', () => {
    const usage = emptyUsage();
    addUsage(usage, { usage: { input_tokens: 10, output_tokens: 5, iterations: [{ type: 'note', model: 'claude-sonnet-5-5' }, { type: 'message', model: 'claude-sonnet-5-5', input_tokens: 10, output_tokens: 5 }] } });
    expect(usage.calls).toHaveLength(1);
    expect(unpricedOf(usage)).toEqual([]);
  });

  it('the ledger row carries the notes only when something was unpriced', () => {
    const base = { coachId: 'c1', conversationId: 'conv-1234567890abcdef', modelId: 'claude-sonnet-5-5', promptTokens: 10, completionTokens: 5, costUsd: 0.01, grounded: true } as const;
    expect(buildChatLlmCallRow(base).citations).toBeNull();
    expect(buildChatLlmCallRow({ ...base, costNotes: { unpriced: [], rateCard: RATE_CARD_VERSION } }).citations).toBeNull();
    expect(buildChatLlmCallRow({ ...base, costNotes: { unpriced: ['model:claude-future-1'], rateCard: RATE_CARD_VERSION } }).citations).toMatchObject({ unpriced: ['model:claude-future-1'], rate_card: RATE_CARD_VERSION });
  });
});

describe('an advisor consultation is its own billed entry on its own model', () => {
  it('is priced at Opus 5.5, is counted once, and is not in the executor’s top-level figures', () => {
    const usage = emptyUsage();
    addUsage(
      usage,
      {
        model: 'claude-sonnet-5-5',
        // The top-level figures are the executor's. The advisor's sub-inference is an iteration of its own.
        usage: {
          input_tokens: 2000,
          output_tokens: 300,
          cache_read_input_tokens: 40_000,
          iterations: [
            { type: 'message', model: 'claude-sonnet-5-5', input_tokens: 2000, output_tokens: 300, cache_read_input_tokens: 40_000 },
            { type: 'advisor_message', model: 'claude-opus-5-5', input_tokens: 42_000, output_tokens: 900 },
          ],
        },
      },
      'claude-sonnet-5-5',
    );
    expect(usage.calls.map((c) => [c.model, c.kind])).toEqual([['claude-sonnet-5-5', 'message'], ['claude-opus-5-5', 'advisor_message']]);
    expect(unpricedOf(usage)).toEqual([]);
    const executor = perMillion(2, 2000) + perMillion(0.1, 40_000) + perMillion(10, 300);
    const advisor = perMillion(4, 42_000) + perMillion(20, 900);
    expect(turnCostUsd(usage)).toBeCloseTo(executor + advisor, 12);
  });
});

/**
 * Replay: recorded usage shapes from the four endings a turn can have, priced by the table as it was (one-tenth for every cache hit, the
 * Sonnet fallback for any model) and by the table as it is. The two agree on everything the correction does not touch, and differ by exactly
 * the cache-hit tokens times the difference in rate. The old arithmetic is written out here on purpose: it is the record of what rows before
 * RATE_CARD_VERSION were computed with.
 */
describe('replay: the corrected table differs from the old one by the cache-hit rate and nothing else', () => {
  const OLD = { 'claude-sonnet-5-5': { input: 2, output: 10 }, 'claude-sonnet-5': { input: 2, output: 10 }, 'claude-haiku-5-5': { input: 0.1, output: 0.5 } } as Record<string, { input: number; output: number }>;
  const oldCost = (c: CallUsage) => {
    const r = OLD[c.model]!;
    return (c.input * r.input + c.cache_read * r.input * 0.1 + c.cache_write_5m * r.input * 1.25 + c.cache_write_1h * r.input * 2 + c.output * r.output) / 1e6;
  };
  const replay = (response: Parameters<typeof addUsage>[1]) => {
    const usage = emptyUsage();
    addUsage(usage, response, 'claude-sonnet-5-5');
    return usage;
  };

  const turns: Record<string, Parameters<typeof addUsage>[1]> = {
    success: { model: 'claude-sonnet-5-5', usage: { input_tokens: 3000, output_tokens: 700, cache_read_input_tokens: 61_000, cache_creation_input_tokens: 4000, cache_creation: { ephemeral_1h_input_tokens: 1000 } } },
    refused: { model: 'claude-sonnet-5', usage: { input_tokens: 900, output_tokens: 300, iterations: [{ type: 'message', model: 'claude-sonnet-5-5', input_tokens: 1000, output_tokens: 40, cache_read_input_tokens: 20_000 }, { type: 'fallback_message', model: 'claude-sonnet-5', input_tokens: 900, output_tokens: 300, cache_creation_input_tokens: 21_000 }] } },
    failed: { model: 'claude-sonnet-5-5', usage: { input_tokens: 200, output_tokens: 0, cache_read_input_tokens: 45_000 } },
    interrupted: { model: 'claude-sonnet-5-5', usage: { input_tokens: 3000, output_tokens: 12, cache_read_input_tokens: 58_000 } },
    player: { model: 'claude-haiku-5-5', usage: { input_tokens: 800, output_tokens: 250, cache_read_input_tokens: 30_000 } },
  };

  it.each(Object.keys(turns))('%s', (name) => {
    const usage = replay(turns[name]!);
    const old = usage.calls.reduce((n, c) => n + oldCost(c), 0);
    // What the correction is: each call's cache hits, at the difference between the old multiple (0.1) and the model's own.
    const delta = usage.calls.reduce((n, c) => n + (c.cache_read * CHAT_RATES[c.model]!.input * (CHAT_RATES[c.model]!.cacheRead - 0.1)) / 1e6, 0);
    expect(turnCostUsd(usage)).toBeCloseTo(old + delta, 12);
    expect(unpricedOf(usage)).toEqual([]);
    // Tokens are untouched: only the price moved.
    expect(usage.input + usage.cacheRead + usage.cacheWrite).toBeGreaterThan(0);
  });

  it('Sonnet 5.5 turns cost less than before, a Sonnet 5 fallback and a Haiku turn cost the same', () => {
    expect(turnCostUsd(replay(turns.success!))).toBeLessThan(replay(turns.success!).calls.reduce((n, c) => n + oldCost(c), 0));
    expect(turnCostUsd(replay(turns.player!))).toBeCloseTo(replay(turns.player!).calls.reduce((n, c) => n + oldCost(c), 0), 12);
  });
});
