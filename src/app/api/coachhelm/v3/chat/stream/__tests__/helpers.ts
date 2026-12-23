/**
 * Test doubles for the chat route suite: an in-memory Supabase client small enough to read, and a scripted model.
 * The route, the engine, the store, the ledger and the hold all run for real against them.
 */
import { AI_CONSENT_VERSION } from '@/lib/coachhelm/ai-consent';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { ModelClient, ModelRequest, ModelResponse, ModelStream, ModelStreamEvent } from '@/lib/coachhelm/v3/chat/engine/model';
import { createChatEventParser, type ChatEvent } from '@/lib/coachhelm/v3/chat/engine/protocol';
import type { ChatTool, ReadTool, TaskTool, ToolContext } from '@/lib/coachhelm/v3/chat/engine/tool';
import type { ActionProposal, ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

export interface FakeDb {
  tables: Record<string, Row[]>;
  /** The held migration's columns on the messages table. */
  modelColumns: boolean;
  /** The Undo hold's column on the ledger. */
  holdColumn: boolean;
  /** The held migration's `surface` column on the conversations table. */
  surfaceColumn: boolean;
  /** The held migration that lets the model-call ledger take the chat's own task keys (`player_chat`, `chat_suggestions`). */
  chatTasks: boolean;
  /** The held migration 20261211120000's five measurement columns on the model-call ledger. */
  ledgerMeasure: boolean;
  client: unknown;
}

/** The most rows PostgREST gives for one request, whatever was asked for. */
const ROW_CAP = 1000;

const UNIQUE: Record<string, string[]> = {
  golf_coachhelm_chat_conversations: ['id'],
  golf_coachhelm_chat_messages: ['conversation_id', 'role', 'client_turn_id'],
  golf_coachhelm_action_runs: ['coach_id', 'idempotency_key'],
};

let seq = 0;
let pageReads = 0;
const nextId = () => `00000000-0000-4000-8000-${String((seq += 1)).padStart(12, '0')}`;

/** A PostgREST-shaped query builder over arrays. Only what the chat code calls. */
/** The account metadata of a person who allowed CoachHelm to send to Anthropic, under the current disclosure. */
export const CONSENTED_METADATA = { coachhelm_ai_consent: { status: 'granted', at: '2026-12-13T12:00:00.000Z', version: AI_CONSENT_VERSION } };

export function fakeDb(opts: { modelColumns?: boolean; holdColumn?: boolean; surfaceColumn?: boolean; chatTasks?: boolean; ledgerMeasure?: boolean } = {}): FakeDb {
  const db: FakeDb = { tables: {}, modelColumns: opts.modelColumns ?? true, holdColumn: opts.holdColumn ?? true, surfaceColumn: opts.surfaceColumn ?? true, chatTasks: opts.chatTasks ?? true, ledgerMeasure: opts.ledgerMeasure ?? true, client: null };
  const rowsOf = (table: string) => (db.tables[table] ??= []);
  const missing = (table: string, keys: string[]): { code: string; message: string } | null => {
    if (table === 'golf_coachhelm_chat_messages' && !db.modelColumns && keys.some((k) => k === 'model_messages' || k === 'pending_decision')) {
      return { code: '42703', message: 'column golf_coachhelm_chat_messages.model_messages does not exist' };
    }
    if (table === 'golf_coachhelm_action_runs' && !db.holdColumn && keys.includes('run_at')) return { code: '42703', message: 'column "run_at" does not exist' };
    if (table === 'golf_coachhelm_chat_conversations' && !db.surfaceColumn && keys.includes('surface')) return { code: 'PGRST204', message: "Could not find the 'surface' column" };
    const ledgerMeasure = ['cache_read_tokens', 'cache_write_tokens', 'first_text_ms', 'surface', 'stop_reason'];
    if (table === 'golf_coachhelm_llm_calls' && !db.ledgerMeasure && keys.some((k) => ledgerMeasure.includes(k))) {
      return { code: 'PGRST204', message: "Could not find the 'cache_read_tokens' column of 'golf_coachhelm_llm_calls' in the schema cache" };
    }
    return null;
  };

  const from = (table: string) => {
    const filters: Filter[] = [];
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: Row = {};
    let columns: string[] = [];
    let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
    const orders: { column: string; ascending: boolean }[] = [];
    let limit: number | null = null;
    let offset = 0;
    let paged = false;
    let returning = false;

    const run = (): { data: Row[] | null; error: { code: string; message: string } | null } => {
      const rows = rowsOf(table);
      const bad = missing(table, [...columns, ...Object.keys(payload)]);
      if (bad) return { data: null, error: bad };
      const match = () => rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'select') {
        let out = match();
        if (orders.length > 0) {
          // Rows that tie on every column asked for come in any order, and Postgres may change it between two pages of one read.
          const ties = orders.some((o) => !o.ascending) !== (paged && (pageReads += 1) % 2 === 0) ? 1 : -1;
          const place = new Map(out.map((r, i) => [r, i]));
          out = [...out].sort((a, b) => {
            for (const { column, ascending } of orders) {
              if (String(a[column]) !== String(b[column])) return (String(a[column]) < String(b[column]) ? -1 : 1) * (ascending ? 1 : -1);
            }
            return (place.get(b)! - place.get(a)!) * ties;
          });
        }
        return { data: out.slice(offset, offset + Math.min(limit ?? ROW_CAP, ROW_CAP)), error: null };
      }
      if (op === 'insert' || op === 'upsert') {
        // The ledger's CHECK on `task`, as it stands without the held migration.
        if (table === 'golf_coachhelm_llm_calls' && !db.chatTasks && !['round_review', 'hero_narrative', 'coach_chat', 'round_review_narrative'].includes(String(payload.task))) {
          return { data: null, error: { code: '23514', message: 'new row for relation "golf_coachhelm_llm_calls" violates check constraint "golf_coachhelm_llm_calls_task_check"' } };
        }
        const keys = op === 'upsert' ? (upsertOpts.onConflict ?? '').split(',').filter(Boolean) : (UNIQUE[table] ?? []);
        const clash = keys.length > 0 && keys.every((k) => payload[k] != null) ? rows.find((r) => keys.every((k) => r[k] === payload[k])) : undefined;
        if (clash) {
          if (op === 'insert') return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
          if (upsertOpts.ignoreDuplicates) return { data: [], error: null };
          Object.assign(clash, payload);
          return { data: [clash], error: null };
        }
        const created: Row = { id: nextId(), created_at: new Date(Date.now() + (seq += 1)).toISOString(), ...payload };
        rows.push(created);
        return { data: [created], error: null };
      }
      const hit = match();
      if (op === 'delete') {
        for (const r of hit) rows.splice(rows.indexOf(r), 1);
        return { data: hit, error: null };
      }
      for (const r of hit) Object.assign(r, payload);
      return { data: hit, error: null };
    };

    const builder = {
      select(cols?: string) {
        if (op === 'select') columns = (cols ?? '').split(',').map((c) => c.trim());
        else returning = true;
        return builder;
      },
      insert(values: Row) {
        op = 'insert';
        payload = { ...values };
        return builder;
      },
      update(values: Row) {
        op = 'update';
        payload = { ...values };
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      upsert(values: Row, options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
        op = 'upsert';
        payload = { ...values };
        upsertOpts = options;
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push((r) => r[column] === value);
        return builder;
      },
      neq(column: string, value: unknown) {
        filters.push((r) => r[column] !== value);
        return builder;
      },
      in(column: string, values: unknown[]) {
        filters.push((r) => values.includes(r[column]));
        return builder;
      },
      is(column: string, value: unknown) {
        filters.push((r) => (r[column] ?? null) === value);
        return builder;
      },
      lt(column: string, value: string) {
        filters.push((r) => String(r[column]) < value);
        return builder;
      },
      lte(column: string, value: string) {
        filters.push((r) => String(r[column]) <= value);
        return builder;
      },
      gt(column: string, value: string) {
        filters.push((r) => String(r[column]) > value);
        return builder;
      },
      order(column: string, options: { ascending?: boolean } = {}) {
        orders.push({ column, ascending: options.ascending ?? true });
        return builder;
      },
      range(first: number, last: number) {
        offset = first;
        paged = true;
        limit = last - first + 1;
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      async maybeSingle() {
        const res = run();
        return { data: res.error ? null : (res.data?.[0] ?? null), error: res.error };
      },
      async single() {
        const res = run();
        if (res.error) return { data: null, error: res.error };
        return res.data?.[0] ? { data: res.data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      },
      then(resolve: (value: { data: Row[] | null; error: { code: string; message: string } | null }) => unknown, reject?: (reason: unknown) => unknown) {
        const res = run();
        return Promise.resolve(returning || op === 'select' ? res : { data: null, error: res.error }).then(resolve, reject);
      },
    };
    return builder;
  };

  // A person who has allowed CoachHelm to send to Anthropic (lib/coachhelm/ai-consent.ts): the route refuses everyone else.
  // The consent suite swaps `getUser` for a person who has not.
  db.client = { from, auth: { getUser: async () => ({ data: { user: { id: 'user-1', user_metadata: CONSENTED_METADATA } }, error: null }) } };
  return db;
}

// ── A scripted model ────────────────────────────────────────────────────────────────────────────────────────────────

type Block = ModelResponse['content'][number];

export const thinking = (signature: string): Block => ({ type: 'thinking', thinking: '', signature }) as Block;
export const text = (value: string): Block => ({ type: 'text', text: value, citations: null }) as Block;
export const toolUse = (id: string, name: string, input: unknown): Block => ({ type: 'tool_use', id, name, input }) as Block;
/** A sentence the API says drew on a read: the citation names the read by the source the engine gave its search result. */
export const cited = (value: string, ref: string): Block =>
  ({ type: 'text', text: value, citations: [{ type: 'search_result_location', source: `read:${ref}`, title: 'Read', cited_text: 'x', search_result_index: 0, start_block_index: 0, end_block_index: 1 }] }) as Block;
/** A tool call made by the model's code in Anthropic's sandbox (programmatic tool calling). */
export const codeToolUse = (id: string, name: string, input: unknown, runId = 'srvtoolu_1'): Block => ({ type: 'tool_use', id, name, input, caller: { type: 'code_execution_20260120', tool_id: runId } }) as Block;
export const serverCode = (id = 'srvtoolu_1', code = 'rows = await get_team_stats({})'): Block => ({ type: 'server_tool_use', id, name: 'code_execution', input: { code } }) as unknown as Block;
/** The marker the API puts where a model that declined hands over to its substitute (server-side refusal fallback). */
export const fallbackHop = (to = 'claude-sonnet-5', category = 'cyber'): Block => ({ type: 'fallback', from: { model: 'claude-sonnet-5-6' }, to: { model: to }, trigger: { type: 'refusal', category } }) as unknown as Block;
/** A progress note in the model's own words, as `thinking.display: 'updates'` returns it: a thinking block with text. */
export const progressNote = (words: string, signature = 'sig-note'): Block => ({ type: 'thinking', thinking: words, signature }) as Block;
/** Titles of what the model is thinking about, as `thinking.display: 'titles'` streams them: one delta each, some of them empty. */
const titleDeltas = new WeakMap<object, string[]>();
export const thinkingTitles = (titles: string[], signature = 'sig-titles'): Block => {
  const block = { type: 'thinking', thinking: titles.join(''), signature } as Block;
  titleDeltas.set(block, titles);
  return block;
};
/** The API refusing a request as malformed, as the SDK surfaces it. */
export const rejected = (message = 'thinking.block_binding: Extra inputs are not permitted'): Error =>
  Anthropic.APIError.generate(400, { type: 'error', error: { type: 'invalid_request_error', message } }, message, new Headers());

export interface ScriptedStep {
  content: Block[];
  stop_reason?: ModelResponse['stop_reason'];
  /** Thrown after the text has streamed: a model error mid-stream. */
  fail?: unknown;
  /** Thrown before anything streams: the API rejecting the request itself. */
  reject?: unknown;
  /** `stop_details.category` of a refusal. */
  category?: string;
  /** The code execution container the response names. */
  container?: string;
  /** Milliseconds between the pieces of a tool input, to script a model that takes a while to write one. */
  pace?: number;
  /** Thinking blocks the API reports it dropped from the request (`input_transformations`). */
  droppedThinking?: number;
  usage?: Partial<{ input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; cache_creation: { ephemeral_1h_input_tokens: number; ephemeral_5m_input_tokens: number }; iterations: Array<Record<string, unknown>> }>;
  /** The model that produced the message, when it is not the one the request named (a refusal fallback). */
  model?: string;
  /** Awaited before anything streams; lets a test abort the request while the model is "thinking". */
  gate?: Promise<void>;
}

export interface FakeModel extends ModelClient {
  requests: ModelRequest[];
  /** The `timeoutMs` each call was given, in order. */
  timeouts: Array<number | undefined>;
}

/** Each call takes the next step. Text blocks are streamed a few characters at a time, thinking never is. */
export function fakeModel(steps: Array<ScriptedStep | ((request: ModelRequest) => ScriptedStep)>): FakeModel {
  const requests: ModelRequest[] = [];
  const timeouts: Array<number | undefined> = [];
  return {
    requests,
    timeouts,
    stream(request, { signal, timeoutMs }): ModelStream {
      timeouts.push(timeoutMs);
      requests.push(JSON.parse(JSON.stringify(request)) as ModelRequest);
      const next = steps.shift();
      if (!next) throw new Error('the scripted model was called more times than the test scripted');
      const step = typeof next === 'function' ? next(request) : next;
      let finished = false;
      const events = async function* (): AsyncGenerator<ModelStreamEvent> {
        if (step.gate) await step.gate;
        if (signal.aborted) throw new Error('Request was aborted.');
        if (step.reject) throw step.reject;
        for (const [index, block] of step.content.entries()) {
          if ((block.type as string) === 'server_tool_use' || block.type === 'tool_use') {
            // A tool's input (and the model's code) arrives as the API sends it: an empty input at the start, then the JSON in pieces.
            const json = JSON.stringify((block as unknown as { input: unknown }).input);
            yield { type: 'content_block_start', index, content_block: { ...block, input: {} } } as ModelStreamEvent;
            for (let i = 0; i < json.length; i += 9) {
              if (step.pace) await new Promise((resolve) => setTimeout(resolve, step.pace));
              yield { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: json.slice(i, i + 9) } } as ModelStreamEvent;
            }
            yield { type: 'content_block_stop', index } as ModelStreamEvent;
            continue;
          }
          if (block.type !== 'text') {
            // Every block opens and closes on the wire, whether or not anything in it is streamed to the coach.
            yield { type: 'content_block_start', index, content_block: block.type === 'thinking' ? { ...block, thinking: '' } : block } as ModelStreamEvent;
            for (const words of titleDeltas.get(block) ?? (block.type === 'thinking' && block.thinking ? [block.thinking] : [])) yield { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: words } } as ModelStreamEvent;
            yield { type: 'content_block_stop', index } as ModelStreamEvent;
            continue;
          }
          yield { type: 'content_block_start', index, content_block: { ...block, text: '' } } as ModelStreamEvent;
          for (const citation of block.citations ?? []) {
            yield { type: 'content_block_delta', index, delta: { type: 'citations_delta', citation } } as ModelStreamEvent;
          }
          for (let i = 0; i < block.text.length; i += 5) {
            yield { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text.slice(i, i + 5) } } as ModelStreamEvent;
          }
          yield { type: 'content_block_stop', index } as ModelStreamEvent;
        }
        if (step.fail) throw step.fail;
        finished = true;
      };
      return {
        [Symbol.asyncIterator]: events,
        async finalMessage() {
          if (!finished) throw step.reject ?? step.fail ?? new Error('stream did not finish');
          return {
            id: `msg_${requests.length}`,
            type: 'message',
            role: 'assistant',
            model: step.model ?? request.model,
            content: step.content,
            stop_reason: step.stop_reason ?? (step.content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn'),
            stop_sequence: null,
            ...(step.category ? { stop_details: { type: 'refusal', category: step.category, explanation: null } } : {}),
            ...(step.container ? { container: { id: step.container, expires_at: '2026-11-10T13:00:00Z' } } : {}),
            input_transformations: Array.from({ length: step.droppedThinking ?? 0 }, (_, i) => ({ type: 'thinking_dropped', path: `messages.${i}.content.0`, reason: 'prefix_binding_mismatch' })),
            usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 900, cache_creation_input_tokens: 0, ...(step.usage ?? {}) },
          } as unknown as ModelResponse;
        },
      };
    },
  };
}

