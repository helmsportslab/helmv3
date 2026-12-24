import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { fakeDb, type FakeDb } from '@/app/api/coachhelm/v3/chat/stream/__tests__/helpers';
import { retryBegan, stillAnswering, stopAskedAt, wasStopped, ANSWERING_WINDOW_MS, type ChatUIPart } from '../protocol';
import { loadTurn, markRetried, markStopped, stopWasAsked } from '../store';
import { inTurnOrder } from '../../turn-order';

/** What is written on a stored question or answer besides its words: Stop was pressed, it is being asked again, it was stopped. */

const TABLE = 'golf_coachhelm_chat_messages';
let db: FakeDb;
const sb = () => db.client as never;
const row = (over: Record<string, unknown>) => ({ id: 'm', conversation_id: 'c1', role: 'user', content: 'Team?', created_at: '2026-12-22T12:00:00.000Z', client_turn_id: 't1', status: null, ui_parts: null, ...over });
const parts = (id: string) => (db.tables[TABLE]!.find((r) => r.id === id)!.ui_parts ?? []) as ChatUIPart[];
const turn = async (key = 't1') => loadTurn(sb(), 'c1', key);

beforeEach(() => {
  db = fakeDb();
});

describe('Stop, left on the question for the process that is writing its answer', () => {
  const source = { type: 'data-ask-source', id: 'source', data: { from: 'suggestion' } };
  const asked = (since: number) => stopWasAsked(sb(), { conversationId: 'c1', clientTurnId: 't1', since });

  it('is found by the try it was pressed on, and not by a later one', async () => {
    db.tables[TABLE] = [row({ id: 'q', ui_parts: [source] })];
    const before = Date.now();
    expect(await asked(before)).toBe(false);
    expect(await markStopped(sb(), (await turn())[0]!)).toBe(true);
    expect(await asked(before)).toBe(true);
    expect(await asked(Date.now() + 1)).toBe(false);
    // What else is on the row stays, and a second press does not add a second mark.
    await markStopped(sb(), (await turn())[0]!);
    expect(parts('q').map((p) => p.type)).toEqual(['data-ask-source', 'data-turn-stop']);
  });

  it('a question that cannot be read is not a Stop', async () => {
    const down = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'down' } }) }) }) }) }) }) } as never;
    expect(await stopWasAsked(down, { conversationId: 'c1', clientTurnId: 't1', since: 0 })).toBe(false);
  });

  it('a mark that says nothing we can read is no mark', () => {
    expect(stopAskedAt(null)).toBeNull();
    expect(stopAskedAt([{ type: 'data-turn-stop', id: 's', data: { at: 'now' } } as never])).toBeNull();
    expect(stopAskedAt([{ type: 'data-turn-stop', id: 's', data: { at: 5 } } as never])).toBe(5);
  });
});

describe('a failed answer whose question is being asked again', () => {
  it('says since when, once, and keeps what it held', async () => {
    db.tables[TABLE] = [row({ id: 'q' }), row({ id: 'a', role: 'assistant', status: 'failed', ui_parts: [{ type: 'data-turn-incomplete', id: 'v', data: { note: 'n', kind: 'model' } }] })];
    const answer = (await turn()).find((r) => r.role === 'assistant')!;
    expect(retryBegan(answer.ui_parts)).toBeNull();
    await markRetried(sb(), answer);
    await markRetried(sb(), (await turn()).find((r) => r.role === 'assistant')!);
    expect(parts('a').map((p) => p.type)).toEqual(['data-turn-incomplete', 'data-turn-retry']);
    expect(stillAnswering(retryBegan(parts('a')))).toBe(true);
  });

  it('is taken to be over once no function could still be writing it', () => {
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
    expect(stillAnswering(ago(ANSWERING_WINDOW_MS - 1_000))).toBe(true);
    expect(stillAnswering(ago(ANSWERING_WINDOW_MS + 1_000))).toBe(false);
    expect(stillAnswering(null)).toBe(false);
    expect(stillAnswering('not a time')).toBe(false);
  });
});

describe('an answer the person stopped', () => {
  const meta = { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-12-22T12:00:00.000Z', duration_ms: 900, reads: 0 } } as never;
  const ended = (data: Record<string, unknown>) => ({ type: 'data-turn-incomplete', id: 'v', data }) as never;

  it('is told from one that failed, and from one the previous stack cut off', () => {
    expect(wasStopped([meta, ended({ note: 'Stopped before it finished.' })])).toBe(true);
    expect(wasStopped([meta, ended({ note: 'It broke.', kind: 'model' })])).toBe(false);
    // Rows from before this engine have a note and no meta: their half answers were never vouched for.
    expect(wasStopped([ended({ note: 'The answer stopped before it finished.' })])).toBe(false);
    expect(wasStopped([meta])).toBe(false);
    expect(wasStopped(null)).toBe(false);
  });
});

describe('the order a conversation is read in', () => {
  const q = (id: string) => ({ id: `q-${id}`, role: 'user', client_turn_id: id });
  const a = (id: string) => ({ id: `a-${id}`, role: 'assistant', client_turn_id: id });
  const ids = (rows: Array<{ id: string; role: string; client_turn_id: string | null }>) => inTurnOrder(rows).map((r) => r.id);

  it('puts each answer after its own question, however late it was stored', () => {
    // Asked 1, left it half written, asked 2: the second answer was stored first.
    expect(ids([q('1'), q('2'), a('2'), a('1')])).toEqual(['q-1', 'a-1', 'q-2', 'a-2']);
    expect(ids([q('1'), a('1'), q('2'), a('2')])).toEqual(['q-1', 'a-1', 'q-2', 'a-2']);
  });

  it('leaves alone what names no turn, and an answer whose question was not read', () => {
    const old = [{ id: 'q', role: 'user', client_turn_id: null }, { id: 'tool', role: 'tool', client_turn_id: null }, { id: 'a', role: 'assistant', client_turn_id: null }];
    expect(ids([...old, a('0'), q('1')])).toEqual(['q', 'tool', 'a', 'a-0', 'q-1']);
  });
});
