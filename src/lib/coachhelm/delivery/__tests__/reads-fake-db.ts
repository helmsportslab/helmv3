/**
 * A small filtering stand-in for the database, for the tests that prove what a player's own sign-in reads. `session(user)`
 * answers `golf_coach_insights` as the database will once players have no policy on it: a player gets no rows, whoever
 * else asks gets them all. `server` answers every row, and records each query so a test can check it was scoped.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';

type Row = Record<string, unknown>;
export interface Query {
  client: 'session' | 'server';
  table: string;
  op: 'select' | 'insert' | 'update';
  eq: Record<string, unknown>;
  payload?: Row;
}

interface ReadsFakeDb {
  queries: Query[];
  session: (user: { id: string; coach?: boolean } | null) => SupabaseClient<Database>;
  server: SupabaseClient<Database>;
  /** Every query on the reads table made with the server's client. */
  serverReads: () => Query[];
}

/** `failing`: tables whose reads answer with an error. */
export function readsFakeDb(tables: Record<string, Row[]>, failing: readonly string[] = []): ReadsFakeDb {
  const queries: Query[] = [];
  const client = (kind: Query['client'], user: { id: string; coach?: boolean } | null): SupabaseClient<Database> => {
    const from = (table: string) => {
      const q: Query = { client: kind, table, op: 'select', eq: {} };
      queries.push(q);
      const tests: Array<(r: Row) => boolean> = [];
      const hidden = kind === 'session' && table === 'golf_coach_insights' && !user?.coach;
      const answer = () => (q.op === 'insert' ? [{ id: 'new-row', ...q.payload }] : hidden ? [] : (tables[table] ?? []).filter((r) => tests.every((t) => t(r))));
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'or', 'not', 'order', 'limit', 'range', 'gt', 'gte', 'lte', 'abortSignal']) b[m] = () => b;
      b.eq = (k: string, v: unknown) => {
        q.eq[k] = v;
        tests.push((r) => !(k in r) || r[k] === v);
        return b;
      };
      b.neq = (k: string, v: unknown) => (tests.push((r) => r[k] !== v), b);
      b.is = (k: string, v: unknown) => (tests.push((r) => (r[k] ?? null) === v), b);
      b.in = (k: string, vs: unknown[]) => {
        if (vs.length === 1) q.eq[k] = vs[0];
        tests.push((r) => !(k in r) || vs.includes(r[k]));
        return b;
      };
      b.insert = (payload: Row) => ((q.op = 'insert'), (q.payload = payload), b);
      b.update = (payload: Row) => ((q.op = 'update'), (q.payload = payload), b);
      const failed = failing.includes(table) ? { data: null, error: { code: 'XX000', message: 'read failed' } } : null;
      b.maybeSingle = async () => failed ?? { data: answer()[0] ?? null, error: null };
      b.single = b.maybeSingle;
      b.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(failed ?? { data: answer(), error: null }).then(ok, no);
      return b;
    };
    return { auth: { getUser: async () => ({ data: { user }, error: null }) }, from, rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseClient<Database>;
  };
  return {
    queries,
    session: (user: { id: string; coach?: boolean } | null) => client('session', user),
    server: client('server', null),
    serverReads: () => queries.filter((q) => q.client === 'server' && q.table === 'golf_coach_insights'),
  };
}

export const ME = 'player-me';
export const MATE = 'player-mate';
export const MY_USER = 'user-me';

/** One read, open and drawable unless told otherwise. */
export function read(id: string, over: Row = {}): Row {
  return {
    id,
    player_id: ME,
    team_id: 'team-1',
    category: 'putting',
    insight_type: 'putt_distance',
    title: `Title ${id}`,
    content: `Content ${id}.`,
    signature: `v3:x:${id}`,
    evidence: {
      metric: `putts_made_${id}_pct`,
      metric_label: id,
      unit: 'percent',
      your_value: 40,
      comparison_value: 60,
      comparison_source: 'pga_baseline',
      strokes_impact: 1.2,
      strokes_impact_method: 'peer_delta',
      confidence: 0.8,
      sample_n: 40,
    },
    metadata: null,
    lifecycle_state: 'detected',
    status: 'active',
    priority: 'medium',
    dismissed: false,
    acknowledged_at: null,
    resolved_at: null,
    outcome_status: null,
    outcome_measured_at: null,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    drill_attachments: null,
    ...over,
  };
}
