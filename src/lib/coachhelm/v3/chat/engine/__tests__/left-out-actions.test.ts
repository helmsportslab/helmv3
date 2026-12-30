/**
 * What the model is told about an action when a title or a place typed by a person names a player whose data CoachHelm’s AI doesn’t use:
 * that it happened, or why not in general words. The coach reads the whole sentence on the card. Synthetic people only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type FakeDb } from '@/app/api/coachhelm/v3/chat/stream/__tests__/helpers';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ getServiceRoleKey: () => 'a-secret-only-the-server-holds', createAdminClient: vi.fn() }));

import { person } from '../../__tests__/pgrst-double';
import type { ActionProposal, ActionReceipt } from '../../action-types';
import { requireReadablePlayer, type CoachChatContext } from '../../context';
import { buildHistory, type TurnRow } from '../store';
import { proposeTask, settleAbandonedTask, startConfirm, type TaskDeps } from '../tasks';
import type { TaskTool, ToolContext } from '../tool';

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const everyone: CoachChatContext = { coach_id: 'coach-1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: 'America/New_York', roster: [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz')] };
const coach: CoachChatContext = { ...everyone, ai_left_out: [{ id: MAYA, name: 'Maya Ortiz' }] };
const deps = { coachId: 'coach-1', teamId: 'team-1', timezone: 'America/New_York', defer: () => {} } as TaskDeps;

const HERS = 'Dinner is now Thu, Nov 12 at 7:00 PM at Maya’s house.';
const PLAIN = 'Dinner is now Thu, Nov 12 at 7:00 PM at Pinehurst.';

let db: FakeDb;
beforeEach(() => {
  db = fakeDb();
});
const ctxFor = (who: CoachChatContext) => ({ sb: db.client, who, conversationId: 'conv-1', surface: 'ask', loaders: {}, signal: new AbortController().signal, reads: new Map() }) as unknown as ToolContext;

const receiptOf = (over: Partial<ActionReceipt>): ActionReceipt => ({ status: 'completed', action: 'move', summary: PLAIN, created: [], notifications: [], partial_failures: [], retryable: false, ...over }) as ActionReceipt;
const tool = (over: Partial<TaskTool<unknown>>): TaskTool<unknown> =>
  ({
    name: 'move',
    kind: 'task',
    immediate: true,
    plan: async () => ({ action: 'Move', summary: 'Move it.', facts: [], affects: [], notifications: [], missing: [], idempotency_key: 'k' }) as ActionProposal,
    commit: async () => receiptOf({}),
    ...over,
  }) as unknown as TaskTool<unknown>;

/** Prepare a card, confirm it, and give back what the model is told and the receipt the coach sees. */
async function confirmed(receipt: Partial<ActionReceipt>, who = coach) {
  const t = tool({ commit: async () => receiptOf(receipt) });
  const card = await proposeTask(deps, t, ctxFor(who), {}, 'tu_1');
  if (!card.ok) throw new Error(card.message);
  const key = card.proposal.idempotency_key;
  const start = await startConfirm(deps, t, ctxFor(who), key);
  if (start.kind !== 'done') throw new Error(start.kind);
  return { ...start.outcome, key, tool: t };
}
const refusal = async (why: Error | (() => unknown), input: unknown = {}, who = coach) => {
  const plan = async () => {
    if (why instanceof Error) throw why;
    return why() as never;
  };
  const out = await proposeTask(deps, tool({ plan }), ctxFor(who), input, 'tu_1');
  return out.ok ? '' : out.message;
};

