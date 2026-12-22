import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { askTables } from './ask-db';
import type { ActionReceipt } from './action-types';
import { logServerError } from '@/lib/server-error-logger';
import { interruptedReceipt, ownerColumn, recordOutcome, type RunOwner } from './action-runs';

type Sb = SupabaseClient<Database>;
const TABLE = 'golf_coachhelm_action_runs';

/** The window players don't hear in (Nick, 31 Oct): Undo inside it leaves no row and tells nobody. */
export const UNDO_HOLD_MS = 8_000;

export type HoldResult = { kind: 'held'; run_at: string } | { kind: 'no_column' } | { kind: 'error' };

/** Sets the claimed run to held. `no_column`: HM1 isn't applied (42703), so the caller writes at once and offers no Undo (S-ASK.kit.no-hold). */
export async function holdForExecution(sb: Sb, args: { run_id: string; now?: number }): Promise<HoldResult> {
  const run_at = new Date((args.now ?? Date.now()) + UNDO_HOLD_MS).toISOString();
  const { error } = await askTables(sb).from(TABLE)
    .update({ status: 'held', run_at } as never)
    .eq('id', args.run_id)
    .eq('status', 'approved');
  if (!error) return { kind: 'held', run_at };
  if (error.code === '42703' || error.code === '23514') return { kind: 'no_column' };
  return { kind: 'error' };
}

/** A held ledger row, as the sweep and Open need it to rebuild the write. */
export interface HeldRow {
  id: string;
  tool_name: string;
  proposed_input: unknown;
  team_id: string;
  run_at: string;
  /** The row's scoped ledger key: the write's request id comes from it, so a rebuilt write hits the same row. */
  idempotency_key: string;
  conversation_id?: string | null;
}
/** How to write a held row. Nothing has started until `run` is called, and only the winner of `takeHeld` calls it. */
export interface HeldCommit {
  run: () => Promise<ActionReceipt>;
  readBack?: () => Promise<ActionReceipt | null>;
}
/** Null: not this request's to write (another team's row); it stays held. */
export type HeldResolver = (row: HeldRow) => HeldCommit | null;

const HELD_COLUMNS = 'id, tool_name, proposed_input, team_id, run_at, idempotency_key, conversation_id';

/**
 * Held to approved in one update: whoever wins runs it, and `claimForExecution`'s in-flight and TTL rules then apply unchanged.
 * `decided_at` restarts here: the TTL measures a run in flight, and a row swept late has only just started.
 */
async function takeHeld(sb: Sb, where: { run_id: string }): Promise<string | null> {
  const { data, error } = await askTables(sb).from(TABLE).update({ status: 'approved', decided_at: new Date().toISOString() } as never).eq('status', 'held').eq('id', where.run_id).select('id').maybeSingle();
  if (error) return null;
  return (data as { id?: string } | null)?.id ?? null;
}

/**
 * Held to approved for several rows in ONE update. A batch whose shared window has closed is taken whole, so no card of it can be
 * written by another request (a card's own ring-end, the sweep) while an earlier card of the batch is still being written.
 * Returns the ids taken; a row the coach undid, or that was opened early, is not among them. Null when the update itself failed:
 * nothing is known to be taken, and the caller says what that means.
 */
export async function takeHeldMany(sb: Sb, args: { run_ids: string[] }): Promise<Set<string> | null> {
  if (args.run_ids.length === 0) return new Set();
  const { data, error } = await askTables(sb).from(TABLE).update({ status: 'approved', decided_at: new Date().toISOString() } as never).eq('status', 'held').in('id', args.run_ids).select('id');
  if (error) {
    void logServerError('coachhelm held batch not taken', { action: 'coachhelm.tool.take_held', feature: 'coachhelm_chat', handled: true, extra: { code: error.code ?? null, rows: args.run_ids.length } }, 'error');
    return null;
  }
  if (!Array.isArray(data)) return new Set();
  return new Set((data as Array<{ id: string }>).map((row) => row.id));
}

/** Write a row this request has already taken, and record what happened. */
export const runTaken = (sb: Sb, args: { run_id: string; run: () => Promise<ActionReceipt> }): Promise<ActionReceipt> => execute(sb, args.run_id, args.run);

/** How often a held write looks at whether it has been taken back. */
const UNDO_LOOK_MS = 750;

/**
 * Resolves when the Undo window closes, or as soon as every one of these rows has been undone. A coach who takes something back
 * usually has more to say, and the turn cannot close (nor the box take a question) while it waits. Only `cancelled` ends it early:
 * a row opened ahead of time is still being written, and a look that failed says nothing, so both wait the window out.
 */
export async function windowOver(sb: Sb, args: { run_ids: readonly string[]; run_at: string }): Promise<void> {
  const end = Date.parse(args.run_at);
  for (let left = end - Date.now(); left > 0; left = end - Date.now()) {
    await new Promise<void>((r) => setTimeout(r, Math.min(left, UNDO_LOOK_MS)));
    if (Date.now() >= end) return;
    const { data, error } = await askTables(sb).from(TABLE).select('id').eq('status', 'cancelled').in('id', [...args.run_ids]);
    if (!error && Array.isArray(data) && data.length === args.run_ids.length) return;
  }
}

/** Runs once `run_at` passes, only if still held (an Undo ends the wait early, and leaves nothing to run). A run that failed its action but whose row a read-back finds is `completed`: never offered Try again. */
export async function releaseHeld(sb: Sb, args: { run_id: string; run_at: string; run: () => Promise<ActionReceipt>; readBack?: () => Promise<ActionReceipt | null> }): Promise<ActionReceipt | null> {
  await windowOver(sb, { run_ids: [args.run_id], run_at: args.run_at });
  const id = await takeHeld(sb, { run_id: args.run_id });
  if (!id) return null;
  return execute(sb, id, args.run, args.readBack);
}

