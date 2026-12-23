/**
 * @vitest-environment node
 *
 * P003 invite by email (QUEUE doc-60). emailPlayerInvites mails the team's join link and code to addresses a coach
 * names. The checks: it is the coach's own team (never one the client names), it validates what arrives, it stops when
 * email is paused or the coach has sent a lot, it needs a team code, and it never says whether an address has an account.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  coach: { id: 'coach-1', organization_id: 'org-1', full_name: 'Coach Dana' } as Record<string, unknown> | null,
  teamId: 'team-1' as string | null,
  team: { name: 'Demo University Golf', join_code: 'K7MQ2XPA' } as { name: string | null; join_code: string | null } | null,
  canEmail: true,
  gate: { allowed: true } as { allowed: true } | { allowed: false; error: string },
  send: { status: 'done', sent: 2, failed: [] as string[] } as { status: string; sent?: number; failed?: string[] },
  readError: null as { table: string } | null,
  own: { data: new Map() as Map<string, { email: string | null }>, error: null as { message: string } | null },
  keepError: null as { code: string; message: string } | null,
  kept: [] as Array<Record<string, unknown>>,
  removed: [] as unknown[][],
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: (table: string) => ({
      upsert: async (rows: Array<Record<string, unknown>>) => {
        if (!state.keepError) state.kept.push(...rows);
        return { error: state.keepError };
      },
      delete: () => {
        const filters: unknown[] = [];
        const c = {
          eq: (col: string, v: unknown) => (filters.push([col, v]), c),
          in: (col: string, v: unknown) => (filters.push([col, v]), c),
          then: (ok: (v: unknown) => unknown) => {
            state.removed.push(filters);
            return Promise.resolve({ error: state.keepError }).then(ok);
          },
        };
        return c;
      },
      select: () => ({
        eq: () => ({
          in: async () => ({ data: [{ player_id: 'p-1' }], error: null }),
          maybeSingle: async () =>
            state.readError?.table === table
              ? { data: null, error: new Error('connection reset') }
              : { data: table === 'golf_coaches' ? state.coach : state.team, error: null },
        }),
      }),
    }),
  })),
}));
vi.mock('../golf-action-shared', () => ({ getCoachTeamId: vi.fn(async () => state.teamId) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
const logger = vi.hoisted(() => ({ logServerError: vi.fn(async (..._a: unknown[]) => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('@/lib/server-error-logger', () => logger);
vi.mock('@/lib/golf/player-private-fields', () => ({ readPlayerPrivateFields: vi.fn(async () => state.own) }));
const limit = vi.hoisted(() => ({ gateUserAction: vi.fn() }));
vi.mock('@/lib/auth/action-rate-limit', () => limit);
const mail = vi.hoisted(() => ({ canEmailPlayerInvites: vi.fn(), sendGolfPlayerInviteEmails: vi.fn() }));
vi.mock('@/lib/golf/player-invite-email', () => mail);

import { emailPlayerInvites, removePlayerInvite } from '../team-management';

beforeEach(() => {
  state.user = { id: 'user-1' };
  state.coach = { id: 'coach-1', organization_id: 'org-1', full_name: 'Coach Dana' };
  state.teamId = 'team-1';
  state.team = { name: 'Demo University Golf', join_code: 'K7MQ2XPA' };
  state.canEmail = true;
  state.gate = { allowed: true };
  state.send = { status: 'done', sent: 2, failed: [] };
  state.readError = null;
  state.own = { data: new Map(), error: null };
  state.keepError = null;
  state.kept = [];
  state.removed = [];
  logger.logServerError.mockClear();
  mail.canEmailPlayerInvites.mockImplementation(() => state.canEmail);
  mail.sendGolfPlayerInviteEmails.mockReset();
  mail.sendGolfPlayerInviteEmails.mockImplementation(async () => state.send);
  limit.gateUserAction.mockReset();
  limit.gateUserAction.mockImplementation(async () => state.gate);
});

describe('emailPlayerInvites', () => {
  it('sends to the coach’s own team with its code, and reports the count', async () => {
    expect(await emailPlayerInvites(['Eli@X.edu', 'mia@x.edu', 'eli@x.edu'])).toEqual({ success: true, data: { sent: 2, failed: [] } });
    expect(mail.sendGolfPlayerInviteEmails).toHaveBeenCalledWith({
      emails: ['eli@x.edu', 'mia@x.edu'],
      coachName: 'Coach Dana',
      teamId: 'team-1',
      teamName: 'Demo University Golf',
      joinCode: 'K7MQ2XPA',
    });
  });

  it('returns the addresses that did not send so the sheet can keep them', async () => {
    state.send = { status: 'done', sent: 1, failed: ['mia@x.edu'] };
    expect(await emailPlayerInvites(['eli@x.edu', 'mia@x.edu'])).toEqual({ success: true, data: { sent: 1, failed: ['mia@x.edu'] } });
  });

  it('refuses nothing, too many, and an address that is not one, before anything else', async () => {
    for (const bad of [[], Array.from({ length: 11 }, (_, i) => `p${i}@x.edu`), ['eli@x.edu', 'nope'], ['eli@x.edu', 'a'.repeat(400)]]) {
      const r = await emailPlayerInvites(bad);
      expect(r).toMatchObject({ success: false, code: 'invalid_emails' });
    }
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
    expect(limit.gateUserAction).not.toHaveBeenCalled();
  });

  it('needs a signed-in coach with a team', async () => {
    state.user = null;
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false });
    state.user = { id: 'user-1' };
    state.coach = null;
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, error: 'Coach profile not found' });
    state.coach = { id: 'coach-1', organization_id: 'org-1', full_name: null };
    state.teamId = null;
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, error: 'Coach not assigned to a team' });
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
  });

  it('does not read a failed lookup as a missing coach or code', async () => {
    for (const table of ['golf_coaches', 'golf_teams']) {
      state.readError = { table };
      const result = await emailPlayerInvites(['eli@x.edu']);
      expect(result).toMatchObject({ success: false });
      expect(result).not.toMatchObject({ error: 'Coach profile not found' });
      expect(result).not.toMatchObject({ code: 'no_code' });
    }
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
  });

  it('says email is off, and sends nothing, when the owner’s switch or the transport is off', async () => {
    state.canEmail = false;
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, code: 'email_off' });
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
    expect(limit.gateUserAction).not.toHaveBeenCalled();
  });

  it('says email is off when the send itself was paused or unconfigured', async () => {
    state.send = { status: 'paused' };
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, code: 'email_off' });
    state.send = { status: 'unconfigured' };
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, code: 'email_off' });
  });

  it('rate-limits a coach per hour, in its own bucket', async () => {
    state.gate = { allowed: false, error: 'slow down' };
    expect(await emailPlayerInvites(['eli@x.edu'])).toEqual({ success: false, error: 'slow down', code: 'rate_limited' });
    expect(limit.gateUserAction).toHaveBeenCalledWith('golf:player-invite-email', 'user-1', { maxAttempts: 10, windowMs: 3_600_000 }, expect.any(String));
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
  });

  it('needs a team code, and does not make one', async () => {
    state.team = { name: 'Demo University Golf', join_code: null };
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, code: 'no_code' });
    state.team = { name: 'Demo University Golf', join_code: 'AB' };
    expect(await emailPlayerInvites(['eli@x.edu'])).toMatchObject({ success: false, code: 'no_code' });
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
  });
});

describe('what was sent is kept, for the waiting list (roster-23)', () => {
  it('keeps the addresses that went, under the coach’s name, and not one that failed', async () => {
    state.send = { status: 'done', sent: 1, failed: ['mia@x.edu'] };
    await emailPlayerInvites(['eli@x.edu', 'mia@x.edu']);
    expect(state.kept).toEqual([{ team_id: 'team-1', email: 'eli@x.edu', invited_by: 'user-1', sent_at: expect.any(String) }]);
  });

  it('does not mail someone already on the team, and says which address that was', async () => {
    state.own = { data: new Map([['p-1', { email: 'Eli@X.edu' }]]), error: null };
    state.send = { status: 'done', sent: 1, failed: [] };
    expect(await emailPlayerInvites(['eli@x.edu', 'mia@x.edu'])).toEqual({ success: true, data: { sent: 1, failed: [], already: ['eli@x.edu'] } });
    expect(mail.sendGolfPlayerInviteEmails).toHaveBeenCalledWith(expect.objectContaining({ emails: ['mia@x.edu'] }));
    expect(state.removed).toEqual([[['team_id', 'team-1'], ['email', ['eli@x.edu']]]]);
    mail.sendGolfPlayerInviteEmails.mockClear();
    expect(await emailPlayerInvites(['eli@x.edu'])).toEqual({ success: true, data: { sent: 0, failed: [], already: ['eli@x.edu'] } });
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
  });

  it('a list that can’t be kept never makes a sent invite a failure, is quiet before the table exists, and never logs an address', async () => {
    state.keepError = { code: 'PGRST205', message: 'missing' };
    expect(await emailPlayerInvites(['eli@x.edu', 'mia@x.edu'])).toMatchObject({ success: true, data: { sent: 2 } });
    expect(logger.logServerError).not.toHaveBeenCalled();
    state.keepError = { code: '57014', message: 'timeout' };
    expect(await emailPlayerInvites(['eli@x.edu', 'mia@x.edu'])).toMatchObject({ success: true, data: { sent: 2 } });
    expect(logger.logServerError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.logServerError.mock.calls)).not.toContain('x.edu');
  });

  it('still sends when the team’s own addresses can’t be read', async () => {
    state.own = { data: new Map(), error: { message: 'timeout' } };
    expect(await emailPlayerInvites(['eli@x.edu', 'mia@x.edu'])).toEqual({ success: true, data: { sent: 2, failed: [] } });
  });
});

describe('removePlayerInvite', () => {
  it('removes one address from the coach’s own team, and emails nobody', async () => {
    expect(await removePlayerInvite('Eli@X.edu')).toMatchObject({ success: true });
    expect(state.removed).toEqual([[['team_id', 'team-1'], ['email', 'eli@x.edu']]]);
    expect(mail.sendGolfPlayerInviteEmails).not.toHaveBeenCalled();
  });

  it('needs a signed-in coach with a team and an address, and says when it did not remove', async () => {
    expect((await removePlayerInvite('nope')).success).toBe(false);
    state.teamId = null;
    expect((await removePlayerInvite('eli@x.edu')).success).toBe(false);
    state.coach = null;
    expect((await removePlayerInvite('eli@x.edu')).success).toBe(false);
    state.user = null;
    expect((await removePlayerInvite('eli@x.edu')).success).toBe(false);
    expect(state.removed).toEqual([]);
    state.user = { id: 'user-1' };
    state.coach = { id: 'coach-1', organization_id: 'org-1' };
    state.teamId = 'team-1';
    state.keepError = { code: '57014', message: 'timeout' };
    expect(await removePlayerInvite('eli@x.edu')).toMatchObject({ success: false, error: 'Failed to remove the invite' });
  });
});
