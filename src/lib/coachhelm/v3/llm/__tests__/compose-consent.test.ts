/**
 * compose()'s consent gate (App Store 5.1.2(i)), with the REAL consent reads (ai-consent-admin.ts) against a stubbed
 * service-role client: the person a request is about must have allowed CoachHelm to send their data to Anthropic, or
 * the model is never called, nothing is billed or logged, and the caller's template comes back.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiConsentPatch } from '@/lib/coachhelm/ai-consent';

const generateTextMock = vi.fn();
vi.mock('ai', () => ({ generateText: (...args: unknown[]) => generateTextMock(...args) }));
vi.mock('@/lib/ai/model-provider', () => ({ resolveModelProvider: (id: string) => id }));
vi.mock('@/lib/observability/metrics', () => ({ recordAi: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn().mockResolvedValue(undefined),
  logServerEvent: vi.fn().mockResolvedValue(undefined),
}));
const checkBudget = vi.fn(async () => ({ allowed: true }));
const recordSpend = vi.fn(async () => undefined);
vi.mock('../budget', () => ({ checkBudget: (...a: unknown[]) => checkBudget(...(a as [])), recordSpend: (...a: unknown[]) => recordSpend(...(a as [])) }));

/** Profile id → auth user id, and auth user id → user_metadata. */
const players = new Map<string, string | null>();
const coaches = new Map<string, string | null>();
const metadata = new Map<string, Record<string, unknown>>();
const callRows: unknown[] = [];

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) =>
          metadata.has(id) ? { data: { user: { id, user_metadata: metadata.get(id) } }, error: null } : { data: { user: null }, error: { message: 'User not found' } },
      },
    },
    from: (table: string) => {
      if (table === 'golf_players' || table === 'golf_coaches') {
        const source = table === 'golf_players' ? players : coaches;
        return {
          select: () => ({
            in: async (_col: string, ids: string[]) => ({
              data: ids.filter((id) => source.has(id)).map((id) => ({ id, user_id: source.get(id) ?? null })),
              error: null,
            }),
          }),
        };
      }
      if (table === 'golf_coachhelm_llm_calls') {
        return {
          insert: (row: unknown) => {
            callRows.push(row);
            return { select: () => ({ maybeSingle: async () => ({ data: { id: 'log-1' }, error: null }) }) };
          },
        };
      }
      throw new Error(`unexpected table: ${table}`);
    },
  }),
}));

import { compose } from '../compose';
import type { ComposeRequest } from '../types';

const FALLBACK = 'The template recap.';
const req = (over: Partial<ComposeRequest> = {}): ComposeRequest => ({
  task: 'round_review',
  coach_id: 'coach-1',
  player_id: 'player-1',
  prompt: 'Write a recap.',
  evidence: [{ field: 'total_score', value: 72 }],
  max_completion_tokens: 100,
  ...over,
});

beforeEach(() => {
  generateTextMock.mockReset();
  generateTextMock.mockResolvedValue({ text: 'Shot 72 today.', usage: { inputTokens: 10, outputTokens: 5 } });
  checkBudget.mockClear();
  recordSpend.mockClear();
  players.clear();
  coaches.clear();
  metadata.clear();
  callRows.length = 0;
  players.set('player-1', 'user-p1');
  coaches.set('coach-1', 'user-c1');
});

describe('compose() asks the person a request is about', () => {
  it('a player who allowed it: the model is called and its text comes back', async () => {
    metadata.set('user-p1', aiConsentPatch('granted'));
    const result = await compose(req(), FALLBACK);
    expect(generateTextMock).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ used_llm: true, text: 'Shot 72 today.' });
    expect(result.fallback_reason).toBeUndefined();
  });

  it.each([
    ['never asked', {}],
    ['chose Not now', aiConsentPatch('declined')],
    ['granted an older disclosure', { coachhelm_ai_consent: { status: 'granted', at: '2026-01-01T00:00:00Z', version: 0 } }],
  ])('a player who %s: no model call, no budget, no call row, the template', async (_label, meta) => {
    metadata.set('user-p1', meta);
    const result = await compose(req(), FALLBACK);
    expect(generateTextMock).not.toHaveBeenCalled();
    expect(checkBudget).not.toHaveBeenCalled();
    expect(recordSpend).not.toHaveBeenCalled();
    expect(callRows).toHaveLength(0);
    expect(result).toEqual({ text: FALLBACK, used_llm: false, citations_verified: false, call_log_id: null, cost_usd: 0, fallback_reason: 'no_ai_consent' });
  });

  it('the coach allowing it does not stand in for the player the round belongs to', async () => {
    metadata.set('user-p1', {});
    metadata.set('user-c1', aiConsentPatch('granted'));
    const result = await compose(req(), FALLBACK);
    expect(generateTextMock).not.toHaveBeenCalled();
    expect(result.fallback_reason).toBe('no_ai_consent');
  });

  it('a player profile with no account of its own (coach-made) is a no', async () => {
    players.set('player-1', null);
    const result = await compose(req(), FALLBACK);
    expect(generateTextMock).not.toHaveBeenCalled();
    expect(result.text).toBe(FALLBACK);
  });

  it('an auth lookup that fails is a no', async () => {
    // user-p1 has no metadata entry: getUserById answers with an error.
    const result = await compose(req(), FALLBACK);
    expect(generateTextMock).not.toHaveBeenCalled();
    expect(result.fallback_reason).toBe('no_ai_consent');
  });

  it('a request about no player asks the coach it is billed to', async () => {
    metadata.set('user-c1', aiConsentPatch('granted'));
    expect((await compose(req({ player_id: null }), FALLBACK)).used_llm).toBe(true);
    metadata.set('user-c1', aiConsentPatch('declined'));
    generateTextMock.mockClear();
    expect((await compose(req({ player_id: null }), FALLBACK)).fallback_reason).toBe('no_ai_consent');
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it('a request about nobody at all is refused', async () => {
    const result = await compose(req({ player_id: null, coach_id: null }), FALLBACK);
    expect(generateTextMock).not.toHaveBeenCalled();
    expect(result.fallback_reason).toBe('no_ai_consent');
  });
});
