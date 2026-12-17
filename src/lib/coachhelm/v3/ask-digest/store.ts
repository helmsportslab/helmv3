/**
 * CoachHelm Ask digests: the table (`golf_coachhelm_ask_digests`, held migration 20261211150000).
 *
 * The table is not in the generated types until the migration is applied and `db:types` runs, so it is reached through an untyped
 * client here and nowhere else. Until it exists every read answers `missing` (Postgres 42P01, PostgREST PGRST205) and the cron writes
 * nothing: no error, no log line per tick.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import type { DigestEventKind, DigestLine, DigestWording } from './types';

export const DIGEST_TABLE = 'golf_coachhelm_ask_digests';

type Sb = SupabaseClient<Database>;
type Err = { code?: string | null; message: string } | null;

const MISSING = new Set(['42P01', 'PGRST205']);
export const isDigestTableMissing = (err: Err | undefined): boolean => !!err?.code && MISSING.has(err.code);

const loose = (sb: Sb) => (sb as unknown as SupabaseClient).from(DIGEST_TABLE);

export interface DigestRow {
  id: string;
  team_id: string;
  coach_id: string;
  event_kind: DigestEventKind;
  event_id: string;
  event_name: string;
  finished_at: string;
  lines: DigestLine[];
  wording: DigestWording;
  wording_batch_id: string | null;
  wording_requested_at: string | null;
  cost_usd: number | string;
  push_sent_at: string | null;
  created_at: string;
}

export type StoreRead<T> = { ok: true; value: T } | { ok: false; missing: boolean; code: string | null };

function fail<T>(err: NonNullable<Err>): StoreRead<T> {
  return { ok: false, missing: isDigestTableMissing(err), code: err.code ?? null };
}

/** Whether the table is there: one id, read. */
export async function probeDigests(sb: Sb): Promise<StoreRead<true>> {
  const { error } = await loose(sb).select('id').limit(1);
  return error ? fail(error) : { ok: true, value: true };
}

export async function pendingDigests(sb: Sb, limit = 500): Promise<StoreRead<DigestRow[]>> {
  const { data, error } = await loose(sb).select('id, lines, wording_batch_id, wording_requested_at, cost_usd').eq('wording', 'pending').limit(limit);
  return error ? fail(error) : { ok: true, value: (data ?? []) as DigestRow[] };
}

export async function coachesWithDigest(sb: Sb, kind: DigestEventKind, eventId: string): Promise<StoreRead<Set<string>>> {
  const { data, error } = await loose(sb).select('coach_id').eq('event_kind', kind).eq('event_id', eventId);
  return error ? fail(error) : { ok: true, value: new Set(((data ?? []) as Array<{ coach_id: string }>).map((r) => r.coach_id)) };
}

export interface NewDigest {
  team_id: string;
  coach_id: string;
  event_kind: DigestEventKind;
  event_id: string;
  event_name: string;
  finished_at: string;
  lines: DigestLine[];
  figures: Record<string, unknown>;
  /** The table's defaults, written out so a row reads the same whichever path made it. */
  wording: 'template';
  wording_batch_id: null;
  wording_requested_at: null;
  push_sent_at: null;
  cost_usd: 0;
  created_at: string;
}

/** Inserts, skipping a coach who already has this event's digest (the unique key): a re-run writes nothing twice. */
export async function insertDigests(sb: Sb, rows: NewDigest[]): Promise<StoreRead<number>> {
  if (rows.length === 0) return { ok: true, value: 0 };
  const { data, error } = await loose(sb).upsert(rows, { onConflict: 'event_kind,event_id,coach_id', ignoreDuplicates: true }).select('id');
  return error ? fail(error) : { ok: true, value: (data ?? []).length };
}

/** Digests written in the last day whose wording has not been asked for yet. */
export async function digestsToWord(sb: Sb, since: string, limit: number): Promise<StoreRead<DigestRow[]>> {
  const { data, error } = await loose(sb)
    .select('id, coach_id, event_kind, event_name, lines')
    .eq('wording', 'template')
    .is('wording_requested_at', null)
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(limit);
  return error ? fail(error) : { ok: true, value: (data ?? []) as DigestRow[] };
}

/**
 * What wording requested since `since` (the start of the UTC day) cost or has reserved. Read a page at a time, so a day with more than
 * a page of requested rows is still counted whole (at the default $1 cap a day holds about 50).
 */