// ── Small tools on the contract ─────────────────────────────────────────────────────────────────────────────────────

export interface ToolLog {
  reads: Array<{ tool: string; input: unknown; who: ToolContext['who']; loaders: ToolContext['loaders']; open?: ToolContext['open'] }>;
  running: number;
  maxRunning: number;
  plans: unknown[];
  commits: ActionProposal[];
}

export const newToolLog = (): ToolLog => ({ reads: [], running: 0, maxRunning: 0, plans: [], commits: [] });

const envelope = (summary: string, value: number) => ({
  summary,
  measurements: [],
  series: [],
  detail: { value },
  coverage: 'complete' as const,
  coverage_note: null,
  as_of: '2026-11-10T12:00:00.000Z',
});

export function readTool(name: string, log: ToolLog, value: number): ReadTool<{ player_id?: string }> {
  return {
    kind: 'read',
    name,
    description: `Reads ${name}.`,
    input: z.object({ player_id: z.string().optional() }),
    progress: () => `Reading ${name.replace(/_/g, ' ')}`,
    run: async (ctx, input) => {
      log.reads.push({ tool: name, input, who: ctx.who, loaders: ctx.loaders, open: ctx.open });
      log.running += 1;
      log.maxRunning = Math.max(log.maxRunning, log.running);
      await new Promise((resolve) => setTimeout(resolve, 15));
      log.running -= 1;
      return envelope(`${name} is ${value}`, value);
    },
  };
}

