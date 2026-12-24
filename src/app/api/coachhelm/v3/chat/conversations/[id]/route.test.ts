import { describe, it, expect, vi } from 'vitest';

// ---------------------------------------------------------------------------
// §15.2 fixture-matrix row 38 ("Chat fails validation after generating
// text") — reload-path wiring test.
//
// The generation-time mechanism lives entirely in
// `src/app/api/coachhelm/v3/chat/stream/route.ts`'s `onFinish`: an
// ungrounded (unsupported numeric claim) assistant turn is persisted with
// `status: 'failed'`, `content` = the model's text + a private
// `UNGROUNDED_NOTE` fragment, and `ui_parts` includes the
// `data-grounding-flag` part the stream writer emitted live — NOT via
// `claim-validator.ts` (that module has no caller in the chat surface; see
// this PR's doc-pointer note).
//
// This file does not re-test that write path — it proves the READ path this
// row is actually about: once such a row exists, does `GET
// conversations/[id]` (this route, real) + `listMessages` (real, from
// `persistence.ts`) hand it back to a reloading client intact, or does
// something on the reload path (the `MESSAGE_COLUMNS` select, `rowToMessage`,
// or the route's own JSON shaping) drop the status, the note, or the
// grounding-flag part? Only the Supabase client is faked; `getConversation`,
// `listMessages`, and the route's GET handler are all real code.
// ---------------------------------------------------------------------------

// Same private literal `stream/route.ts` appends to an ungrounded turn's
// text (that module doesn't export it) — copied here only so the fixture
// reads like a real persisted row, not to re-test its wording.
const UNGROUNDED_NOTE =
  "\n\n_Some figures in this answer could not be traced back to your program's data, so I've flagged it rather than presenting them as fact. Please ask again._";

const GROUNDING_FLAG_PART = {
  type: 'data-grounding-flag',
  id: 'grounding-flag',
  data: { note: UNGROUNDED_NOTE },
};

type Row = Record<string, unknown>;

/** A small in-memory Postgrest fake: select, eq, is, lt, order, limit, update and maybeSingle genuinely work on the rows. The builder is thenable
 *  for a bare `await ...limit(n)` (persistence.ts's `listMessagesPage`). */
function makeSupabase(store: Record<string, Row[]>) {
  const calls: Array<{ table: string; op: string; values?: Row }> = [];
  function builder(table: string) {
    let rows = store[table] ?? [];
    let patch: Row | null = null;
    let order: { col: string; asc: boolean } | null = null;
    let max: number | null = null;
    const matched = () => {
      let out = [...rows];
      if (order) out.sort((a, b) => (String(a[order!.col]) < String(b[order!.col]) ? -1 : 1) * (order!.asc ? 1 : -1));
      if (max !== null) out = out.slice(0, max);
      return out;
    };
    const apply = (): Row[] => {
      if (!patch) return matched();
      for (const r of rows) Object.assign(r, patch);
      if (rows.length > 0) calls.push({ table, op: 'update', values: patch });
      return rows;
    };
    const node: Record<string, unknown> = {};
    Object.assign(node, {
      select: () => node,
      update: (values: Row) => {
        patch = values;
        return node;
      },
      eq: (col: string, val: unknown) => {
        rows = rows.filter((r) => r[col] === val);
        return node;
      },
      is: (col: string, val: unknown) => {
        rows = rows.filter((r) => (r[col] ?? null) === val);
        return node;
      },
      lt: (col: string, val: string) => {
        rows = rows.filter((r) => String(r[col]) < val);
        return node;
      },
      order: (col: string, o?: { ascending?: boolean }) => {
        order = { col, asc: o?.ascending !== false };
        return node;
      },
      limit: (n: number) => {
        max = n;
        return node;
      },
      maybeSingle: async () => {
        const out = apply();
        return { data: out[0] ?? null, error: null };
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve({ data: apply(), error: null }).then(resolve, reject),
    });
    return node;
  }

  return {
    calls,
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from: (table: string) => builder(table),
  };
}

let supabaseFixture: ReturnType<typeof makeSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => supabaseFixture,
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn().mockResolvedValue(undefined),
}));

