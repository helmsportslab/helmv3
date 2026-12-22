/**
 * Which earlier turns of a chat may be sent to the model again once a player has said no to AI. A stored turn holds what was read when
 * it ran, so it goes only when everyone left out now was already left out then.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { TURN_LEFT_OUT_PART } from '../protocol';
import { leftOutNow, replayable, type LoadedConversation, type TurnRow } from '../store';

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
