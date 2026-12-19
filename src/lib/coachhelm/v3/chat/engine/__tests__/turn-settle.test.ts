import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined), logServerEvent: vi.fn(async () => undefined) }));

import { asTools, fakeModel, newToolLog, readEvents, readTool, text, toolUse } from '@/app/api/coachhelm/v3/chat/stream/__tests__/helpers';
import { chatTurnResponse, type TurnDeps, type TurnSummary } from '../turn';
import { profileFor } from '../model';

/**
 * The turn's claim on the budget is settled by `onFinished` (audit review 2026-12-02). It must run exactly once on every ending, and a turn
 * that crashes still reports what it had spent.
 */

const who = { coach_id: 'coach-1', user_id: 'user-1', team_id: 'team-1', team_name: 'Team', timezone: 'America/New_York', roster: [] };

function deps(over: Partial<TurnDeps> & { summaries: TurnSummary[] }): TurnDeps {
  const { summaries, ...rest } = over;
  return {
    model: () => fakeModel([{ content: [text('Fine.')] }]),
    tools: [],
    system: { stable: 'POLICY', team: 'TEAM' },
    toolContext: { sb: {} as never, who: who as never, conversationId: 'c', surface: 'ask', loaders: {} },
    tasks: null,
    maxSteps: 4,
    profile: profileFor('ask'),
    requestSignal: undefined,
    store: null,
    clientTurnId: 't1',
    describeError: () => ({ message: 'Something went wrong.', action: 'retry' }),
    onFinished: (summary) => {
      summaries.push(summary);
    },
    ...rest,
  };
}

describe('onFinished runs exactly once, whichever way the turn ends', () => {
  it('a normal answer: once', async () => {
    const summaries: TurnSummary[] = [];
    const res = chatTurnResponse(deps({ summaries }), { kind: 'message', text: 'Hi' });
    await readEvents(res);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]!.status).toBe('complete');
  });

  it('a crash before the model is called: once, as failed, with no spend', async () => {
    const summaries: TurnSummary[] = [];
    // The model cannot be made (a missing key), and wording that fault throws: a crash outside the loop, with nothing spent.
    const crashing = deps({
      summaries,
      model: () => {
        throw new Error('no key');
      },
      describeError: () => {
        throw new Error('describeError exploded');
      },
    });
    const events = await readEvents(chatTurnResponse(crashing, { kind: 'message', text: 'Hi' }));
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'failed' });
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ status: 'failed', stop: 'error' });
    expect(summaries[0]!.usage.calls).toHaveLength(0);
  });

  it('the coach going away mid-answer: once, stopped, and the claim is given back (no call finished, so no spend)', async () => {
    const summaries: TurnSummary[] = [];
    const gone = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const res = chatTurnResponse(deps({ summaries, requestSignal: gone.signal, model: () => fakeModel([{ content: [text('Partial answer')], gate }]) }), { kind: 'message', text: 'Hi' });
    const reading = readEvents(res);
    gone.abort();
    release();
    await reading;
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ status: 'stopped', stop: 'aborted' });
    expect(summaries[0]!.usage.calls).toHaveLength(0);
  });

  it('a crash after a model call: once, as failed, carrying the usage counted so far', async () => {
    const summaries: TurnSummary[] = [];
    const log = newToolLog();
    const model = fakeModel([{ content: [toolUse('tu_1', 'get_team_stats', {})], stop_reason: 'tool_use' }, { content: [text('never')], reject: new Error('api down') }]);
    // After one call has been made and counted, the second call's error reaches `describeError`, which throws: a crash outside the loop.
    const res = chatTurnResponse(
      deps({
        summaries,
        model: () => model,
        tools: asTools(readTool('get_team_stats', log, 74.2)),
        describeError: () => {
          throw new Error('describeError exploded');
        },
      }),
      { kind: 'message', text: 'Hi' },
    );
    await readEvents(res);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ status: 'failed' });
    expect(summaries[0]!.usage.calls).toHaveLength(1);
  });
});