describe('a finished action that names a left-out player', () => {
  it('is done, and its words stay on the receipt', async () => {
    const out = await confirmed({ summary: HERS });
    expect(out.result).toMatch(/^Committed\. What it says is on the receipt/);
    expect(out.result).not.toContain('Maya');
    expect([out.isError, out.receipt?.summary]).toEqual([false, HERS]);
  });

  it('partly done, failed and not known say which, without the words', async () => {
    const partial = await confirmed({ status: 'partial', summary: PLAIN, partial_failures: ['Maya’s 82 was not moved'] });
    expect(partial.result).toMatch(/^Partly done\..*Not done: see the receipt\.$/);
    expect(partial.result).not.toContain('Maya');
    expect(partial.receipt?.partial_failures).toEqual(['Maya’s 82 was not moved']);
    db = fakeDb();
    expect((await confirmed({ status: 'failed', summary: HERS })).result).toMatch(/^Failed\. (?!.*Maya)/);
    db = fakeDb();
    expect((await confirmed({ status: 'failed', outcome_unknown: true, summary: HERS })).result).toMatch(/^Not known whether it went through\. (?!.*Maya).*Do not offer to do it again/);
  });

  it('asked about again, it still does not say them', async () => {
    const { key, tool: t } = await confirmed({ summary: HERS });
    const again = await startConfirm(deps, t, ctxFor(coach), key);
    expect(again.kind === 'done' && again.outcome.result).toMatch(/^Already done earlier: (?!.*Maya).*Nothing new was written\.$/);
    expect((await settleAbandonedTask(deps, ctxFor(coach), key)).result).toMatch(/^Committed\. (?!.*Maya)/);
  });

  it('part of it done, asked about again: it still says that part was not', async () => {
    const { key, tool: t } = await confirmed({ status: 'partial', summary: HERS, partial_failures: ['one reminder'] });
    const again = await startConfirm(deps, t, ctxFor(coach), key);
    expect(again.kind === 'done' && again.outcome.result).toMatch(/^Already done earlier, but only in part: (?!.*Maya)/);
  });

  it.each(['Ai Tanaka', 'Gary Player', 'Sam Coach'])('answers for %s, whose name is a word in what is said instead', async (name) => {
    const who: CoachChatContext = { ...everyone, roster: [person(MAYA, name)], ai_left_out: [{ id: MAYA, name }] };
    const { result, key } = await confirmed({ summary: `Dinner is now at ${name}’s house.` }, who);
    expect(result).toMatch(/^Committed\. What it says is on the receipt/);
    expect(result).not.toContain(name);
    expect((await settleAbandonedTask(deps, ctxFor(who), key)).result).toBe(result);
  });

  it('is told word for word when it names nobody left out, or nobody is', async () => {
    expect((await confirmed({})).result).toBe(`Committed. ${PLAIN}`);
    db = fakeDb();
    expect((await confirmed({ summary: HERS }, everyone)).result).toBe(`Committed. ${HERS}`);
  });
});

describe('a change that could not be prepared', () => {
  it('does not say a title that names a left-out player', async () => {
    const why = await refusal(new Error('The spring qualifier already picks the squad for Maya’s 82.'));
    expect(why).not.toContain('Maya');
    expect(why).toContain('the coach can make this change on its own screen');
  });

  it('about the player themselves: held back too, because a title can hold their full name', async () => {
    const asked = { player_id: MAYA };
    expect(await refusal(new Error('Maya Ortiz is not entered in Maya Ortiz’s 82.'), asked)).not.toContain('Maya');
    expect(await refusal(new Error('All 2 coach’s pick places for Maya Ortiz’s knee rehab week are taken.'), asked)).not.toContain('Maya');
  });

  it('the app’s own refusal, with nothing typed in it, still says that they have said no', async () => {
    const refused = await refusal(() => requireReadablePlayer(coach, MAYA));
    expect(refused).toBe('Maya Ortiz has said no to CoachHelm’s AI, so their rounds aren’t read here. Their figures are on their own page.');
  });

  it('is told word for word when nobody is left out', async () => {
    expect(await refusal(new Error('It feeds Maya’s 82.'), {}, everyone)).toBe('It feeds Maya’s 82.');
  });
});

describe('an earlier turn said again as text', () => {
  const part = (type: string, id: string, data: object) => ({ type, id, data });
  const row = (over: Partial<TurnRow>): TurnRow => ({ id: 'r', role: 'assistant', content: 'Here you go.', created_at: '2026-12-01T00:00:00Z', client_turn_id: 't1', status: 'complete', ui_parts: [], model_messages: null, pending_decision: null, ...over });
  const rows = [
    row({ id: 'q', role: 'user', content: 'Move the dinner to 7' }),
    row({ ui_parts: [part('data-action-receipt', 'receipt-a', receiptOf({ summary: HERS })), part('data-action-proposal', 'proposal-b', { idempotency_key: 'b', summary: HERS })] as never }),
  ];
  const said = (who: CoachChatContext) => JSON.stringify(buildHistory({ mode: 'legacy', rows }, { who }));

  it('says what became of a card without the words that name a left-out player', () => {
    expect(said(coach)).toMatch(/\[Action completed: .*\[Proposed, not confirmed: /);
    expect(said(coach)).not.toContain('Maya');
    expect(said(everyone).split('Maya’s house')).toHaveLength(3);
  });
});
