import 'server-only';
import { describeError } from '@/lib/utils/describe-error';

/**
 * Batched database helpers for the Gmail ingest cron
 * (`src/app/api/cron/ingest-gmail-replies/route.ts`).
 *
 * That cron used to make one request per message (crm_replies /
 * crm_unmatched_inbound upserts, crm_contact_log inserts) and one per unknown
 * sender (the case-insensitive crm_coaches lookup) — Sentry N+1
 * JAVASCRIPT-NEXTJS-TG. These helpers keep every per-row answer the same and
 * make the requests per batch instead.
 */

/** Senders per case-insensitive lookup request. 100 senders at most per run (the route's cap), so two requests at most. */
export const CASE_INSENSITIVE_CHUNK = 50;

/** Rows per bulk write. Each row can carry a whole message body, so the request stays small. */
export const WRITE_BATCH_SIZE = 20;

interface CoachEmailRow {
  id: string;
  email: string | null;
}

type CoachLookupResult = PromiseLike<{ data: CoachEmailRow[] | null; error: { message: string } | null }>;

/** The one query shape the lookup needs, so a test can hand in a small fake. */
export interface CoachLookupClient {
  from(table: 'crm_coaches'): {
    select(columns: 'id, email'): {
      filter(column: 'email', operator: 'ilike(any)', value: string): {
        limit(count: number): CoachLookupResult;
      };
    };
  };
}

/**
 * Neutralise LIKE metacharacters so an address is matched literally.
 * `_` is legal and common in email local-parts (`john_smith@x.edu`) and would
 * otherwise act as a single-character wildcard. Correctness does not depend on
 * this — every hit is re-verified by exact compare — but without it a lookup
 * can pull unrelated rows.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * A PostgREST `ilike(any)` list: `{"p1","p2"}`. Every element is double-quoted
 * with `\` and `"` escaped, so a comma, brace or quote in a From header (the
 * one field a stranger fully controls) stays inside its own element and can
 * never end the list or add a filter. Checked against PostgREST on staging
 * 2026-12-16: an upper-cased address matched its row, a `_` escaped by
 * `escapeLikePattern` stayed literal, and an element holding `,"}{\` was read
 * without error.
 */
export function ilikeAnyList(patterns: readonly string[]): string {
  return `{${patterns.map((p) => `"${p.replace(/[\\"]/g, (c) => `\\${c}`)}"`).join(',')}}`;
}

/**
 * Map each lowercased sender to a crm_coaches id, case-insensitively, in one
 * request per `CASE_INSENSITIVE_CHUNK` senders (it was one `.ilike()` request
 * per sender). Every hit is re-verified with an exact lowercase `===` compare,
 * as before, so a wide pattern can never produce a wrong match. A failed chunk
 * throws: going on would file those coaches' replies as mail from strangers.
 */
export async function resolveCoachIdsCaseInsensitive(
  supabase: CoachLookupClient,
  senders: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const chunks: string[][] = [];
  for (let i = 0; i < senders.length; i += CASE_INSENSITIVE_CHUNK) {
    chunks.push(senders.slice(i, i + CASE_INSENSITIVE_CHUNK));
  }
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await supabase
        .from('crm_coaches')
        .select('id, email')
        .filter('email', 'ilike(any)', ilikeAnyList(chunk.map(escapeLikePattern)))
        .limit(1000);
      if (error) throw new Error(`Coach lookup failed: ${describeError(error)}`);
      return { chunk, rows: data ?? [] };
    }),
  );
  for (const { chunk, rows } of results) {
    const wanted = new Set(chunk);
    for (const row of rows) {
      const lower = row.email?.toLowerCase();
      if (lower && wanted.has(lower) && !out.has(lower)) out.set(lower, row.id);
    }
  }
  return out;
}

/**
 * Write `items` in bulk, `batchSize` rows per request, and count the rows
 * written. A bulk write is one statement, so it lands whole or not at all; when
 * one fails, that batch is written again row by row with `writeOne`, which
 * logs its own failures. So a single bad row costs only itself, exactly as
 * when every row was its own request, and the count is the same.
 *
 * A failed answer does not prove the statement was rejected: the insert can
 * commit and its reply be lost (a reset connection, a gateway timeout). For
 * plain inserts with no unique key to catch a second copy, pass `unwritten`:
 * before the row-by-row retry it re-reads which of the batch's rows are still
 * missing, and only those are written. If that re-read fails, the batch is left
 * for the next run (whose own dedupe read sees whatever did land) rather than
 * risk writing a row twice.
 */
export async function writeInBatches<I>(
  items: readonly I[],
  opts: {
    batchSize?: number;
    writeMany: (batch: readonly I[]) => PromiseLike<{ error: unknown }>;
    writeOne: (item: I) => Promise<boolean>;
    /** The batch's rows not yet written, read again after a failed bulk write. Throws when it can't tell. */
    unwritten?: (batch: readonly I[]) => Promise<readonly I[]>;
    /** Told when `unwritten` threw and the batch was skipped. */
    onSkipped?: (batch: readonly I[], error: unknown) => Promise<void> | void;
  },
): Promise<number> {
  const size = Math.max(1, opts.batchSize ?? WRITE_BATCH_SIZE);
  let written = 0;
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size);
    const { error } = await opts.writeMany(batch);
    if (!error) {
      written += batch.length;
      continue;
    }
    let retry: readonly I[] = batch;
    if (opts.unwritten) {
      try {
        retry = await opts.unwritten(batch);
      } catch (err) {
        await opts.onSkipped?.(batch, err);
        continue;
      }
      // Rows the failed-looking bulk write did land are written: count them.
      written += batch.length - retry.length;
    }
    for (const item of retry) {
      if (await opts.writeOne(item)) written += 1;
    }
  }
  return written;
}
