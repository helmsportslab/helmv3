import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Regression tests for the round recap (stats-accuracy audit 2026-06-09):
//
// buildDeterministicRecap compared a possibly-9-hole total_score against the
// 18-hole stats-cache scoring_average / best_round, producing nonsense like
// "37 strokes below the season average" — and the recap is PERSISTED to
// golf_rounds.ai_recap. For non-18-hole rounds the average/best comparison
// ledes must be skipped, and the season-average/best-round facts must be
// withheld from the LLM prompt.
// ---------------------------------------------------------------------------

interface MockRoundRow {
  id: string;
  player_id: string;
  course_name: string | null;
  course_city: string | null;
  course_state: string | null;
  round_date: string;
  round_type: string | null;
  total_score: number | null;
  score_to_par: number | null;
  total_putts: number | null;
  total_fairways: number | null;
  total_fairways_hit: number | null;
  total_gir: number | null;
  total_gir_possible: number | null;
  holes_played: number | null;
  front_nine: number | null;
  back_nine: number | null;
  status: string | null;
  ai_recap: string | null;
  ai_recap_generated_at: string | null;
  is_test?: boolean | null;
}

const { logServerErrorMock } = vi.hoisted(() => ({
  logServerErrorMock: vi.fn(async () => undefined),
}));

let mockRound: MockRoundRow | null = null;
let mockStats: { scoring_average: number | null; best_round: number | null; rounds_played: number | null } | null = null;
let persistedRecap: { p_round_id: string; p_recap: string | null } | null = null;
let persistError: { message: string; code?: string } | null = null;
// The round's player as golf_players knows them. Null = no first name on file.
let mockPlayerFirstName: string | null = null;

function createChainableMock(maybeSingleData: unknown) {
  const chain: Record<string, unknown> = { data: null, error: null };
  const methods = ['select', 'eq', 'limit'];
  for (const method of methods) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn(async () => ({ data: maybeSingleData, error: null }));
  return chain;
}

const mockFrom = vi.fn((table: string) => {
  if (table === 'golf_rounds') {
    return createChainableMock(mockRound);
  }
  if (table === 'golf_player_stats_cache') {
    return createChainableMock(mockStats);
  }
  if (table === 'golf_players') {
    // verifyPlayerAccess self-access probe: the round's player_id belongs
    // to the acting user, so this always resolves as the self-access case.
    // The same row serves the recap's first-name lookup.
    return createChainableMock({ id: 'player-1', first_name: mockPlayerFirstName });
  }
  // golf_team_members / golf_team_coach_staff — no billing coach on file
  return createChainableMock(null);
});

const mockGetUser = vi.fn(async () => ({ data: { user: { id: 'user-1' } }, error: null }));
const mockRpc = vi.fn(async (_name: string, args: { p_round_id: string; p_recap: string | null }) => {
  persistedRecap = args;
  return { data: persistError ? null : { success: true }, error: persistError };
});

// The person these requests are about has allowed CoachHelm to send to Anthropic (App Store 5.1.2(i)). The gate itself
// is tested in compose-consent.test.ts and in the "without the player's consent" cases of round-recap.test.ts and
// round-review-narrative.test.ts.
const consent = vi.hoisted(() => ({ player: true, asked: [] as string[] }));
vi.mock('@/lib/coachhelm/ai-consent-admin', () => ({
  composeSubjectConsented: async () => consent.player,
  playerHasAiConsent: async (playerId: string) => {
    consent.asked.push(playerId);
    return consent.player;
  },
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ from: mockFrom, rpc: mockRpc, auth: { getUser: mockGetUser } })),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: logServerErrorMock,
}));

// compose() returns the deterministic fallback verbatim (budget gate denied /
// LLM unavailable path) and lets us capture the prompt it was handed.
const composeMock = vi.fn(
  async (_input: { prompt: string }, fallback: string) => ({ text: fallback }),
);
vi.mock('@/lib/coachhelm/v3/llm/compose', () => ({
  compose: (input: { prompt: string }, fallback: string) => composeMock(input, fallback),
}));