export async function spentSince(sb: Sb, since: string): Promise<StoreRead<number>> {
  const PAGE = 1000;
  let total = 0;
  // Bounded at 20 pages (20,000 requests in a day, far past any cap this cron is given); past it the sum is a floor, not the total.
  for (let page = 0; page < 20; page += 1) {
    const { data, error } = await loose(sb)
      .select('id, cost_usd')
      .gte('wording_requested_at', since)
      .order('id', { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) return fail(error);
    const rows = (data ?? []) as Array<{ cost_usd: number | string }>;
    total += rows.reduce((sum, r) => sum + Number(r.cost_usd || 0), 0);
    if (rows.length < PAGE) break;
  }
  return { ok: true, value: total };
}

/**
 * Claims digests for wording: template rows not yet asked for become `pending`, with the request time and the cost reserved, in one
 * conditional update. Only the ids that come back were claimed by this run; a run that overlaps it claims none of them, so no digest
 * is sent to the model twice.
 */
export async function claimForWording(sb: Sb, ids: string[], at: string, reserveUsd: number): Promise<StoreRead<string[]>> {
  if (ids.length === 0) return { ok: true, value: [] };
  const { data, error } = await loose(sb)
    .update({ wording: 'pending', wording_requested_at: at, cost_usd: reserveUsd })
    .in('id', ids)
    .eq('wording', 'template')
    .is('wording_requested_at', null)
    .select('id');
  return error ? fail(error) : { ok: true, value: ((data ?? []) as Array<{ id: string }>).map((r) => r.id) };
}

/**
 * Digests the model may not word (their coach or a player they name has not allowed CoachHelm to use Anthropic): settled on the
 * template for good, at no cost, in one conditional update. `wording_requested_at` is set so `digestsToWord` never reads them again
 * (they would otherwise be re-read every tick for a day and could fill its window ahead of digests that may be worded); nothing was
 * sent, so `cost_usd` stays 0 and the day's spend is unchanged.
 */
export async function settleWithoutModel(sb: Sb, ids: string[], at: string): Promise<StoreRead<number>> {
  if (ids.length === 0) return { ok: true, value: 0 };
  const { data, error } = await loose(sb)
    .update({ wording_requested_at: at, wording_settled_at: at, cost_usd: 0 })
    .in('id', ids)
    .eq('wording', 'template')
    .is('wording_requested_at', null)
    .select('id');
  return error ? fail(error) : { ok: true, value: (data ?? []).length };
}

/** Records the batch that carries claimed digests. */
export async function setWordingBatch(sb: Sb, ids: string[], batchId: string): Promise<StoreRead<true>> {
  const { error } = await loose(sb).update({ wording_batch_id: batchId }).in('id', ids).eq('wording', 'pending').is('wording_batch_id', null);
  return error ? fail(error) : { ok: true, value: true };
}

/** A refused batch: the claimed digests go back to the template, unreserved, to be asked for again on a later tick. */
export async function releaseWording(sb: Sb, ids: string[]): Promise<StoreRead<true>> {
  const { error } = await loose(sb)
    .update({ wording: 'template', wording_requested_at: null, cost_usd: 0 })
    .in('id', ids)
    .eq('wording', 'pending')
    .is('wording_batch_id', null);
  return error ? fail(error) : { ok: true, value: true };
}

/**
 * Pending digests with no batch id, claimed before `before`: a run stopped between the claim and recording the batch, or the batch was
 * created and its id could not be written. They keep the template's words for good: `wording_requested_at` stays set, so they are never
 * asked for again (the batch may have run), and the reservation stays on the day it was made.
 */
export async function sweepStaleClaims(sb: Sb, before: string, settledAt: string): Promise<StoreRead<number>> {
  const { data, error } = await loose(sb)
    .update({ wording: 'template', wording_settled_at: settledAt })
    .eq('wording', 'pending')
    .is('wording_batch_id', null)
    .lt('wording_requested_at', before)
    .select('id');
  return error ? fail(error) : { ok: true, value: (data ?? []).length };
}

/** Marks a digest pushed only if no run has yet: true when this run claimed it and should send. */
export async function claimPush(sb: Sb, id: string, at: string): Promise<StoreRead<boolean>> {
  const { data, error } = await loose(sb).update({ push_sent_at: at }).eq('id', id).is('push_sent_at', null).select('id');
  return error ? fail(error) : { ok: true, value: (data ?? []).length > 0 };
}

/** Deletes digests created before `before` (30 days back): the card shows the last 7 days, so older rows serve nothing. */
export async function pruneDigests(sb: Sb, before: string): Promise<StoreRead<number>> {
  const { data, error } = await loose(sb).delete().lt('created_at', before).select('id');
  return error ? fail(error) : { ok: true, value: (data ?? []).length };
}

export async function updateDigest(sb: Sb, id: string, patch: Partial<Pick<DigestRow, 'lines' | 'wording' | 'wording_batch_id' | 'wording_requested_at' | 'push_sent_at'>> & { cost_usd?: number; wording_settled_at?: string }): Promise<StoreRead<true>> {
  const { error } = await loose(sb).update(patch).eq('id', id);
  return error ? fail(error) : { ok: true, value: true };
}

/** Digests written in the last day that have not been pushed. */
export async function digestsToPush(sb: Sb, since: string, limit = 200): Promise<StoreRead<DigestRow[]>> {
  const { data, error } = await loose(sb)
    .select('id, team_id, coach_id, event_name, lines, wording, wording_requested_at')
    .is('push_sent_at', null)
    .gte('created_at', since)
    .limit(limit);
  return error ? fail(error) : { ok: true, value: (data ?? []) as DigestRow[] };
}
