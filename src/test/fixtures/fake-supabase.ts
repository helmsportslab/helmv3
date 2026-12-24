// Shared Supabase mock for vitest. Replaces ad-hoc per-test mocks that
// repeatedly broke on missing chain methods (e.g. .rpc, .order.limit.single).
//
// Supports:
//   - from(table).select(cols).eq/neq/in/gte/lte/is(...).order(...).limit(n).range(a,b)
//   - .or('col.eq.x,col.like.v3:%') — flat eq / neq / like / is.null disjunctions
//   - .contains(col, [values]) — array column holds every value
//   - .single() / .maybeSingle() / awaiting the builder for a list result
//   - from(table).insert(payload) / .update / .delete / .upsert(payload, {onConflict})
//     all return a thenable that resolves to { data, error, count } and supports
//     a fluent .select() chain after the write.
//   - rpc(name, args) — handler registry
//   - auth.getUser() / auth.getSession()
//
// Usage:
//   vi.mock('@/lib/supabase/server', () => ({
//     createClient: async () => createFakeSupabase({
//       user: { id: 'u1' },
//       tables: { golf_players: [{ id: 'p1', user_id: 'u1' }] },
//       rpc: { my_fn: async (args) => ({ data: [], error: null }) },
//     }),
//   }));

type Row = Record<string, unknown>;

interface FakeOptions {
  tables?: Record<string, Row[]>;
  rpc?: Record<string, (args: unknown) => Promise<{ data: unknown; error: unknown }>>;
  user?: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null;
  // Opt-in, consumed-once error injection for a SELECT read's very next
  // `.maybeSingle()`/`.single()` call against the named table — models a
  // transient read failure (a dropped connection, an unreadable row) for
  // testing a caller's fail-open/fail-closed handling, without a general
  // fault-injection parser. Cleared after the first match so a later query
  // against the same table (e.g. a retry) behaves normally again.
  queryErrors?: Record<string, unknown>;
  // Opt-in id generator for an insert that doesn't supply its own `id`.
  // Default unchanged (`fake-<random>`) so every existing caller is
  // unaffected — pass `crypto.randomUUID` when the code under test (or a
  // downstream call in the same flow) validates the id shape with
  // `isUuid()`, since `fake-<random>` is not a well-formed UUID.
  idFactory?: () => string;
}

interface QueryState {
  table: string;
  filters: Array<(row: Row) => boolean>;
  selectCols: '*' | string[];
  orderBy?: { column: string; ascending: boolean };
  limit?: number;
  rangeFrom?: number;
  rangeTo?: number;
}

// NOT NULL column defaults the real schema fills in, so fixture rows that omit
// the column still match a filter on it (e.g. `.eq('is_test', false)`, OD-03).
const COLUMN_DEFAULTS: Record<string, Row> = {
  golf_rounds: { is_test: false },
  golf_teams: { is_test: false },
  golf_players: { is_test: false },
  golf_qualifiers: { is_test: false },
};

function cell(table: string, row: Row, col: string): unknown {
  return col in row ? row[col] : COLUMN_DEFAULTS[table]?.[col];
}

function applyState(rows: Row[], state: QueryState): Row[] {
  let result = rows.filter((row) => state.filters.every((f) => f(row)));
  if (state.orderBy) {
    const { column, ascending } = state.orderBy;
    result = [...result].sort((a, b) => {
      const av = a[column];
      const bv = b[column];
      if (av === bv) return 0;
      if (av === null || av === undefined) return ascending ? -1 : 1;
      if (bv === null || bv === undefined) return ascending ? 1 : -1;
      return ascending ? (av < bv ? -1 : 1) : av < bv ? 1 : -1;
    });
  }
  if (state.rangeFrom !== undefined && state.rangeTo !== undefined) {
    result = result.slice(state.rangeFrom, state.rangeTo + 1);
  }
  if (state.limit !== undefined) {
    result = result.slice(0, state.limit);
  }
  return result;
}