// The gate for the acting team (the same one the stream route runs) and the acting team itself.
const gate = vi.hoisted(() => ({ on: true, team: 'team-1' as string | null, calls: [] as unknown[][] }));
vi.mock('@/lib/coachhelm/core/gate', () => ({
  isCoachHelmEnabledForCoach: vi.fn(async (...args: unknown[]) => {
    gate.calls.push(args);
    return { effectivelyEnabled: gate.on };
  }),
}));
vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: vi.fn(async () => gate.team) }));

import { DELETE, GET, PATCH } from './route';

const CONV = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const patchReq = (body: unknown) => new Request('http://localhost/x', { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const conversation = (over: Record<string, unknown> = {}) => ({ id: CONV, coach_id: 'coach-1', title: 'Cole putting', pinned: false, archived_at: null, created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:10Z', ...over });
const message = (n: number) => ({ id: `m${n}`, conversation_id: CONV, role: n % 2 ? 'user' : 'assistant', content: `message ${n}`, tool_calls: null, tool_results: null, cost_usd: null, created_at: `2026-09-01T00:${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}Z`, client_turn_id: null, status: null, ui_parts: null });

describe('GET /api/coachhelm/v3/chat/conversations/[id] — §15.2 row 38 reload of a failed/ungrounded turn', () => {
  it('returns the stored failed turn with its content note and grounding-flag part intact', async () => {
    supabaseFixture = makeSupabase({
      golf_coaches: [{ id: 'coach-1', user_id: 'user-1' }],
      golf_coachhelm_chat_conversations: [
        {
          id: CONV,
          coach_id: 'coach-1',
          title: 'Test conversation',
          pinned: false,
          archived_at: null,
          created_at: '2026-09-01T00:00:00Z',
          updated_at: '2026-09-01T00:00:10Z',
        },
      ],
      golf_coachhelm_chat_messages: [
        {
          id: 'msg-user-1',
          conversation_id: CONV,
          role: 'user',
          content: 'How did the roster do on approach shots last month?',
          tool_calls: null,
          tool_results: null,
          cost_usd: null,
          created_at: '2026-09-01T00:00:01Z',
          client_turn_id: 'turn-1',
          status: null,
          ui_parts: null,
        },
        {
          id: 'msg-assistant-1',
          conversation_id: CONV,
          role: 'assistant',
          content: `The roster hit 91% of approach shots inside 150 yards.${UNGROUNDED_NOTE}`,
          tool_calls: null,
          tool_results: null,
          cost_usd: 0.004,
          created_at: '2026-09-01T00:00:05Z',
          client_turn_id: 'turn-1',
          status: 'failed',
          ui_parts: [
            { type: 'text', text: 'The roster hit 91% of approach shots inside 150 yards.' },
            GROUNDING_FLAG_PART,
          ],
        },
      ],
    });

    const response = await GET(new Request(`http://localhost/api/coachhelm/v3/chat/conversations/${CONV}`), {
      params: Promise.resolve({ id: CONV }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.conversation).toMatchObject({ id: CONV, coach_id: 'coach-1' });
    expect(body.messages).toHaveLength(2);

    const assistantTurn = body.messages.find((m: { id: string }) => m.id === 'msg-assistant-1');
    expect(assistantTurn).toBeDefined();

    // status survives the reload — the UI's "couldn't answer, Retry" bubble
    // depends on this being 'failed', never silently downgraded to null/
    // 'complete' by the read path.
    expect(assistantTurn.status).toBe('failed');

    // The UNGROUNDED_NOTE fragment is still part of the persisted content —
    // a reload must not truncate it back to the bare (unflagged) claim text.
    expect(assistantTurn.content).toContain(
      "Some figures in this answer could not be traced back to your program's data",
    );

    // The live grounding-flag part — without it, `restoreUIMessages`
    // (chat/restore.ts's REPLAYABLE set) has nothing to replay and a reload
    // silently drops the flag, making an ungrounded answer look normal again.
    expect(assistantTurn.ui_parts).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'data-grounding-flag', data: { note: UNGROUNDED_NOTE } })]),
    );
  });

  it('rejects a coach who does not own the conversation (RLS-shaped 404, not a leak)', async () => {
    supabaseFixture = makeSupabase({
      golf_coaches: [{ id: 'coach-2', user_id: 'user-1' }],
      golf_coachhelm_chat_conversations: [
        { id: CONV, coach_id: 'coach-1', title: 'Someone else’s conversation', pinned: false, archived_at: null, created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z' },
      ],
      golf_coachhelm_chat_messages: [],
    });

    const response = await GET(new Request(`http://localhost/api/coachhelm/v3/chat/conversations/${CONV}`), {
      params: Promise.resolve({ id: CONV }),
    });

    expect(response.status).toBe(404);
  });
});

describe('GET /conversations/[id]: messages are paged, newest first, and a deleted chat is gone (audit finding 2)', () => {
  const seed = (extra: Record<string, unknown> = {}) =>
    makeSupabase({ golf_coaches: [{ id: 'coach-1', user_id: 'user-1' }], golf_coachhelm_chat_conversations: [conversation(extra)], golf_coachhelm_chat_messages: Array.from({ length: 30 }, (_, i) => message(i + 1)) });

  it('returns the newest page oldest first, says there is more, and hands back the cursor for the page before it', async () => {
    supabaseFixture = seed();
    const first = await (await GET(new Request('http://localhost/x?limit=10'), params(CONV))).json();
    expect(first.messages.map((m: { id: string }) => m.id)).toEqual(Array.from({ length: 10 }, (_, i) => `m${i + 21}`));
    expect(first).toMatchObject({ has_more: true, next_before: first.messages[0].created_at });

    const older = await (await GET(new Request(`http://localhost/x?limit=10&before=${encodeURIComponent(first.next_before)}`), params(CONV))).json();
    expect(older.messages.map((m: { id: string }) => m.id)).toEqual(Array.from({ length: 10 }, (_, i) => `m${i + 11}`));
    const oldest = await (await GET(new Request(`http://localhost/x?limit=10&before=${encodeURIComponent(older.next_before)}`), params(CONV))).json();
    expect(oldest.messages).toHaveLength(10);
    expect(oldest).toMatchObject({ has_more: false, next_before: null });
  });

  it('keeps back the server’s own record of a turn: how it went, who it left out and whose messages it read', async () => {
    const parts = [
      { type: 'text', text: 'The van leaves at six.' },
      { type: 'data-turn-measure', id: 'turn-measure', data: { v: 1 } },
      { type: 'data-turn-left-out', id: 'turn-left-out', data: { ids: ['player-b'] } },
      { type: 'data-turn-words-from', id: 'turn-words-from', data: { ids: ['user-coach-2'] } },
      { type: 'data-turn-meta', id: 'turn-meta', data: { reads: 1 } },
    ];
    supabaseFixture = makeSupabase({ golf_coaches: [{ id: 'coach-1', user_id: 'user-1' }], golf_coachhelm_chat_conversations: [conversation()], golf_coachhelm_chat_messages: [{ ...message(2), ui_parts: parts }] });
    const body = await (await GET(new Request('http://localhost/x'), params(CONV))).json();
    expect(body.messages[0].ui_parts.map((p: { type: string }) => p.type)).toEqual(['text', 'data-turn-meta']);
    expect(JSON.stringify(body)).not.toMatch(/player-b|user-coach-2/);
  });

  it('is bounded by default and by its ceiling', async () => {
    supabaseFixture = seed();
    const all = await (await GET(new Request('http://localhost/x'), params(CONV))).json();
    expect(all.messages).toHaveLength(30);
    expect(all.has_more).toBe(false);
    const huge = await (await GET(new Request('http://localhost/x?limit=100000'), params(CONV))).json();
    expect(huge.messages.length).toBeLessThanOrEqual(200);
  });

  it('answers 404 for a deleted chat, for a bad id, and 400 for a bad cursor', async () => {
    supabaseFixture = seed({ archived_at: '2026-09-02T00:00:00Z' });
    expect((await GET(new Request('http://localhost/x'), params(CONV))).status).toBe(404);
    supabaseFixture = seed();
    expect((await GET(new Request('http://localhost/x'), params('not-a-uuid'))).status).toBe(404);
    expect((await GET(new Request('http://localhost/x?before=yesterday-ish'), params(CONV))).status).toBe(400);
  });
});

describe('PATCH and DELETE /conversations/[id]: rename, delete and Undo for the owning coach (audit finding 2)', () => {
  const seed = (rows = [conversation()]) => makeSupabase({ golf_coaches: [{ id: 'coach-1', user_id: 'user-1' }], golf_coachhelm_chat_conversations: rows, golf_coachhelm_chat_messages: [] });

  it('renames a chat, tidying the name', async () => {
    supabaseFixture = seed();
    const res = await PATCH(patchReq({ title: '  Cole’s putting,\n  last 10 rounds  ' }), params(CONV));
    expect(res.status).toBe(200);
    expect((await res.json()).conversation.title).toBe('Cole’s putting, last 10 rounds');
  });

  it('refuses an empty name, an over-long name, a stray field and an empty request', async () => {
    supabaseFixture = seed();
    for (const body of [{ title: '   ' }, { title: 'x'.repeat(121) }, { title: 'ok', coach_id: 'coach-2' }, {}, null, { archived: 'yes' }]) {
      expect((await PATCH(patchReq(body), params(CONV))).status, JSON.stringify(body)).toBe(400);
    }
  });

  it('deletes softly: sets archived_at, keeps the chat, and says how to Undo it', async () => {
    const sb = seed();
    supabaseFixture = sb;
    const res = await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(CONV));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, conversation_id: CONV, undo: { method: 'PATCH', url: `/api/coachhelm/v3/chat/conversations/${CONV}`, body: { archived: false } } });
    expect(typeof body.archived_at).toBe('string');
    expect(sb.calls.filter((c) => c.op === 'update')).toHaveLength(1);
  });

  it('keeps the first delete time when a chat is deleted twice, and Undo brings it back', async () => {
    supabaseFixture = seed();
    const first = await (await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(CONV))).json();
    const again = await (await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(CONV))).json();
    expect(again.archived_at).toBe(first.archived_at);
    const restored = await PATCH(patchReq({ archived: false }), params(CONV));
    expect(restored.status).toBe(200);
    expect((await restored.json()).conversation.archived_at).toBeNull();
    // And it is readable again.
    expect((await GET(new Request('http://localhost/x'), params(CONV))).status).toBe(200);
  });

  it('is 404 for another coach’s chat or one that does not exist, and changes nothing', async () => {
    const sb = seed([conversation({ id: OTHER, coach_id: 'coach-2' })]);
    supabaseFixture = sb;
    expect((await PATCH(patchReq({ title: 'mine now' }), params(OTHER))).status).toBe(404);
    expect((await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(OTHER))).status).toBe(404);
    expect((await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(CONV))).status).toBe(404);
    expect(sb.calls.filter((c) => c.op === 'update')).toHaveLength(0);
  });

  it('is 401 for a signed-out request and 403 for a user who is not a coach', async () => {
    supabaseFixture = { ...seed(), auth: { getUser: async () => ({ data: { user: null }, error: null }) } } as never;
    expect((await PATCH(patchReq({ title: 'x' }), params(CONV))).status).toBe(401);
    supabaseFixture = makeSupabase({ golf_coaches: [], golf_coachhelm_chat_conversations: [conversation()], golf_coachhelm_chat_messages: [] });
    expect((await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(CONV))).status).toBe(403);
  });
});

