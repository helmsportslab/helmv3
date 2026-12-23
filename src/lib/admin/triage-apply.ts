/**
 * Triage — apply.
 *
 * Extracted from `scripts/coachhelm/run-triage.ts` so both the CLI's `--apply` flag and
 * the `selfheal-triage` Vercel cron (`src/app/api/cron/selfheal-triage/route.ts`)
 * close the closeable set through the exact same two-write mechanism.
 */
import type { AdminClient } from '@/lib/admin/triage-collect';
import type { TriageGroup, TriagePlan } from '@/lib/admin/triage-engine';

export interface TriageMemberResolution {
  /** Exact count of `admin_events` rows actually flipped `resolved = true`
   *  (a fingerprint can back more than one unresolved row). Always 0 for a
   *  `rel:` reliability-signal member — there is no row to flip, only the
   *  ledger. */
  rowsResolved: number;
  ledger: 'recorded' | 'declined' | 'failed';
}

/** A triage member as the close needs it. */
export interface TriageMemberRef {
  key: string;
  origin: string;
  lastSeen: string;
}

/** One member to close, with the note (and optional fixing SHA) its ledger row records. */
export interface TriageCloseItem {
  member: TriageMemberRef;
  reason: string;
  fixedInSha?: string;
}

/**
 * Close one member of a group — BOTH writes, never just the first.
 *
 * `admin_events.resolved` is per-ROW and only hides what exists now; the next
 * occurrence arrives as a fresh unresolved row with no memory anything was
 * ever decided. `admin_auto_resolve_error_fingerprint` is what makes a
 * recurrence read as a REGRESSION instead of a new bug, and it refuses to
 * downgrade a human's `manual` resolution. Measured 2026-08-27: 12
 * fingerprints resolved with the bare UPDATE alone and the ledger held zero
 * rows.
 *
 * For more than one member use `resolveTriageMembers`: the same two writes,
 * with the ledger writes in one round trip.
 */
export async function resolveTriageMember(
  admin: AdminClient,
  member: TriageMemberRef,
  reason: string,
  /**
   * The commit that fixed it, for an `ALREADY FIXED` close. Optional because
   * the Vercel cron cannot produce one — a Vercel function carries no git
   * checkout, so it cannot run `git merge-base --is-ancestor` to prove a named
   * SHA actually shipped, and triage-contract.md STEP 4 therefore reserves the
   * SHA-bearing close for the `npm run triage` operator path. The RPC has
   * always taken `p_fixed_in_sha` (see the live signature in `pg_proc`); this
   * argument was simply never passed, so every ledger row this module wrote
   * recorded a NULL `fixed_in_sha` and a recurrence could not be traced back
   * to the change that was supposed to have fixed it.
   */
  fixedInSha?: string,
): Promise<TriageMemberResolution> {
  const rowsResolved = await flipAdminEventRows(admin, member);
  if (rowsResolved === null) return { rowsResolved: 0, ledger: 'failed' };
  return { rowsResolved, ledger: await recordLedgerOne(admin, { member, reason, fixedInSha }) };
}

/**
 * The first write: flip the member's unresolved `admin_events` error rows.
 * Returns the exact count flipped, 0 for a `rel:` reliability-signal member
 * (no rows to flip, ledger only), or null when the UPDATE failed (logged; the
 * caller then skips the ledger write and reports `failed`).
 */
async function flipAdminEventRows(admin: AdminClient, member: TriageMemberRef): Promise<number | null> {
  // Reliability signals have no admin_events rows to flip — ledger only.
  if (member.origin !== 'admin_events') return 0;
  const { error, count } = await admin
    .from('admin_events')
    .update({ resolved: true, resolved_at: new Date().toISOString() }, { count: 'exact' })
    .eq('fingerprint', member.key)
    .eq('event_type', 'error')
    .eq('resolved', false);
  if (error) {
    console.error(`  resolve ${member.key} FAILED: ${error.message}`);
    return null;
  }
  return count ?? 0;
}

/** The second write for one member: `admin_auto_resolve_error_fingerprint`, one call. */
async function recordLedgerOne(admin: AdminClient, item: TriageCloseItem): Promise<TriageMemberResolution['ledger']> {
  const { data, error: rpcError } = await admin.rpc('admin_auto_resolve_error_fingerprint', {
    p_fingerprint: item.member.key,
    p_last_seen_at: item.member.lastSeen,
    p_fixed_in_sha: item.fixedInSha,
    p_note: item.reason.slice(0, 500),
  });
  if (rpcError) {
    console.error(`  ledger ${item.member.key} FAILED: ${rpcError.message}`);
    return 'failed';
  }
  return data === true ? 'recorded' : 'declined';
}

/** Items per bulk ledger call: well under PostgREST's 1,000-row response cap (one result row per item). */
export const LEDGER_BATCH_SIZE = 500;

