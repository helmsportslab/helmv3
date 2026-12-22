import { describe, it, expect } from 'vitest';
import { restoreUIMessages } from '@/lib/coachhelm/v3/chat/restore';
import type { ChatMessage } from '@/lib/coachhelm/v3/chat/types';

function assistantRow(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'm1',
    conversation_id: 'c1',
    role: 'assistant',
    content: 'fallback text',
    tool_calls: null,
    tool_results: null,
    cost_usd: null,
    created_at: '2026-01-01T00:00:00.000Z',
    client_turn_id: 't1',
    status: 'failed',
    ui_parts: null,
    ...overrides,
  };
}

describe('restoreUIMessages — status: complete (or legacy null), unaffected', () => {
  it('still drops a genuinely non-replayable part type', () => {
    const row = assistantRow({
      status: null,
      ui_parts: [
        { type: 'text', text: 'Reading 28 recorded rounds…' },
        { type: 'tool-progress', data: { note: 'in flight' } },
      ],
    });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts.map((p) => p.type)).not.toContain('tool-progress');
  });

  it('replays text and evidence for an accepted turn, unchanged', () => {
    const row = assistantRow({
      status: 'complete',
      ui_parts: [
        { type: 'text', text: 'His make rate is 71%.' },
        { type: 'data-evidence', data: { envelope: { coverage: 'ok' } } },
      ],
    });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts.map((p) => p.type)).toEqual(['text', 'data-evidence']);
  });

  it('replays a visual artifact after a reload, figures and hash intact', () => {
    const artifact = { artifactId: 'va-1', kind: 'sg_anatomy', legs: [{ metricId: 'sg_putting', value: -0.3 }], dataHash: 'abc' };
    const row = assistantRow({
      status: 'complete',
      ui_parts: [
        { type: 'text', text: 'Putting is the leg to look at.' },
        { type: 'data-visual-artifact', id: 'visual-va-1', data: artifact },
      ],
    });

    const [restored] = restoreUIMessages([row]);
    const part = restored!.parts.find((p) => p.type === 'data-visual-artifact') as unknown as { data: typeof artifact };

    expect(part.data).toEqual(artifact);
  });

  it('replays the link to a screen and the chip for a saved note: both are part of what the turn did', () => {
    const link = { type: 'data-app-link', id: 'app-link-roster', data: { label: 'Open Roster', href: '/golf/dashboard/roster', place: 'roster' } };
    const note = { type: 'data-coach-note', id: 'coach-note-n1', data: { op: 'saved', note_id: 'n1', text: 'Lead with the number.' } };
    const row = assistantRow({ status: 'complete', ui_parts: [{ type: 'text', text: 'It is on Roster.' }, link, note] });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts).toEqual([{ type: 'text', text: 'It is on Roster.' }, link, note]);
  });

  it('keeps a turn’s stored facts, and a thread stored before they existed restores exactly as it did', () => {
    const meta = { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-11-10T12:00:00.000Z', duration_ms: 2100, reads: 3 } };
    const now = assistantRow({ id: 'new', status: 'complete', ui_parts: [{ type: 'text', text: '74.2.' }, meta] });
    // Stored in October: no meta part, and a declined card with no reason on it.
    const card = { type: 'tool-create_focus_area', toolCallId: 'tu_1', state: 'output-denied', input: {}, approval: { id: 'k', approved: false } };
    const proposal = { type: 'data-action-proposal', id: 'proposal-k', data: { idempotency_key: 'k', summary: 'Create it.' } };
    const before = assistantRow({ id: 'old', status: 'complete', ui_parts: [{ type: 'text', text: 'Here is the plan.' }, proposal, card] });

    const [old, fresh] = restoreUIMessages([before, now]);

    expect(old!.parts).toEqual([{ type: 'text', text: 'Here is the plan.' }, proposal, card]);
    expect(fresh!.parts).toEqual([{ type: 'text', text: '74.2.' }, meta]);
  });

  it('a row holding nothing but its facts draws nothing, and a failed turn restores the kind of its failure', () => {
    const meta = { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-11-10T12:00:00.000Z', duration_ms: 400, reads: 0 } };
    expect(restoreUIMessages([assistantRow({ status: 'complete', content: '', ui_parts: [meta] })])).toEqual([]);

    const failed = assistantRow({ status: 'failed', ui_parts: [meta, { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'That answer ran too long to finish.', kind: 'truncated' } }] });
    expect(restoreUIMessages([failed])[0]!.parts).toEqual([{ type: 'data-turn-incomplete', id: 'restored-verdict', data: { note: 'That answer ran too long to finish.', kind: 'truncated' } }]);
    // A name that is not one of the kinds is dropped, not passed on.
    const odd = assistantRow({ status: 'failed', ui_parts: [{ type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'x', kind: 'nonsense' } }] });
    expect(restoreUIMessages([odd])[0]!.parts).toEqual([{ type: 'data-turn-incomplete', id: 'restored-verdict', data: { note: 'x' } }]);
  });

  it('a legacy row (status null, no ui_parts) still renders from content as a completed answer', () => {
    const row = assistantRow({ status: null, ui_parts: null, content: 'Legacy answer text.' });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts).toEqual([{ type: 'text', text: 'Legacy answer text.' }]);
  });
});

