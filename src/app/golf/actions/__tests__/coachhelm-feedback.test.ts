/**
 * rateAnswer: thumbs on an Ask answer. Who may rate what, the row it writes (with the session client, never the service
 * role), taking a rating back, and the held table not being there yet. Synthetic ids only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REASONS_FOR, reasonFits } from '@/lib/coachhelm/v3/chat/feedback';

const MESSAGE = '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a6b';

type Result = { data: unknown; error: { code?: string; message: string } | null };

const state = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  coach: null as { id: string } | null,
  player: null as { id: string } | null,
  message: null as Record<string, unknown> | null,
  write: { data: null, error: null } as { data: unknown; error: { code?: string; message: string } | null },
  writes: [] as Array<{ table: string; op: string; payload?: unknown; filters: Record<string, unknown>; options?: unknown }>,
  logServerError: vi.fn(async (..._args: unknown[]) => undefined),
  logServerEvent: vi.fn(async (..._args: unknown[]) => undefined),
  adminUsed: vi.fn(),
  report: { data: 'report-1', error: null } as { data: unknown; error: { code?: string; message: string } | null },
  rpc: vi.fn(),
  alert: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('next/server', () => ({ after: (run: () => unknown) => void run() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/golf/report-alert', () => ({ alertOpsOfReport: state.alert }));

vi.mock('@/lib/admin/observed-action', () => ({
  withAdminObserved: (_name: string, _meta: unknown, fn: (...args: unknown[]) => unknown) => fn,
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: state.logServerError, logServerEvent: state.logServerEvent }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: state.adminUsed }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user }, error: null }) },
    rpc: async (name: string, args: unknown) => {
      state.rpc(name, args);
      return state.report;
    },
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      let op = 'select';
      let payload: unknown;
      let options: unknown;
      const result = (): Result => {
        if (op !== 'select') {
          state.writes.push({ table, op, payload, filters: { ...filters }, options });
          return state.write;
        }
        if (table === 'golf_coaches') return { data: state.coach, error: null };
        if (table === 'golf_players') return { data: state.player, error: null };
        if (table === 'golf_coachhelm_chat_messages') return { data: state.message && state.message.id === filters.id ? state.message : null, error: null };
        return { data: null, error: null };
      };
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return builder;
        },
        maybeSingle: async () => result(),
        upsert: (values: unknown, opts: unknown) => {
          op = 'upsert';
          payload = values;
          options = opts;
          return builder;
        },
        delete: () => {
          op = 'delete';
          return builder;
        },
        then: (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject),
      };
      return builder;
    },
  }),
}));

import { rateAnswer } from '../coachhelm-feedback';

beforeEach(() => {
  state.user = { id: 'user-1' };
  state.coach = { id: 'coach-1' };
  state.player = null;
  state.message = { id: MESSAGE, conversation_id: 'conv-1', role: 'assistant' };
  state.write = { data: null, error: null };
  state.writes = [];
  state.logServerError.mockClear();
  state.logServerEvent.mockClear();
  state.adminUsed.mockClear();
  state.report = { data: 'report-1', error: null };
  state.rpc.mockClear();
  state.alert.mockClear();
});

describe('the reasons', () => {
  it('great goes with up, every other reason with down, and no reason fits either', () => {
    expect(REASONS_FOR.up).toEqual(['great']);
    expect(REASONS_FOR.down).toEqual(['wrong_numbers', 'didnt_answer', 'too_long', 'chart_unclear', 'harmful']);
    expect(reasonFits('up', 'harmful')).toBe(false);
    expect(reasonFits('up', 'great')).toBe(true);
    expect(reasonFits('up', 'too_long')).toBe(false);
    expect(reasonFits('down', 'great')).toBe(false);
    expect(reasonFits('down', null)).toBe(true);
  });
});

describe('rateAnswer', () => {
  it('a coach rates an answer in their own conversation: one upsert per rater and message, with the session client', async () => {
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'too_long' })).toBe('saved');
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({
      table: 'golf_coachhelm_chat_feedback',
      op: 'upsert',
      payload: { rater_user_id: 'user-1', message_id: MESSAGE, coach_id: 'coach-1', player_id: null, conversation_id: 'conv-1', rating: 'down', reason: 'too_long' },
      options: { onConflict: 'rater_user_id,message_id' },
    });
    expect(state.adminUsed).not.toHaveBeenCalled();
  });

  it('taking a rating back deletes the rater’s own row only', async () => {
    expect(await rateAnswer({ messageId: MESSAGE, rating: null, reason: null })).toBe('saved');
    expect(state.writes[0]).toMatchObject({ op: 'delete', filters: { rater_user_id: 'user-1', message_id: MESSAGE } });
  });

  it('a coach cannot rate a message they cannot see, or a question', async () => {
    state.message = null;
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'up', reason: null })).toBe('failed');
    state.message = { id: MESSAGE, conversation_id: 'conv-1', role: 'user' };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'up', reason: null })).toBe('failed');
    expect(state.writes).toHaveLength(0);
  });

  it('a player rates as themselves, with no conversation', async () => {
    state.coach = null;
    state.player = { id: 'player-1' };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'up', reason: 'great' })).toBe('saved');
    expect(state.writes[0]!.payload).toMatchObject({ coach_id: null, player_id: 'player-1', conversation_id: null, rating: 'up', reason: 'great' });
  });

  it('refuses what is not a rating: a bad id, an unknown reason, a reason that does not fit, no one signed in', async () => {
    expect(await rateAnswer({ messageId: 'pending-1', rating: 'up', reason: null })).toBe('failed');
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'meh' as never, reason: null })).toBe('failed');
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'nope' as never })).toBe('failed');
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'great' })).toBe('failed');
    state.user = null;
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'up', reason: null })).toBe('failed');
    expect(state.writes).toHaveLength(0);
  });

  it('before the held migration: unavailable, one info line with the rating and reason and no id, no error', async () => {
    state.write = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.golf_coachhelm_chat_feedback' in the schema cache" } };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'wrong_numbers' })).toBe('unavailable');
    expect(state.logServerError).not.toHaveBeenCalled();
    expect(state.logServerEvent).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(state.logServerEvent.mock.calls[0]);
    expect(logged).toContain('wrong_numbers');
    expect(logged).not.toContain(MESSAGE);
    expect(logged).not.toContain('user-1');
    expect(logged).not.toContain('conv-1');
  });

  it('any other write error is failed and logged as a warning', async () => {
    state.write = { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'up', reason: null })).toBe('failed');
    expect(state.logServerError).toHaveBeenCalledTimes(1);
    expect(state.logServerError.mock.calls[0]![2]).toBe('warning');
  });
});

describe('an offensive or harmful answer', () => {
  it('saves the rating as a plain thumbs down and files one report where message reports go', async () => {
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'harmful', answer: 'the words on screen' })).toBe('reported');
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith('golf_report_coachhelm_answer', { p_message_id: MESSAGE, p_answer: 'the words on screen' });
    expect(state.writes).toHaveLength(1);
    // The table's check lists no such reason, so the rating is kept without one.
    expect(state.writes[0]).toMatchObject({ table: 'golf_coachhelm_chat_feedback', op: 'upsert', payload: { rating: 'down', reason: null } });
    expect(state.alert).toHaveBeenCalledTimes(1);
    expect(state.alert).toHaveBeenCalledWith({ reportId: 'report-1', reason: 'offensive or harmful', what: 'answer' });
  });

  it('no other rating files a report', async () => {
    await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'wrong_numbers' });
    await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: null });
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.alert).not.toHaveBeenCalled();
  });

  it('a player’s report carries the words on their screen, cut to what the table keeps', async () => {
    state.coach = null;
    state.player = { id: 'player-1' };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'harmful', answer: 'x'.repeat(7000) })).toBe('reported');
    expect((state.rpc.mock.calls[0]![1] as { p_answer: string }).p_answer).toHaveLength(6000);
  });

  it.each([
    ['before the held migration', { code: 'PGRST202', message: 'Could not find the function public.golf_report_coachhelm_answer' }],
    ['past the hourly cap', { code: '54000', message: 'Too many reports in the last hour' }],
  ])('%s: the thumbs down is kept, no one is alerted, and the person is told it was not sent', async (_when, error) => {
    state.report = { data: null, error };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'harmful' })).toBe('unreported');
    expect(state.writes[0]).toMatchObject({ payload: { rating: 'down', reason: null } });
    expect(state.alert).not.toHaveBeenCalled();
    expect(state.logServerError).toHaveBeenCalledTimes(1);
  });

  it('a report that was sent still counts when the rating could not be kept', async () => {
    state.write = { data: null, error: { code: '42501', message: 'refused' } };
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'harmful' })).toBe('reported');
  });

  it('an answer that is not theirs files nothing', async () => {
    state.message = null;
    expect(await rateAnswer({ messageId: MESSAGE, rating: 'down', reason: 'harmful' })).toBe('failed');
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
