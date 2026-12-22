import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const m = vi.hoisted(() => ({
  isCoachHelmEnabledForPlayer: vi.fn(),
  resolvePlayerChatContext: vi.fn(),
  reservePlayerAllowance: vi.fn(),
  settlePlayerSpend: vi.fn(async () => {}),
  turnContext: vi.fn(),
  checkRateLimit: vi.fn(async () => ({ allowed: true })),
}));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForPlayer: m.isCoachHelmEnabledForPlayer }));
vi.mock('../player-context', () => ({ resolvePlayerChatContext: m.resolvePlayerChatContext }));
vi.mock('../player-allowance', () => ({ reservePlayerAllowance: m.reservePlayerAllowance, settlePlayerSpend: m.settlePlayerSpend }));
vi.mock('../context/screen-context', () => ({ turnContext: m.turnContext }));
vi.mock('@/lib/auth/rate-limit', () => ({ checkRateLimit: m.checkRateLimit, RATE_LIMITS: { API_GENERAL: {}, COACHHELM_CHAT: {} } }));
vi.mock('../registry', () => ({ toolsFor: vi.fn(() => []) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('../instructions', () => ({ instructionBlocks: vi.fn(() => ({ policy: '', team: '' })) }));

import { CoachContextError, resolveCoachChatContext } from '../context';
import { runPlayerTurn } from '../player-turn';

const sb = {} as never;
const signal = new AbortController().signal;

describe('the player turn’s gates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.resolvePlayerChatContext.mockResolvedValue({ player_id: 'me', team_id: 't', team_name: 'Team', timezone: 'UTC', roster: [{ id: 'me', name: 'Me' }] });
  });

  it('CoachHelm off for the team answers nothing: 403, before the allowance is read or a model is called', async () => {
    m.isCoachHelmEnabledForPlayer.mockResolvedValue({ effectivelyEnabled: false });
    m.reservePlayerAllowance.mockResolvedValue(null);
    const res = await runPlayerTurn(sb, { text: 'How am I putting?', clientTurnId: 't1', arrivedAt: Date.now() }, signal, () => ({}));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'CoachHelm is off for your team.', kind: 'off' });
    expect(m.isCoachHelmEnabledForPlayer).toHaveBeenCalledWith('me');
    expect(m.reservePlayerAllowance).not.toHaveBeenCalled();
  });

  it('a week with nothing left answers "out" and calls no model; an unreadable allowance keeps Ask off', async () => {
    m.isCoachHelmEnabledForPlayer.mockResolvedValue({ effectivelyEnabled: true });
    m.reservePlayerAllowance.mockResolvedValue({ allowed: false, bucket: 'out', reserved_micros: 0, week: '2026-11-09' });
    const out = await runPlayerTurn(sb, { text: 'How am I putting?', clientTurnId: 't1', arrivedAt: Date.now() }, signal, () => ({}));
    expect(out.status).toBe(200);
    expect(await out.text()).toContain('"state":"out"');
    m.reservePlayerAllowance.mockResolvedValue(null);
    const off = await runPlayerTurn(sb, { text: 'How am I putting?', clientTurnId: 't2', arrivedAt: Date.now() }, signal, () => ({}));
    expect(off.status).toBe(403);
    expect(await off.json()).toMatchObject({ kind: 'off' });
  });

  it('a claim that took the week’s last dollars still runs the turn, and its claim is settled', async () => {
    m.isCoachHelmEnabledForPlayer.mockResolvedValue({ effectivelyEnabled: true });
    // used + estimate = cap: the claim was made (allowed) though the meter after it reads out.
    m.reservePlayerAllowance.mockResolvedValue({ allowed: true, bucket: 'out', reserved_micros: 100_000, week: '2026-11-09' });
    // The turn gets past the gate and fails to start: the whole claim must go back.
    m.turnContext.mockRejectedValue(new Error('screen context down'));
    const res = await runPlayerTurn(sb, { text: 'How am I putting?', clientTurnId: 't1', arrivedAt: Date.now() }, signal, () => ({}));
    expect(m.turnContext).toHaveBeenCalled();
    expect(res.status).toBe(500);
    expect(m.settlePlayerSpend).toHaveBeenCalledWith(expect.objectContaining({ reserved_micros: 100_000, usd: 0, week: '2026-11-09' }));
  });

  it('someone who is not a player stays denied', async () => {
    m.resolvePlayerChatContext.mockRejectedValue(new CoachContextError('This surface is for players', 403));
    const res = await runPlayerTurn(sb, { text: 'How am I putting?', clientTurnId: 't1', arrivedAt: Date.now() }, signal, () => ({}));
    expect(res.status).toBe(403);
    expect(m.isCoachHelmEnabledForPlayer).not.toHaveBeenCalled();
  });
});

describe('the coach context says why it denied', () => {
  const client = (coach: { data: unknown; error: unknown }) =>
    ({
      auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => coach }) }) }),
    }) as never;

  it('only a read that found no coach row is "not a coach"', async () => {
    await expect(resolveCoachChatContext(client({ data: null, error: null }))).rejects.toMatchObject({ status: 403, reason: 'not_a_coach' });
  });

  it('a failed read is not a denial: a coach is never sent to the player branch by a database error', async () => {
    const err = await resolveCoachChatContext(client({ data: null, error: { message: 'timeout' } })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(CoachContextError);
  });
});