/** PostgREST PGRST202 (no such function in the schema cache) or Postgres 42883 (undefined_function). */
function isMissingFunction(error: { code?: string | null } | null): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883';
}

/**
 * The second write for many members in one call: `admin_auto_resolve_error_fingerprints`
 * (migration 20261216153100) hands each item, in order, to the single function, each in its
 * own subtransaction, and returns one `(ord, recorded, error_message)` row per item. Same
 * outcome per member, and the same `ledger … FAILED` log line, as `recordLedgerOne`.
 * Until that migration is applied (PGRST202 / 42883) it falls back to one call per item.
 */
async function recordLedgerMany(admin: AdminClient, items: readonly TriageCloseItem[]): Promise<TriageMemberResolution['ledger'][]> {
  const out: TriageMemberResolution['ledger'][] = [];
  for (let start = 0; start < items.length; start += LEDGER_BATCH_SIZE) {
    const batch = items.slice(start, start + LEDGER_BATCH_SIZE);
    const { data, error } = await admin.rpc('admin_auto_resolve_error_fingerprints', {
      p_items: batch.map((item) => ({
        fingerprint: item.member.key,
        last_seen_at: item.member.lastSeen,
        // null, which is what an omitted p_fixed_in_sha defaulted to in the single call.
        fixed_in_sha: item.fixedInSha ?? null,
        note: item.reason.slice(0, 500),
      })),
    });
    if (isMissingFunction(error)) {
      for (const item of batch) out.push(await recordLedgerOne(admin, item));
      continue;
    }
    if (error) {
      for (const item of batch) {
        console.error(`  ledger ${item.member.key} FAILED: ${error.message}`);
        out.push('failed');
      }
      continue;
    }
    const byOrd = new Map((Array.isArray(data) ? data : []).map((row) => [row.ord, row] as const));
    batch.forEach((item, i) => {
      const row = byOrd.get(i);
      if (!row || row.error_message != null || row.recorded == null) {
        console.error(`  ledger ${item.member.key} FAILED: ${row?.error_message ?? 'no result for this item'}`);
        out.push('failed');
        return;
      }
      out.push(row.recorded === true ? 'recorded' : 'declined');
    });
  }
  return out;
}

/**
 * Close many members — BOTH writes for each, exactly as `resolveTriageMember`
 * does for one, but the ledger writes go in one round trip
 * (`admin_auto_resolve_error_fingerprints`) instead of one per member
 * (Sentry JAVASCRIPT-NEXTJS-T9). Every member's UPDATE runs first, in order; a
 * member whose UPDATE failed gets no ledger write and reports `failed`, as
 * before. Results are in the order of `items`.
 *
 * Exported so the cron route's own STEP-4 resolver (an analysis-driven close,
 * not a plan.closeable close) reuses this exact mechanism instead of
 * re-implementing the two-write shape a second time.
 */
export async function resolveTriageMembers(admin: AdminClient, items: readonly TriageCloseItem[]): Promise<TriageMemberResolution[]> {
  const results: TriageMemberResolution[] = [];
  const ledgerItems: TriageCloseItem[] = [];
  const ledgerAt: number[] = [];
  for (const item of items) {
    const rowsResolved = await flipAdminEventRows(admin, item.member);
    if (rowsResolved === null) {
      results.push({ rowsResolved: 0, ledger: 'failed' });
      continue;
    }
    ledgerAt.push(results.length);
    ledgerItems.push(item);
    results.push({ rowsResolved, ledger: 'failed' });
  }
  if (ledgerItems.length) {
    const ledgers = await recordLedgerMany(admin, ledgerItems);
    ledgerAt.forEach((at, i) => {
      results[at]!.ledger = ledgers[i] ?? 'failed';
    });
  }
  return results;
}

export interface ApplyPlanResult {
  rowsResolved: number;
  ledgerRecorded: number;
  ledgerDeclined: number;
}

/**
 * Close what the plan says is closeable, every member of every group, via
 * `resolveTriageMembers` (one ledger call for the whole plan).
 */
export async function applyPlan(admin: AdminClient, plan: TriagePlan): Promise<ApplyPlanResult> {
  let rowsResolved = 0;
  let ledgerRecorded = 0;
  let ledgerDeclined = 0;

  const items = plan.closeable.flatMap((group) => group.members.map((member) => ({ member, reason: `triage: ${group.reason}` })));
  for (const result of await resolveTriageMembers(admin, items)) {
    rowsResolved += result.rowsResolved;
    if (result.ledger === 'recorded') ledgerRecorded += 1;
    else if (result.ledger === 'declined') ledgerDeclined += 1;
  }

  return { rowsResolved, ledgerRecorded, ledgerDeclined };
}

// Re-exported so a caller that only imports triage-apply.ts can still type a
// group without a second import.
export type { TriageGroup };
