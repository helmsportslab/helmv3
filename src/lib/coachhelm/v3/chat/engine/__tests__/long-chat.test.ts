/**
 * A chat longer than one read of its saved rows. Every row is read, so a thread read long ago still has its people asked about; what the
 * model is sent again stays the newest rows, as it was.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { fakeDb, type FakeDb } from '@/app/api/coachhelm/v3/chat/stream/__tests__/helpers';
import { TURN_WORDS_FROM_PART } from '../protocol';
import { buildHistory, leftOutNow, loadConversation, replayable, withWithdrawnWords } from '../store';

const TABLE = 'golf_coachhelm_chat_messages';
let db: FakeDb;
const sb = () => db.client as never;
const at = (i: number) => new Date(Date.UTC(2026, 10, 1) + i * 1000).toISOString();
const coach = { coach_id: 'c', user_id: 'u', team_id: 't', team_name: 'T', timezone: 'UTC', roster: [{ id: 'a', name: 'A' }] } as never;

/** `turns` questions with their answers, the oldest first. The very first answer read a thread that held `mate`'s words. */
function chat(turns: number, model = true): void {
  db.tables[TABLE] = Array.from({ length: turns }, (_, i) => [
    { id: `q${i}`, conversation_id: 'c1', role: 'user', content: `Question ${i}`, created_at: at(i * 2), client_turn_id: `t${i}`, status: null, ui_parts: null },
    {
      id: `a${i}`, conversation_id: 'c1', role: 'assistant', content: `Answer ${i}`, created_at: at(i * 2 + 1), client_turn_id: `t${i}`, status: 'complete',
      ui_parts: i === 0 ? [{ type: 'data-evidence', id: 'evidence-e1', data: { tool: 'get_messages', ref: 'e1', envelope: { summary: 's', detail: { thread_id: 'th', messages: [] } } } }, { type: TURN_WORDS_FROM_PART, id: 'turn-words-from', data: { ids: ['mate'] } }] : [],
      ...(model ? { model_messages: [{ role: 'user', content: `Question ${i}` }, { role: 'assistant', content: `Answer ${i}` }], pending_decision: null } : {}),
    },
  ]).flat();
}

beforeEach(() => {
  db = fakeDb();
});

describe('a long chat', () => {
  it.each([150, 151, 320, 1200])('reads every saved row of %i turns, each once and in order', async (turns) => {
    chat(turns);
    const { rows } = await loadConversation(sb(), 'c1');
    expect(rows.map((r) => r.id)).toEqual(db.tables[TABLE]!.map((r) => r.id));
  });

  it('reads every row on a database without the model columns too', async () => {
    db = fakeDb({ modelColumns: false });
    chat(400, false);
    const loaded = await loadConversation(sb(), 'c1');
    expect(loaded.mode).toBe('legacy');
    expect(loaded.rows).toHaveLength(800);
    expect(buildHistory(loaded, { who: coach })).toHaveLength(300);
  });

  it('reads each row once when many were stored in the same instant', async () => {
    chat(700);
    for (const r of db.tables[TABLE]!) r.created_at = at(0);
    const { rows } = await loadConversation(sb(), 'c1');
    expect(new Set(rows.map((r) => r.id)).size).toBe(1400);
    expect(rows).toHaveLength(1400);
  });

  it('reads each row once when a new one is stored between two pages', async () => {
    chat(400);
    const saved = db.tables[TABLE]!.map((r) => r.id);
    const from = (db.client as { from: (t: string) => { range: (a: number, b: number) => unknown } }).from;
    let pages = 0;
    const busy = {
      from: (t: string) => {
        const builder = from(t);
        const range = builder.range.bind(builder);
        builder.range = (a, b) => {
          pages += 1;
          if (pages === 2) db.tables[TABLE]!.push({ id: 'new', conversation_id: 'c1', role: 'user', content: 'New', created_at: at(5000), client_turn_id: 'new', status: null, ui_parts: null });
          return range(a, b);
        };
        return builder;
      },
    } as never;
    const { rows } = await loadConversation(busy, 'c1');
    expect(pages).toBeGreaterThan(1);
    expect(rows.map((r) => r.id)).toEqual(saved);
  });

  it('asks again about someone whose words were read in the first turn, and sends none of the answers since when they have said no', async () => {
    chat(400);
    const asked: string[] = [];
    const now = await withWithdrawnWords(await loadConversation(sb(), 'c1'), async (ids) => {
      asked.push(...ids);
      return new Map(ids.map((id) => [id, false]));
    });
    expect(asked).toEqual(['mate']);
    expect(leftOutNow(coach, now)).toEqual(['mate']);
    expect(buildHistory(replayable(now, leftOutNow(coach, now)), { who: coach })).toEqual([]);
  });

  it('still sends the model only its newest 300 rows, whole turns, ending in the last one', async () => {
    chat(400);
    const history = buildHistory(await loadConversation(sb(), 'c1'), { who: coach });
    expect(history).toHaveLength(300);
    expect(history[0]).toEqual({ role: 'user', content: 'Question 250' });
    expect(history.at(-1)).toEqual({ role: 'assistant', content: 'Answer 399' });
  });

  it('fails when an older page cannot be read, rather than carry on without it', async () => {
    chat(400);
    const from = (db.client as { from: (t: string) => { range: (a: number, b: number) => unknown } }).from;
    const down = {
      from: (t: string) => {
        const builder = from(t);
        const range = builder.range.bind(builder);
        builder.range = (a, b) => (a === 0 ? range(a, b) : Promise.resolve({ data: null, error: { code: '57014', message: 'timed out' } }));
        return builder;
      },
    } as never;
    await expect(loadConversation(down, 'c1')).rejects.toThrow('chat history: timed out');
  });
});
