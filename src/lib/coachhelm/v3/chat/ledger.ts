/**
 * CoachHelm chat: writing a model call to the ledger (`golf_coachhelm_llm_calls`) under the chat's own task keys.
 *
 * The ledger's `task` column has a CHECK that lists the tasks. `player_chat` (a player's Ask turn) and `chat_suggestions`
 * (the small call after a coach's answer) are added by the held migration 20261111090000. This is what makes the code
 * run with or without it: the row is tried under its own key; if the database refuses the key (23514), that is
 * remembered for the life of the process and the row is written under the fallback key, or not at all when there is
 * none. Any other failure is the caller's to handle.
 *
 * The measurement columns (`LEDGER_MEASURE_COLUMNS`: cache tokens, first word, surface, stop) are the held migration
 * 20261211120000's. Where the database does not have them (PostgREST PGRST204, Postgres 42703) the row is written again
 * without them, and this process stops sending them for a while: a turn is never refused, and never left out of the
 * ledger, over its measurement.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { LEDGER_MEASURE_COLUMNS, type ChatLlmCallRow } from '@/lib/coachhelm/v3/llm/chat-call-row';
import type { ChatLedgerTask } from '@/lib/coachhelm/v3/llm/types';

/** The task keys this process has seen the database refuse. */
const refused = new Set<ChatLedgerTask>();
/** For tests: forget what was refused. */
export const resetLedgerTasks = (): void => refused.clear();

/** Postgres: a row violates a CHECK constraint. */
const CHECK_VIOLATION = '23514';
/** Postgres "column does not exist", and PostgREST's answer for a column missing from its schema cache. */
const MISSING_COLUMN = new Set(['42703', 'PGRST204']);

/** Until when this process leaves the measurement columns out: set when the database was seen not to have them. */
let measureMissingUntil = 0;
const MEASURE_RECHECK_MS = 10 * 60_000;
/** For tests: forget that the measurement columns were missing. */
export const resetLedgerMeasureColumns = (): void => {
  measureMissingUntil = 0;
};

const withoutMeasure = (row: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(row).filter(([k]) => !(LEDGER_MEASURE_COLUMNS as readonly string[]).includes(k)));

/** One insert, with the measurement columns when the database takes them and without them when it does not. */
async function insertRow(admin: SupabaseClient<Database>, row: Record<string, unknown>): Promise<{ error: { code?: string | null; message: string } | null }> {
  const measured = (LEDGER_MEASURE_COLUMNS as readonly string[]).some((k) => k in row);
  const insert = (values: Record<string, unknown>) => admin.from('golf_coachhelm_llm_calls').insert(values as never);
  if (!measured) return insert(row);
  if (Date.now() < measureMissingUntil) return insert(withoutMeasure(row));
  const first = await insert(row);
  if (!first.error || !MISSING_COLUMN.has(String(first.error.code))) return first;
  measureMissingUntil = Date.now() + MEASURE_RECHECK_MS;
  return insert(withoutMeasure(row));
}

export type LedgerWrite =
  /** Written under its own key. */
  | 'written'
  /** The database does not take the key yet: written under the fallback key. */
  | 'written_as_fallback'
  /** The database does not take the key yet and there is no fallback: no row. */
  | 'not_written';

/**
 * Write one row. `task`: the key it should carry. `fallback`: the key to use where the database refuses that one, or
 * null to write nothing there. Throws on any failure that is not the key being refused.
 */
export async function writeChatLedgerRow(admin: SupabaseClient<Database>, row: ChatLlmCallRow, task: ChatLedgerTask, fallback: ChatLedgerTask | null): Promise<LedgerWrite> {
  if (!refused.has(task)) {
    const { error } = await insertRow(admin, { ...row, task });
    if (!error) return 'written';
    if (error.code !== CHECK_VIOLATION) throw new Error(error.message);
    refused.add(task);
  }
  if (!fallback) return 'not_written';
  const { error } = await insertRow(admin, { ...row, task: fallback });
  if (error) throw new Error(error.message);
  return 'written_as_fallback';
}
