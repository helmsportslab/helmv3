import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { inStoredOrder } from '../key-order';
import { buildModelRequest, type ModelMessage } from '../model';

/** What the database gives back for a value: the same data, in Postgres's own key order. */
const asLoaded = <T>(value: T): T => JSON.parse(JSON.stringify(inStoredOrder(value))) as T;
const sent = (messages: ModelMessage[]) => buildModelRequest({ tools: [], system: { stable: 'POLICY', team: 'TEAM' }, messages }).messages.map((m) => JSON.stringify(m));

describe('the conversation, in the key order the database keeps it in', () => {
  it('is Postgres’s order: shorter keys first, then by their bytes, at every depth', () => {
    // Copied from `select ($$…$$::jsonb)::text` on staging, 22 Dec 2026, spaces after the marks removed.
    const written = { window: 'last10', round_type: null, from: null, to: null, rank_by: 'putts_per_round', putting: true, by: [{ field: 'player', cuts: null }], Zed: 1, zed: 2, é: 3, ab: 4, aé: 5, abc: 6 };
    const postgres = '{"ab":4,"by":[{"cuts":null,"field":"player"}],"to":null,"é":3,"Zed":1,"abc":6,"aé":5,"zed":2,"from":null,"window":"last10","putting":true,"rank_by":"putts_per_round","round_type":null}';
    expect(JSON.stringify(inStoredOrder(written))).toBe(postgres);
    expect(inStoredOrder(written)).toEqual(written);
  });

  it('what one question sends is byte for byte what the next one starts with', () => {
    const during: ModelMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'How is the team putting?' }] },
      { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: 'toolu_1', name: 'get_team_stats', input: { window: 'last10', round_type: null, from: null, to: null } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '[e1] 32.6 putts a round.', is_error: false }] },
    ];
    const next: ModelMessage[] = [...asLoaded(during), { role: 'assistant', content: [{ type: 'text', text: '32.6 a round.' }] }, { role: 'user', content: 'And last season?' }];
    // The reordering is real here: without it the two differ from the first message on.
    expect(JSON.stringify(asLoaded(during)[1])).not.toBe(JSON.stringify(during[1]));
    expect(sent(next).slice(0, 3)).toEqual(sent(during));
  });

  it('leaves the order of lists, and every value, alone', () => {
    const message: ModelMessage = { role: 'assistant', content: [{ type: 'text', text: 'b then a' }, { type: 'tool_use', id: 'x', name: 'n', input: { list: ['b', 'a'], nested: { z: [{ y: 1, x: 2 }] } } }] };
    expect(inStoredOrder(message)).toEqual(message);
    expect((inStoredOrder(message).content as Array<{ type: string }>).map((b) => b.type)).toEqual(['text', 'tool_use']);
  });
});