describe('restoreUIMessages — status: failed (repair plan §14.10, chat publication)', () => {
  /**
   * Review of PR #1975 (2026-09-22): the live grounding flag (route.ts's
   * `execute`, N15) is persisted into the assistant turn's `ui_parts` the
   * same way a chart or receipt is. Before `data-grounding-flag` was added
   * to the replay list, it was filtered out here on every reload — an
   * ungrounded answer looked flagged only during the original streaming
   * session and read as a normal, trustworthy one on every subsequent visit.
   */
  it('replays the grounding flag after a reload, and drops the fabricated text alongside it', () => {
    const row = assistantRow({
      status: 'failed',
      content: "His make rate is 71%.",
      ui_parts: [
        { type: 'text', text: "His make rate is 71%." },
        { type: 'data-grounding-flag', id: 'grounding-flag', data: { note: 'flagged' } },
      ],
    });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts.map((p) => p.type)).toEqual(['data-grounding-flag']);
    expect(restored!.parts.map((p) => p.type)).not.toContain('text');
  });

  it('a stream-incomplete row (its own data-turn-incomplete part, partial text) replays only the note', () => {
    const row = assistantRow({
      status: 'failed',
      content: 'The last three rounds show',
      ui_parts: [
        { type: 'text', text: 'The last three rounds show' },
        { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: "This answer didn't finish." } },
      ],
    });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts).toEqual([
      { type: 'data-turn-incomplete', id: 'restored-verdict', data: { note: "This answer didn't finish." } },
    ]);
  });

  /**
   * `execute` never reached its own verdict — the client disconnected, or
   * the platform tore the function down, before the stream finished (see
   * `route.ts`'s `turnVerdict` doc comment). `onFinish` still marks the row
   * `'failed'`, but nothing was ever written to `ui_parts` to explain why:
   * whatever fragment made it into `assistant.parts` is plain `text`, with
   * no verdict part alongside it. This must NOT fall through to the
   * legacy content-fallback branch (which would render the fragment as a
   * normal completed answer) — it falls back to a generic failure note.
   */
  it('a disconnect row (status failed, only a text fragment, no verdict part) never falls back to showing the fragment as text', () => {
    const row = assistantRow({
      status: 'failed',
      content: 'He hit 6 of the last',
      ui_parts: [{ type: 'text', text: 'He hit 6 of the last' }],
    });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts).toHaveLength(1);
    expect(restored!.parts[0]!.type).not.toBe('text');
    const data = (restored!.parts[0] as { data?: { note?: string } }).data;
    expect(data?.note).toBeTruthy();
  });

  /** Same disconnect case, but `ui_parts` itself is null/empty — the legacy
   *  content-only fallback path must not apply to a failed row either. */
  it('a disconnect row with no ui_parts at all (legacy-shaped) still collapses to a failure note, never row.content as text', () => {
    const row = assistantRow({ status: 'failed', content: 'He hit 6 of the last', ui_parts: null });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts).toHaveLength(1);
    expect(restored!.parts.map((p) => p.type)).not.toContain('text');
  });

  /**
   * #1997 review, MUST-1/MUST-2: a proposal or receipt is a fact about an
   * ACTION, not a claim the numeric/claim audit judges, so the rejection
   * collapse must drop text and evidence but keep it. A receipt in
   * particular is for a write that already ran (executeGated → action.run →
   * recordOutcome) — losing it on reload would make a completed mutation
   * look like it never happened.
   */
  it('drops evidence/text for a rejected turn but keeps action-proposal/receipt parts — no partial trust in prose, full trust in facts about actions', () => {
    const row = assistantRow({
      status: 'failed',
      ui_parts: [
        { type: 'text', text: 'Some claim.' },
        { type: 'data-evidence', data: { envelope: { coverage: 'ok' } } },
        { type: 'data-action-proposal', data: { summary: 'Create a focus area', idempotency_key: 'k1' } },
        { type: 'data-action-receipt', data: { summary: 'Created a focus area' } },
        { type: 'data-grounding-flag', id: 'grounding-flag', data: { note: 'flagged' } },
      ],
    });

    const [restored] = restoreUIMessages([row]);

    expect(restored!.parts).toEqual([
      { type: 'data-grounding-flag', id: 'restored-verdict', data: { note: 'flagged' } },
      { type: 'data-action-proposal', data: { summary: 'Create a focus area', idempotency_key: 'k1' } },
      { type: 'data-action-receipt', data: { summary: 'Created a focus area' } },
    ]);
  });
});