class QueryBuilder<T = Row> implements PromiseLike<{ data: T[]; error: unknown }> {
  constructor(
    private readonly tables: Record<string, Row[]>,
    private state: QueryState,
    private readonly queryErrors?: Record<string, unknown>,
  ) {}

  private consumeInjectedError(): unknown | undefined {
    if (!this.queryErrors) return undefined;
    const err = this.queryErrors[this.state.table];
    if (err === undefined) return undefined;
    delete this.queryErrors[this.state.table];
    return err;
  }

  select(cols: string = '*'): this {
    this.state.selectCols =
      cols === '*' ? '*' : cols.split(',').map((c) => c.trim());
    return this;
  }
  eq(col: string, value: unknown): this {
    const { table } = this.state;
    this.state.filters.push((row) => cell(table, row, col) === value);
    return this;
  }
  neq(col: string, value: unknown): this {
    const { table } = this.state;
    this.state.filters.push((row) => cell(table, row, col) !== value);
    return this;
  }
  in(col: string, values: unknown[]): this {
    this.state.filters.push((row) => values.includes(row[col]));
    return this;
  }
  // Array column contains every given value (PostgREST `cs`), e.g.
  // `.contains('player_ids', [playerId])`.
  contains(col: string, values: unknown[]): this {
    this.state.filters.push((row) => {
      const v = row[col];
      return Array.isArray(v) && values.every((x) => v.includes(x));
    });
    return this;
  }
  gt(col: string, value: unknown): this {
    this.state.filters.push((row) => (row[col] as never) > (value as never));
    return this;
  }
  lt(col: string, value: unknown): this {
    this.state.filters.push((row) => (row[col] as never) < (value as never));
    return this;
  }
  gte(col: string, value: unknown): this {
    this.state.filters.push((row) => (row[col] as never) >= (value as never));
    return this;
  }
  lte(col: string, value: unknown): this {
    this.state.filters.push((row) => (row[col] as never) <= (value as never));
    return this;
  }
  is(col: string, value: unknown): this {
    this.state.filters.push((row) => row[col] === value);
    return this;
  }
  not(col: string, _op: string, value: unknown): this {
    this.state.filters.push((row) => row[col] !== value);
    return this;
  }
  // `.or('a.eq.x,b.like.v3:%')` — flat PostgREST disjunctions of eq / neq / gte /
  // like (with `%` wildcards) / is.null, the shape `applyInsightVisibility`
  // (V3_ENGINE_FILTER) chains. Anything else throws, so a test never passes
  // on a filter the fake silently ignored.
  or(filter: string): this {
    const { table } = this.state;
    const clauses = filter.split(',').map((raw) => {
      const m = /^([^.]+)\.(eq|neq|gte|like|is)\.(.*)$/.exec(raw.trim());
      if (!m) throw new Error(`fake-supabase: unsupported .or() clause "${raw}"`);
      const [, col, op, value] = m as unknown as [string, string, string, string];
      if (op === 'is') {
        if (value !== 'null') throw new Error(`fake-supabase: unsupported .or() clause "${raw}"`);
        return (row: Row) => cell(table, row, col) == null;
      }
      if (op === 'gte') {
        return (row: Row) => {
          const v = cell(table, row, col);
          return v != null && String(v) >= value;
        };
      }
      if (op === 'like') {
        const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*');
        const re = new RegExp(`^${escaped}$`);
        return (row: Row) => {
          const v = cell(table, row, col);
          return typeof v === 'string' && re.test(v);
        };
      }
      return (row: Row) => {
        const v = cell(table, row, col);
        const same = v != null && String(v) === value;
        return op === 'eq' ? same : !same;
      };
    });
    this.state.filters.push((row) => clauses.some((c) => c(row)));
    return this;
  }
  order(column: string, opts?: { ascending?: boolean }): this {
    this.state.orderBy = { column, ascending: opts?.ascending ?? true };
    return this;
  }
  limit(n: number): this {
    this.state.limit = n;
    return this;
  }
  range(from: number, to: number): this {
    this.state.rangeFrom = from;
    this.state.rangeTo = to;
    return this;
  }
  async single(): Promise<{ data: T | null; error: unknown }> {
    const injected = this.consumeInjectedError();
    if (injected !== undefined) return { data: null, error: injected };
    const rows = applyState(this.tables[this.state.table] ?? [], this.state);
    if (rows.length === 0) {
      return { data: null, error: { code: 'PGRST116', message: 'No rows' } };
    }
    if (rows.length > 1) {
      return { data: null, error: { code: 'PGRST117', message: 'Multiple rows' } };
    }
    return { data: rows[0] as T, error: null };
  }
  async maybeSingle(): Promise<{ data: T | null; error: unknown }> {
    const injected = this.consumeInjectedError();
    if (injected !== undefined) return { data: null, error: injected };
    const rows = applyState(this.tables[this.state.table] ?? [], this.state);
    return { data: (rows[0] as T) ?? null, error: null };
  }
  then<R1 = { data: T[]; error: unknown; count: number }, R2 = never>(
    onfulfilled?: ((v: { data: T[]; error: unknown; count: number }) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    const rows = applyState(this.tables[this.state.table] ?? [], this.state);
    // `count` mirrors select(..., { count: 'exact' }) — callers that don't
    // request a count simply ignore the extra property.
    return Promise.resolve({ data: rows as T[], error: null, count: rows.length }).then(
      onfulfilled ?? undefined,
      onrejected ?? undefined,
    );
  }
}

class WriteBuilder implements PromiseLike<{ data: Row[] | null; error: unknown; count?: number }> {
  private filters: Array<(row: Row) => boolean> = [];