// generateRoundRecapImpl calls revalidatePath('/golf/dashboard/rounds/...')
// when explicitly opted into via { revalidate: true } (see the "prod incident
// d0a9265f" describe block below). Outside a real Next.js request, an
// unmocked revalidatePath throws "Invariant: static generation store
// missing" — mock it out like the other action test suites (program-
// onboarding, travel, etc.) do, and assert on the mock's call count.
const revalidatePathMock = vi.fn();
vi.mock('next/cache', () => ({
  revalidatePath: (...args: [string]) => revalidatePathMock(...args),
}));


// Season context now comes from the player's countable, non-test rounds
// (recap-season-context.ts), not golf_player_stats_cache.
// The single-flight lock runs before every LLM call; here this call always holds the lease. The lock itself is
// tested in round-recap-claim-gate.test.ts.
vi.mock('@/lib/coachhelm/round-single-flight-lock', () => ({
  acquireRoundLockOrWait: vi.fn(async () => ({ outcome: 'winner', release: async () => {} })),
}));
vi.mock('@/lib/golf/recap-season-context', () => ({
  loadRecapSeasonContext: vi.fn(async () => mockStats),
}));

import { generateRoundRecap } from '../round-recap';

const baseRound: MockRoundRow = {
  id: 'round-1',
  player_id: 'player-1',
  course_name: 'Pinehurst No. 2',
  course_city: null,
  course_state: null,
  round_date: '2026-06-01',
  round_type: 'practice',
  total_score: 37,
  score_to_par: 1,
  total_putts: null,
  total_fairways: null,
  total_fairways_hit: null,
  total_gir: null,
  total_gir_possible: null,
  holes_played: 9,
  front_nine: null,
  back_nine: null,
  status: 'completed',
  ai_recap: null,
  ai_recap_generated_at: null,
};

describe('generateRoundRecap — 9-hole vs 18-hole average comparisons', () => {
  beforeEach(() => {
    mockRound = null;
    mockStats = null;
    persistedRecap = null;
    persistError = null;
    composeMock.mockClear();
    mockFrom.mockClear();
    mockRpc.mockClear();
    logServerErrorMock.mockClear();
    revalidatePathMock.mockClear();
  });

  it('skips the season-average and best-round comparisons for a 9-hole round', async () => {
    mockRound = { ...baseRound }; // 37 over 9 holes
    mockStats = { scoring_average: 74.2, best_round: 70, rounds_played: 12 };

    const result = await generateRoundRecap('round-1');

    // Old behavior: "37 on the card, 37.2 strokes below the season average."
    expect(result.recap).not.toContain('below the season average');
    expect(result.recap).not.toContain('sets a new low');
    expect(result.recap).toContain('37 on the card at Pinehurst No. 2');

    // The recap is written through the lifecycle RPC, not a direct update of
    // immutable completed-round history.
    expect(persistedRecap).toEqual({ p_round_id: 'round-1', p_recap: result.recap });

    // The LLM prompt must not offer the 18-hole figures as comparison fodder
    // for a 9-hole score either.
    const prompt = composeMock.mock.calls[0]?.[0]?.prompt ?? '';
    expect(prompt).not.toContain('season scoring average');
    expect(prompt).not.toContain('best round of the season');
  });

  it('still leads with the season-average comparison for an 18-hole round', async () => {
    mockRound = { ...baseRound, total_score: 68, score_to_par: -2, holes_played: 18 };
    mockStats = { scoring_average: 74.2, best_round: 70, rounds_played: 12 };

    const result = await generateRoundRecap('round-1');

    expect(result.recap).toContain('68 on the card, 6.2 strokes below the season average.');

    const prompt = composeMock.mock.calls[0]?.[0]?.prompt ?? '';
    expect(prompt).toContain("Player's season scoring average: 74.2");
  });
});