/** A read that hands the model finished, labelled lines (`model_text`), as the screen readers do. */
export function linesTool(name: string, log: ToolLog, lines: string[]): ReadTool<Record<string, never>> {
  return {
    kind: 'read',
    name,
    description: `Reads ${name}.`,
    input: z.object({}),
    progress: () => `Reading ${name.replace(/_/g, ' ')}`,
    run: async (ctx, input) => {
      log.reads.push({ tool: name, input, who: ctx.who, loaders: ctx.loaders, open: ctx.open });
      return { ...envelope(`${name}: ${lines.length} figures`, lines.length), model_text: lines.join('\n') };
    },
  };
}

export function taskTool(name: string, log: ToolLog): TaskTool<{ title: string }> {
  return {
    kind: 'task',
    name,
    description: `Does ${name}.`,
    input: z.object({ title: z.string().min(1) }),
    progress: (input) => `Drafting ${input.title}`,
    plan: async (_ctx, input) => {
      log.plans.push(input);
      return { action: 'Create a focus area', summary: `Create the focus area "${input.title}".`, facts: [{ label: 'Title', value: input.title }], affects: [], notifications: [], missing: [], idempotency_key: `focus:team-1:${input.title}` };
    },
    commit: async (_ctx, proposal) => {
      log.commits.push(proposal);
      const receipt: ActionReceipt = { status: 'completed', action: proposal.action, summary: 'Created the focus area.', created: [{ kind: 'focus_area', count: 1 }], notifications: [], partial_failures: [], retryable: false, at: '2026-11-10T12:00:09.000Z' };
      return receipt;
    },
  };
}

export const asTools = (...tools: Array<ReadTool<never> | TaskTool<never> | ChatTool>): ChatTool[] => tools as ChatTool[];

// ── Reading a response ──────────────────────────────────────────────────────────────────────────────────────────────

export async function readEvents(response: Response): Promise<ChatEvent[]> {
  const parse = createChatEventParser();
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: ChatEvent[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    events.push(...parse(decoder.decode(value, { stream: true })));
  }
  return events;
}

export const textOf = (events: ChatEvent[]): string => events.flatMap((e) => (e.type === 'text_delta' ? [e.delta] : [])).join('');