  constructor(
    private readonly tables: Record<string, Row[]>,
    private readonly table: string,
    private readonly op: 'insert' | 'update' | 'upsert' | 'delete',
    private readonly payload: unknown,
    private readonly opts?: { onConflict?: string; ignoreDuplicates?: boolean },
    private readonly idFactory?: () => string,
  ) {}

  // A jsonb column is compared by its contents: PostgREST casts the text sent to jsonb.
  eq(col: string, value: unknown): this {
    this.filters.push((row) => {
      const held = row[col];
      return held !== null && typeof held === 'object' && typeof value === 'string' ? JSON.stringify(held) === value : held === value;
    });
    return this;
  }
  in(col: string, values: unknown[]): this {
    this.filters.push((row) => values.includes(row[col]));
    return this;
  }
  is(col: string, value: unknown): this {
    this.filters.push((row) => row[col] === value);
    return this;
  }
  // `.lt(col, v)` on an update or delete (the Ask digest cron's sweep and 30-day prune). Compared as the read builder compares.
  lt(col: string, value: unknown): this {
    this.filters.push((row) => (row[col] as never) < (value as never));
    return this;
  }
  // `.lte(col, v)` on an update (the bell reads a chat's rows up to the line that was read).
  lte(col: string, value: unknown): this {
    this.filters.push((row) => (row[col] as never) <= (value as never));
    return this;
  }
  // `.not(col, 'in', '(1,2,3)')` — the shape savePartialRound's orphan trim
  // uses on a delete. PostgREST encodes the list as a parenthesised string,
  // so parse that; any other operator negates plain equality.
  not(col: string, op: string, value: unknown): this {
    if (op === 'in') {
      const list = String(value).replace(/^\(|\)$/g, '').split(',').map((s) => s.trim());
      this.filters.push((row) => !list.includes(String(row[col])));
      return this;
    }
    this.filters.push((row) => row[col] !== value);
    return this;
  }
  select(_cols: string = '*'): this {
    return this;
  }
  async single(): Promise<{ data: Row | null; error: unknown }> {
    const { data, error } = await this.run();
    if (error) return { data: null, error };
    const list = data ?? [];
    return { data: list[0] ?? null, error: null };
  }
  // .maybeSingle() — shipped in upsert.ts with the 2026-05-23 P0-3 race
  // fix to differentiate "no rows" (existing-row case under
  // ignoreDuplicates) from a hard error. Same semantics as single but
  // never throws when empty.
  async maybeSingle(): Promise<{ data: Row | null; error: unknown }> {
    const { data, error } = await this.run();
    if (error) return { data: null, error };
    const list = data ?? [];
    return { data: list[0] ?? null, error: null };
  }