// ---------------------------------------------------------------------------
// Prod incident (Sentry fingerprint d0a9265f): "/golf/dashboard/rounds/[id]
// used revalidatePath during render, which is unsupported." The round detail
// page calls generateRoundRecap(roundId) with no options directly inside its
// Server Component render function on first view of a completed round.
// revalidatePath must never fire on that call chain — it's now gated behind
// an explicit { revalidate: true } reserved for a real action entrypoint
// invoked outside render.
// ---------------------------------------------------------------------------
describe('generateRoundRecap — revalidatePath gating (prod incident d0a9265f)', () => {
  beforeEach(() => {
    mockRound = { ...baseRound };
    mockStats = { scoring_average: 74.2, best_round: 70, rounds_played: 12 };
    persistedRecap = null;
    persistError = null;
    composeMock.mockClear();
    mockFrom.mockClear();
    mockRpc.mockClear();
    logServerErrorMock.mockClear();
    revalidatePathMock.mockClear();
  });

  it('never calls revalidatePath on the default (render-safe) call — the page.tsx call shape', async () => {
    await generateRoundRecap('round-1');

    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('never calls revalidatePath when explicitly passed { revalidate: false }', async () => {
    await generateRoundRecap('round-1', { revalidate: false });

    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('calls revalidatePath only when a caller explicitly opts in with { revalidate: true }', async () => {
    await generateRoundRecap('round-1', { revalidate: true });

    expect(revalidatePathMock).toHaveBeenCalledTimes(1);
    expect(revalidatePathMock).toHaveBeenCalledWith('/golf/dashboard/rounds/round-1');
  });

  it('never calls revalidatePath on a cache hit, even with revalidate: true', async () => {
    mockRound = { ...baseRound, ai_recap: 'Already generated.' };

    const result = await generateRoundRecap('round-1', { revalidate: true });

    expect(result.cached).toBe(true);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('records a precise warning and does not claim a recap was saved when the lifecycle RPC rejects it', async () => {
    persistError = { message: 'round recap write rejected', code: '55000' };

    const result = await generateRoundRecap('round-1');

    expect(result).toEqual({ recap: null, cached: false });
    expect(logServerErrorMock).toHaveBeenCalledWith(
      'Round recap persistence failed: round recap write rejected',
      expect.objectContaining({
        action: 'generateRoundRecap.persist',
        featureArea: 'round_review_ai',
        roundId: 'round-1',
        playerId: 'player-1',
        errorCode: '55000',
      }),
      'warning',
    );
  });
});

describe('generateRoundRecap — the prompt names THIS player (Shenandoah field report, 2026-09-01)', () => {
  // The prompt used to name nobody and offer "Nick" as an example of the
  // third person. The model copied the example: a Shenandoah player's stored
  // recap opened "Nick's back nine collapse".
  beforeEach(() => {
    mockRound = { ...baseRound };
    mockStats = null;
    persistedRecap = null;
    persistError = null;
    mockPlayerFirstName = null;
    composeMock.mockClear();
    mockFrom.mockClear();
  });

  function promptHandedToTheModel(): string {
    expect(composeMock).toHaveBeenCalledTimes(1);
    return composeMock.mock.calls[0]![0].prompt;
  }

  it("hands the model the player's own first name, and never the old example", async () => {
    mockPlayerFirstName = 'Caden';
    await generateRoundRecap('round-1');
    const prompt = promptHandedToTheModel();
    expect(prompt).toContain('Player: Caden');
    expect(prompt).toContain('as "Caden" in the third person');
    expect(prompt).not.toMatch(/\bNick\b/);
  });

  it('falls back to "the player" when no first name is on file', async () => {
    await generateRoundRecap('round-1');
    const prompt = promptHandedToTheModel();
    expect(prompt).toContain('as "the player" in the third person');
    expect(prompt).not.toMatch(/\bNick\b/);
  });

  it('cleans quotes, backticks and line breaks out of the name before it enters the prompt', async () => {
    mockPlayerFirstName = '  Ca"den\nSher`man  ';
    await generateRoundRecap('round-1');
    expect(promptHandedToTheModel()).toContain('as "Caden Sherman" in the third person');
  });

  it("keeps an apostrophe — D'Angelo stays D'Angelo", async () => {
    mockPlayerFirstName = "D'Angelo";
    await generateRoundRecap('round-1');
    expect(promptHandedToTheModel()).toContain(`as "D'Angelo" in the third person`);
  });
});

// ---------------------------------------------------------------------------
// OD-03 leak (2026-09-28 audit): round 91301a75 (is_test, 37 over 18) got the
// persisted recap "37 on the card, 35.8 strokes below the season average", and
// two QA Test Course rounds got recaps too. A test round gets no recap, and a
// stored one is not served back.
// ---------------------------------------------------------------------------
describe('generateRoundRecap — is_test rounds (OD-03)', () => {
  beforeEach(() => {
    mockStats = { scoring_average: 72.8, best_round: 69, rounds_played: 20 };
    persistedRecap = null;
    persistError = null;
    composeMock.mockClear();
    mockRpc.mockClear();
  });

  it('generates nothing for a test round: no LLM call, no write', async () => {
    mockRound = { ...baseRound, holes_played: 18, total_score: 37, score_to_par: -35, front_nine: 19, back_nine: 18, is_test: true };

    const result = await generateRoundRecap('round-1');

    expect(result).toEqual({ recap: null, cached: false });
    expect(composeMock).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('does not serve a recap already stored on a test round', async () => {
    mockRound = { ...baseRound, is_test: true, ai_recap: '37 on the card, 35.8 strokes below the season average.' };

    const result = await generateRoundRecap('round-1');

    expect(result).toEqual({ recap: null, cached: false });
  });

  it('still serves a stored recap on a real round', async () => {
    mockRound = { ...baseRound, is_test: false, ai_recap: 'Already generated.' };

    await expect(generateRoundRecap('round-1')).resolves.toEqual({ recap: 'Already generated.', cached: true });
  });
});

// ---------------------------------------------------------------------------
// App Store 5.1.2(i): the model sees the player's round, so the player decides, whoever opened it. Without their grant
// the recap is the template, nothing is sent and nothing is stored, so the first view after they allow it writes the
// model's recap.
// ---------------------------------------------------------------------------
describe("generateRoundRecap — without the player's consent", () => {
  beforeEach(() => {
    mockStats = { scoring_average: 72.8, best_round: 69, rounds_played: 20 };
    mockRound = { ...baseRound, holes_played: 18, total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37 };
    persistedRecap = null;
    persistError = null;
    composeMock.mockClear();
    mockRpc.mockClear();
    consent.asked.length = 0;
  });

  it('no grant: the template, no model call, no write', async () => {
    consent.player = false;
    try {
      const result = await generateRoundRecap('round-1');
      expect(composeMock).not.toHaveBeenCalled();
      expect(mockRpc).not.toHaveBeenCalled();
      expect(result.cached).toBe(false);
      expect(result.recap).toMatch(/74/);
      expect(consent.asked).toEqual(['player-1']);
    } finally {
      consent.player = true;
    }
  });

  it('a grant: the model path runs and the recap is stored', async () => {
    const result = await generateRoundRecap('round-1');
    expect(composeMock).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('save_round_ai_recap', expect.objectContaining({ p_round_id: 'round-1' }));
    expect(result.cached).toBe(false);
  });

  it('a stored recap is still served without asking (it was written under a grant, or before this gate)', async () => {
    mockRound = { ...mockRound!, ai_recap: 'Already generated.' };
    consent.player = false;
    try {
      await expect(generateRoundRecap('round-1')).resolves.toEqual({ recap: 'Already generated.', cached: true });
      expect(consent.asked).toEqual([]);
    } finally {
      consent.player = true;
    }
  });
});
