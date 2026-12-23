/**
 * Which earlier turns of a chat may be sent to the model again once a player has said no to AI. A stored turn holds what was read when
 * it ran, so it goes only when everyone left out now was already left out then.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { TURN_LEFT_OUT_PART, TURN_WORDS_FROM_PART } from '../protocol';
import { leftOutNow, replayable, withWithdrawnWords, type LoadedConversation, type TurnRow } from '../store';

let n = 0;
const row = (over: Partial<TurnRow>): TurnRow => ({ id: `r${++n}`, role: 'assistant', content: 'words', created_at: '2026-11-16T14:36:25Z', client_turn_id: null, status: 'complete', ui_parts: [], model_messages: null, pending_decision: null, ...over });
const turn = (id: string, ids?: string[]): TurnRow[] => [
  row({ role: 'user', client_turn_id: id }),
  row({ client_turn_id: id, ui_parts: ids ? [{ type: TURN_LEFT_OUT_PART, id: 'turn-left-out', data: { ids } }] : [] }),
];
const chat = (...rows: TurnRow[][]): LoadedConversation => ({ mode: 'columns', rows: rows.flat() });
const turnsOf = (c: LoadedConversation) => [...new Set(c.rows.map((r) => r.client_turn_id))];
const coach = (over: object = {}) => ({ coach_id: 'c', user_id: 'u', team_id: 't', team_name: 'T', timezone: 'UTC', roster: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], ...over }) as never;

describe('replayable', () => {
  it('gives the conversation back as it is when nobody is left out', () => {
    const c = chat(turn('t1'), turn('t2', ['a']));
    expect(replayable(c, [])).toBe(c);
  });

  it('keeps only turns that already left out everyone who is left out now, question and answer together', () => {
    const c = chat(turn('t1'), turn('t2', ['a']), turn('t3', ['a', 'b']));
    expect(turnsOf(replayable(c, ['a']))).toEqual(['t2', 't3']);
    expect(turnsOf(replayable(c, ['a', 'b']))).toEqual(['t3']);
  });

  it('a row that belongs to no turn, a question with no answer and a list that is not ids all go', () => {
    const odd = [row({ client_turn_id: 't4' }), row({ role: 'user', client_turn_id: 't5' }), row({})];
    odd[0]!.ui_parts = [{ type: TURN_LEFT_OUT_PART, id: 'turn-left-out', data: { ids: 'a' } }];
    expect(replayable(chat(odd), ['a']).rows).toEqual([]);
  });

  it('an earlier try of the same question does not go with the one that left them out', () => {
    const c = chat(turn('t1', ['a']));
    const failed = row({ client_turn_id: 't1', status: 'failed' });
    expect(replayable({ ...c, rows: [failed, ...c.rows] }, ['a']).rows).toEqual(c.rows);
  });

  it('nothing goes again when who is on the team could not be read', () => {
    expect(replayable(chat(turn('t1', ['a'])), null).rows).toEqual([]);
  });
});

describe('leftOutNow', () => {
  it('is the turn’s own list, and nobody for a player', () => {
    expect(leftOutNow(coach({ ai_left_out: [{ id: 'b', name: 'B' }] }), chat(turn('t1')))).toEqual(['b']);
    expect(leftOutNow(coach(), chat(turn('t1')))).toEqual([]);
    expect(leftOutNow(coach({ player_id: 'a', ai_left_out: undefined }), chat(turn('t1', ['x'])))).toEqual([]);
  });

  it('still leaves out someone who said no and has since left the team, and not a teammate who has since said yes', () => {
    expect(leftOutNow(coach(), chat(turn('t1', ['gone', 'b'])))).toEqual(['gone']);
  });

  it('is unknown when the roster could not be read: nobody’s choice was', () => {
    expect(leftOutNow(coach({ roster: [], roster_failed: true }), chat(turn('t1')))).toBeNull();
  });
});

/** A turn that read a thread holds other people's words. `from`: whose, as the turn kept it; none for a turn stored before it did. */
describe('withWithdrawnWords', () => {
  const readThread = (id: string, from?: string[], ids?: string[]): TurnRow[] => {
    const [question, answer] = turn(id, ids);
    const envelope = { summary: 's', detail: { thread_id: 'th-1', messages: [] } };
    const kept = from ? [{ type: TURN_WORDS_FROM_PART, id: 'turn-words-from', data: { ids: from } }] : [];
    return [question!, { ...answer!, ui_parts: [...(answer!.ui_parts ?? []), { type: 'data-evidence', id: 'evidence-e1', data: { tool: 'get_messages', ref: 'e1', envelope } }, ...kept] }];
  };
  const allow = (...yes: string[]) => vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, yes.includes(id)])));
  const sent = async (c: LoadedConversation, allowed: ReturnType<typeof allow>, over: object = {}) => {
    const now = await withWithdrawnWords(c, allowed);
    return turnsOf(replayable(now, leftOutNow(coach(over), now)));
  };

  it('a staff member who allowed it then and not now: the thread and what was said after it do not go again', async () => {
    const c = chat(readThread('t1', ['staff', 'pal']), turn('t2'));
    expect(await sent(c, allow('staff', 'pal'))).toEqual(['t1', 't2']);
    expect(await sent(c, allow('pal'))).toEqual([]);
  });

  it('a turn that ran without them goes again, so the chat keeps its memory from there', async () => {
    const c = chat(readThread('t1', ['staff']), turn('t2', ['staff']));
    expect(await sent(c, allow())).toEqual(['t2']);
    // And with a player left out as well, only a turn that left both out.
    expect(await sent(chat(c.rows, turn('t3', ['b', 'staff'])), allow(), { ai_left_out: [{ id: 'b', name: 'B' }] })).toEqual(['t3']);
  });

  it('a thread read stored before it kept whose words it held does not go again, and later turns do', async () => {
    const before = chat(readThread('t1'));
    const now = await withWithdrawnWords(before, allow());
    const left = leftOutNow(coach(), now)!;
    expect(replayable(now, left).rows).toEqual([]);
    expect(await sent(chat(readThread('t1'), turn('t2', left)), allow())).toEqual(['t2']);
  });

  it('someone who has allowed it again: the turns that left them out no longer keep the rest back', async () => {
    const c = chat(readThread('t1', ['staff']), turn('t2', ['staff']));
    expect(await sent(c, allow('staff'))).toEqual(['t1', 't2']);
  });

  it('a turn that had left someone out and then read their words does not go once they say no again', async () => {
    expect(await sent(chat(readThread('t1', ['staff'], ['staff'])), allow())).toEqual([]);
  });

  it('a chat whose people were never asked about sends nothing again', () => {
    const c = chat(readThread('t1', ['staff']), turn('t2'));
    expect(leftOutNow(coach(), c)).toBeNull();
  });

  it('a read of the thread list or of who has acknowledged holds nobody’s words', async () => {
    const listed = turn('t1');
    listed[1]!.ui_parts = [{ type: 'data-evidence', id: 'evidence-e1', data: { tool: 'get_messages', ref: 'e1', envelope: { detail: { threads: [] } } } }];
    const c = chat(listed);
    expect(await withWithdrawnWords(c, allow())).toBe(c);
  });

  it('a thread that could not be read holds nobody’s words, and one that held nobody else’s says so', async () => {
    const failed = turn('t1');
    failed[1]!.ui_parts = [{ type: 'data-evidence', id: 'evidence-e1', data: { tool: 'get_messages', ref: 'e1', envelope: { summary: 'Could not read that thread.', coverage: 'unavailable' } } }];
    expect(await sent(chat(failed, readThread('t2', [])), allow())).toEqual(['t1', 't2']);
  });

  it('nobody is asked about in a chat that read no thread, and it comes back as it is', async () => {
    const allowed = allow();
    const c = chat(turn('t1'), turn('t2', ['a']));
    expect(await withWithdrawnWords(c, allowed)).toBe(c);
    expect(allowed).not.toHaveBeenCalled();
  });
});