  private async run(): Promise<{ data: Row[] | null; error: unknown; count: number }> {
    const list = (this.tables[this.table] ??= []);
    const result: Row[] = [];
    if (this.op === 'insert' || this.op === 'upsert') {
      const incoming = Array.isArray(this.payload) ? (this.payload as Row[]) : [this.payload as Row];
      for (const row of incoming) {
        if (this.op === 'upsert' && this.opts?.onConflict) {
          const conflictCols = this.opts.onConflict.split(',').map((s) => s.trim());
          const existingIdx = list.findIndex((r) => conflictCols.every((c) => r[c] === row[c]));
          if (existingIdx >= 0) {
            // ON CONFLICT DO NOTHING: the stored row stands and isn't returned.
            if (this.opts.ignoreDuplicates) continue;
            list[existingIdx] = { ...list[existingIdx], ...row };
            result.push(list[existingIdx]);
            continue;
          }
        }
        // Auto-generate an id when not supplied — mirrors Postgres
        // DEFAULT gen_random_uuid() conventions used by golf_* tables.
        const enriched: Row =
          row.id === undefined
            ? { ...row, id: this.idFactory ? this.idFactory() : `fake-${Math.random().toString(36).slice(2, 10)}` }
            : row;
        list.push(enriched);
        result.push(enriched);
      }
    } else if (this.op === 'update') {
      for (const row of list) {
        if (this.filters.every((f) => f(row))) {
          Object.assign(row, this.payload as Row);
          result.push(row);
        }
      }
    } else if (this.op === 'delete') {
      for (let i = list.length - 1; i >= 0; i--) {
        const row = list[i];
        if (row !== undefined && this.filters.every((f) => f(row))) {
          result.push(row);
          list.splice(i, 1);
        }
      }
    }
    return { data: result, error: null, count: result.length };
  }

  then<R1 = { data: Row[] | null; error: unknown; count?: number }, R2 = never>(
    onfulfilled?: ((v: { data: Row[] | null; error: unknown; count?: number }) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.run().then(onfulfilled ?? undefined, onrejected ?? undefined);
  }
}

export function createFakeSupabase(opts: FakeOptions = {}) {
  const tables = opts.tables ?? {};
  const rpcHandlers = opts.rpc ?? {};
  const user = opts.user ?? null;
  // Own mutable copy: consuming an injected error must not mutate the
  // caller's original `opts.queryErrors` object between test runs.
  const queryErrors = opts.queryErrors ? { ...opts.queryErrors } : undefined;
  const idFactory = opts.idFactory;
  return {
    from(table: string) {
      return {
        select: (cols?: string) =>
          new QueryBuilder(
            tables,
            {
              table,
              filters: [],
              selectCols: cols && cols !== '*' ? cols.split(',').map((c) => c.trim()) : '*',
            },
            queryErrors,
          ),
        insert: (payload: unknown) => new WriteBuilder(tables, table, 'insert', payload, undefined, idFactory),
        update: (payload: unknown) => new WriteBuilder(tables, table, 'update', payload, undefined, idFactory),
        upsert: (payload: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }) =>
          new WriteBuilder(tables, table, 'upsert', payload, options, idFactory),
        delete: () => new WriteBuilder(tables, table, 'delete', null, undefined, idFactory),
      };
    },
    rpc(name: string, args: unknown) {
      const handler = rpcHandlers[name];
      if (!handler) {
        return Promise.resolve({
          data: null,
          // PostgREST's own answer for a function the schema does not have, so code
          // that falls back when a function is not applied yet (golf_player_profiles)
          // takes that path here too.
          error: { code: 'PGRST202', message: `rpc ${name} not registered in fake-supabase` },
        });
      }
      return handler(args);
    },
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getSession: async () => ({
        data: { session: user ? { user, access_token: 'fake-token' } : null },
        error: null,
      }),
    },
  };
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>;