describe('conversations/[id] is behind the CoachHelm gate for the acting team (audit sweep 2026-12-02)', () => {
  const seeded = () =>
    makeSupabase({
      golf_coaches: [{ id: 'coach-1', user_id: 'user-1', organization_id: 'org-1' }],
      golf_coachhelm_chat_conversations: [conversation()],
      golf_coachhelm_chat_messages: [],
    });

  it('GET, PATCH and DELETE answer 403 off when the team has CoachHelm off, and read or write nothing', async () => {
    supabaseFixture = seeded();
    gate.on = false;
    gate.calls = [];
    try {
      const res = [
        await GET(new Request(`http://localhost/x/${CONV}`), params(CONV)),
        await PATCH(patchReq({ title: 'New name' }), params(CONV)),
        await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), params(CONV)),
      ];
      expect(res.map((r) => r.status)).toEqual([403, 403, 403]);
      expect((await res[0]!.json()).kind).toBe('off');
      expect(supabaseFixture.calls).toEqual([]);
      expect(gate.calls.every((c) => c[0] === 'coach-1' && c[2] === 'team-1')).toBe(true);
    } finally {
      gate.on = true;
    }
  });

  it('with the gate on the coach reaches their chat as before', async () => {
    supabaseFixture = seeded();
    const res = await GET(new Request(`http://localhost/x/${CONV}`), params(CONV));
    expect(res.status).toBe(200);
  });
});