async function execute(sb: Sb, run_id: string, run: () => Promise<ActionReceipt>, readBack?: () => Promise<ActionReceipt | null>): Promise<ActionReceipt> {
  let receipt: ActionReceipt;
  try {
    receipt = await run();
  } catch (err) {
    receipt = interruptedReceipt('', err instanceof Error ? err.message : String(err));
  }
  if (receipt.status === 'failed' && readBack) {
    const found = await readBack().catch(() => null);
    if (found) receipt = found;
  }
  const recorded = await recordOutcome(sb, { run_id, receipt });
  if (!recorded) {
    // The write has happened (or failed) either way; an unrecorded outcome would later read as an interrupted run.
    void logServerError('coachhelm held action outcome not recorded', { action: 'coachhelm.tool.outcome', feature: 'coachhelm_chat', handled: true, extra: { status: receipt.status } }, 'error');
  }
  return receipt;
}

/** Undo. Held to cancelled only while `run_at` is still ahead; nothing else may stop it. */
export async function cancelHeld(sb: Sb, args: RunOwner & { idempotency_key: string; now?: number }): Promise<'cancelled' | 'late' | 'error'> {
  const { data, error } = await askTables(sb).from(TABLE)
    .update({ status: 'cancelled' } as never)
    .eq(...ownerColumn(args))
    .eq('idempotency_key', args.idempotency_key)
    .eq('status', 'held')
    .gt('run_at', new Date(args.now ?? Date.now()).toISOString())
    .select('id')
    .maybeSingle();
  if (error) return 'error';
  return data ? 'cancelled' : 'late';
}

/** How often a stopped Confirm is looked at until it reaches its hold, and for how long. */
const STOP_LOOK_MS = 400;
const STOP_PATIENCE_MS = 10_000;

/**
 * Stop while a card is going through is its Undo: the coach has said not to go on. The Confirm may still be on its way to the hold, so a
 * card that has not reached it is waited for; one that is being written by then, or that was never confirmed, stays as it is. Returns the
 * cards that were taken back.
 */
export async function undoStopped(sb: Sb, owner: RunOwner, keys: readonly string[], patienceMs = STOP_PATIENCE_MS): Promise<string[]> {
  const end = Date.now() + patienceMs;
  const undone: string[] = [];
  let left = [...keys];
  for (;;) {
    const waiting: string[] = [];
    for (const idempotency_key of left) {
      const card = { ...owner, idempotency_key };
      const status = (await cancelHeld(sb, card)) === 'cancelled' ? 'cancelled' : (await receiptFor(sb, card))?.status;
      if (status === 'cancelled') undone.push(idempotency_key);
      else if (status === 'proposed' || status === 'approved') waiting.push(idempotency_key);
    }
    left = waiting;
    if (left.length === 0 || Date.now() >= end) return undone;
    await new Promise((r) => setTimeout(r, STOP_LOOK_MS));
  }
}

/** Open (`due_only` off): commits now. The ring ending (`due_only`): commits only once `run_at` has passed, if `after()` died. The losing `after()` then finds nothing to take. */
export async function commitHeldNow(sb: Sb, args: RunOwner & { idempotency_key: string; resolve: HeldResolver; due_only?: boolean; now?: number }): Promise<ActionReceipt | null> {
  const { data, error } = await askTables(sb).from(TABLE).select(HELD_COLUMNS).eq(...ownerColumn(args)).eq('idempotency_key', args.idempotency_key).eq('status', 'held').maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as HeldRow;
  if (args.due_only && Date.parse(row.run_at) > (args.now ?? Date.now())) return null;
  const commit = args.resolve(row);
  if (!commit) return null;
  const id = await takeHeld(sb, { run_id: row.id });
  return id ? execute(sb, id, commit.run, commit.readBack) : null;
}

/** On the next chat request: runs any overdue held row once. The function that held it may have been cut off; the take keeps it single, and the write starts only after the take. Returns how many it committed, or `null` when the read failed (unknown, not "none overdue"). */
export async function sweepHeld(sb: Sb, args: RunOwner & { team_id: string; resolve: HeldResolver }): Promise<number | null> {
  // Only the caller's own rows (a coach's by coach_id, a player's by player_id), on their team, whose Undo window has closed.
  const { data, error } = await askTables(sb).from(TABLE).select(HELD_COLUMNS).eq(...ownerColumn(args)).eq('team_id', args.team_id).eq('status', 'held').lte('run_at', new Date().toISOString()).order('run_at').limit(10);
  if (error || !data) return null;
  let done = 0;
  for (const row of data as unknown as HeldRow[]) {
    const commit = args.resolve(row);
    if (!commit) continue;
    const id = await takeHeld(sb, { run_id: row.id });
    if (!id) continue;
    await execute(sb, id, commit.run, commit.readBack);
    done++;
  }
  return done;
}

/** The ledger's receipt for a key: what the client fetches when the ring ends, and on reload. */
export async function receiptFor(sb: Sb, args: RunOwner & { idempotency_key: string }): Promise<{ status: string; receipt: ActionReceipt | null; run_at: string | null } | null> {
  const { data, error } = await askTables(sb).from(TABLE).select('status, result, run_at').eq(...ownerColumn(args)).eq('idempotency_key', args.idempotency_key).maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as { status: string; result: ActionReceipt | null; run_at: string | null };
  return { status: row.status, receipt: row.result, run_at: row.run_at };
}