describe('restoreUIMessages: an answer the person stopped, and one that is still being written (22 Dec 2026)', () => {
  const now = () => new Date().toISOString();
  const question = (over: Partial<ChatMessage> = {}): ChatMessage => assistantRow({ id: 'q1', role: 'user', content: 'How is Avery?', status: null, created_at: now(), ...over });
  const meta = { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-12-22T12:00:00.000Z', duration_ms: 900, reads: 1 } };
  const stopped = { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'Stopped before it finished.' } };
  const failed = { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'It broke.', kind: 'model' } };
  const retried = { type: 'data-turn-retry', id: 'turn-retry', data: { started_at: now() } };
  const types = (parts: ReadonlyArray<{ type: string }>) => parts.map((p) => p.type);

  it('a stopped answer comes back as it stood, evidence and all, with its note', () => {
    const [restored] = restoreUIMessages([assistantRow({ ui_parts: [meta, { type: 'text', text: 'Avery is at 71.4.' }, { type: 'data-evidence', data: { ref: 'e1' } }, stopped] })]);
    expect(types(restored!.parts)).toEqual(['data-turn-meta', 'text', 'data-evidence', 'data-turn-incomplete']);
  });

  it('a failed one still gives up its words', () => {
    const [restored] = restoreUIMessages([assistantRow({ ui_parts: [meta, { type: 'text', text: 'Avery is at 71.4.' }, failed] })]);
    expect(types(restored!.parts)).toEqual(['data-turn-incomplete']);
  });

  it('a question with no answer yet says it is being answered, until nothing could still be writing it', () => {
    expect(restoreUIMessages([question()])[0]!.metadata).toEqual({ client_turn_id: 't1', answering: true });
    expect(restoreUIMessages([question({ created_at: new Date(Date.now() - 10 * 60_000).toISOString() })])[0]!.metadata).toEqual({ client_turn_id: 't1' });
  });

  it('a failed answer being tried again gives way to the one on its way', () => {
    const restored = restoreUIMessages([question(), assistantRow({ ui_parts: [meta, failed, retried] })]);
    expect(restored.map((m) => m.role)).toEqual(['user']);
    expect(restored[0]!.metadata).toEqual({ client_turn_id: 't1', answering: true });
    // Left alone, it is a failure like any other.
    expect(restoreUIMessages([question(), assistantRow({ ui_parts: [meta, failed] })]).map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('an answered question, and an earlier one that never was, are not waited for', () => {
    const answered = restoreUIMessages([question(), assistantRow({ status: 'complete', ui_parts: [meta, { type: 'text', text: '71.4.' }] })]);
    expect(answered[0]!.metadata).toEqual({ client_turn_id: 't1' });
    const moved = restoreUIMessages([question(), question({ id: 'q2', client_turn_id: 't2' }), assistantRow({ id: 'm2', client_turn_id: 't2', status: 'complete', ui_parts: [{ type: 'text', text: 'Yes.' }] })]);
    expect(moved.map((m) => m.metadata)).toEqual([{ client_turn_id: 't1' }, { client_turn_id: 't2' }, undefined]);
  });

  it('an answer that was stored late is drawn under its own question', () => {
    const complete = (turn: string) => assistantRow({ id: `a-${turn}`, client_turn_id: turn, status: 'complete', ui_parts: [{ type: 'text', text: turn }] });
    const restored = restoreUIMessages([question({ client_turn_id: 't1' }), question({ id: 'q2', client_turn_id: 't2' }), complete('t2'), complete('t1')]);
    expect(restored.map((m) => m.id)).toEqual(['q1', 'a-t1', 'q2', 'a-t2']);
  });
});
