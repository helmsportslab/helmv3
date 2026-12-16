import { isTransientNetworkErrorMessage } from '@/lib/transient-network-error';

/**
 * A PostgREST call that failed before the database ran it.
 *
 * The 2026-12-15 auto-save incident (Sentry JAVASCRIPT-NEXTJS-1NN): PostgREST
 * answered POST /rest/v1/rpc/save_partial_round_atomic with 503 "Service
 * temporarily unavailable." after about ten seconds, and Postgres logged no
 * entry for the call at all, so the function never started. The next save
 * sixteen seconds later went through. Retrying that class inside the same
 * request is safe exactly because nothing ran: there is no half-done work to
 * repeat.
 *
 * Matched:
 *   HTTP 502 / 503 / 504 ... the gateway or PostgREST could not reach Postgres
 *   PGRST000 ............... could not connect to the database
 *   PGRST001 ............... internal database connection error
 *   PGRST002 ............... could not load the schema cache
 *   PGRST003 ............... timed out acquiring a pool connection
 *   transport failures ..... the fetch itself never got a response
 *
 * Deliberately NOT matched: 57014 (statement timeout). That one means the
 * statement started and was cancelled; it rolled back, but it is a slow query,
 * not a blip, and running it again at once only adds load.
 *
 * One caveat for callers: a 504 (and a transport failure) can, rarely, arrive
 * after the database committed. Callers retrying a write must therefore send
 * a guard that makes a second copy harmless (an optimistic-lock token, an
 * idempotency key, or a full-snapshot replace that is the same either way).
 */
export const TRANSIENT_POSTGREST_CODES = new Set(['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003']);
export const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

export interface PostgrestErrorLike {
  code?: string | null;
  message?: string | null;
}

export interface PostgrestResultLike {
  error: PostgrestErrorLike | null;
  status?: number | null;
}

export function isTransientPostgrestFailure(result: PostgrestResultLike): boolean {
  const { error, status } = result;
  if (!error) return false;
  if (error.code && TRANSIENT_POSTGREST_CODES.has(error.code)) return true;
  if (typeof status === 'number' && TRANSIENT_HTTP_STATUSES.has(status)) return true;
  const message = error.message ?? '';
  return (
    isTransientNetworkErrorMessage(message) ||
    /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket hang up/i.test(message)
  );
}

export interface TransientRetryOptions {
  /** Wait before each retry; its length is the number of retries. */
  delaysMs: readonly number[];
  /**
   * No retry STARTS once this long has passed since the first attempt began.
   * A stalled PostgREST answers only after its pool timeout (about ten
   * seconds), so this keeps a chain of stalls from holding the request open.
   */
  budgetMs: number;
  /** Clock and sleep, injectable for tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface TransientAttempt {
  code: string | null;
  status: number | null;
  message: string | null;
  elapsedMs: number;
}

export interface TransientRetryOutcome<R> {
  result: R;
  /** One entry per transient failure that was retried or ended the chain. */
  failures: TransientAttempt[];
  /** Total attempts made, the successful or final one included. */
  attempts: number;
  /** The last result was still transient and no retry was left (count or budget). */
  exhausted: boolean;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `attempt`, retrying only transient PostgREST failures, with the given
 * backoff and inside the given budget. Any other result (success, a real
 * database error, a function's own `{success:false}` payload) is returned
 * after the attempt that produced it. A thrown error is not caught.
 */
export async function withTransientPostgrestRetry<R extends PostgrestResultLike>(
  attempt: () => PromiseLike<R>,
  options: TransientRetryOptions,
): Promise<TransientRetryOutcome<R>> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const started = now();
  const failures: TransientAttempt[] = [];
  let attempts = 0;

  for (let retry = 0; ; retry++) {
    const result = await attempt();
    attempts++;
    if (!isTransientPostgrestFailure(result)) {
      return { result, failures, attempts, exhausted: false };
    }
    failures.push({
      code: result.error?.code ?? null,
      status: typeof result.status === 'number' ? result.status : null,
      message: result.error?.message ?? null,
      elapsedMs: now() - started,
    });
    const delay = options.delaysMs[retry];
    if (delay === undefined || now() - started + delay > options.budgetMs) {
      return { result, failures, attempts, exhausted: true };
    }
    await sleep(delay);
  }
}
