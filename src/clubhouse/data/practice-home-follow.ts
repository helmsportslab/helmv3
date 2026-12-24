import 'server-only';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { ownWorkRollUp } from '@/lib/golf/practice-followup';
import { chLogServer } from '../lib/track-server';
import type { ChPracticeFollow } from './practice-home-shape';

type Sb = Parameters<typeof practiceTables>[0];
type Answer<T> = { data: T[] | null; error: { code?: string; message: string } | null; count?: number | null };

/**
 * How many plans one read names. Small enough that a chunk's rows stay under PostgREST's 1,000-row cap (a plan has at most a
 * roster's opens, and a roster's own-work lines for every version it published), and each read also asks for its exact count:
 * a chunk the cap cut short is a failed read, never a smaller figure (helm-supabase).
 */
const OPENS_CHUNK = 20;
const LINES_CHUNK = 5;
/** Past plans whose own work Home reads: the newest, as the list shows them. */
export const FOLLOW_PAST_CAP = 20;

const chunked = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/**
 * Every chunk's rows, or null: the first error (a missing table is not one: it leaves the line off without a log), or a chunk
 * whose exact count is more than the rows that came back (the row cap cut it short).
 */
export async function readAll<T>(ids: string[], size: number, read: (part: string[]) => PromiseLike<Answer<T>>, what: string): Promise<T[] | null> {
  if (!ids.length) return [];
  const answers = await Promise.all(chunked(ids, size).map((part) => read(part)));
  const failed = answers.find((a) => a.error)?.error;
  if (failed) {
    if (!isPracticeMissing(failed.code ?? null)) chLogServer('practice.home', what, failed, 'practice_plans');
    return null;
  }
  if (answers.some((a) => a.count != null && a.count > (a.data ?? []).length)) {
    chLogServer('practice.home', what, { message: 'a read came back short of its count (row cap)' }, 'practice_plans');
    return null;
  }
  return answers.flatMap((a) => a.data ?? []);
}

/**
 * PRAC-8 (owner pick A, 3 Dec 2026), the pure half: one quiet line a coach row. Seen by on a published plan still to come (the
 * plan bar's count: the roster's players who opened it); own work done on a plan that is over. A count that
 * didn't read is left off (undefined), never a zero.
 */
export function rollFollow(input: {
  seenIds: string[];
  pastIds: string[];
  roster: ReadonlySet<string>;
  opens: Array<{ plan_id: string; player_id: string }> | null;
  lines: Array<{ plan_id: string; player_id: string; block_id: string; version: number }> | null;
  marks: Array<{ plan_id: string; player_id: string; block_id: string }> | null;
  liveVersion: ReadonlyMap<string, number>;
}): Map<string, ChPracticeFollow> {
  const out = new Map<string, ChPracticeFollow>();
  const put = (id: string, f: ChPracticeFollow) => out.set(id, { ...out.get(id), ...f });
  if (input.opens) {
    for (const id of input.seenIds) {
      const n = new Set(input.opens.filter((o) => o.plan_id === id && input.roster.has(o.player_id)).map((o) => o.player_id)).size;
      if (input.roster.size) put(id, { seen: { n, of: input.roster.size } });
    }
  }
  if (input.lines && input.marks) {
    for (const id of input.pastIds) {
      const v = input.liveVersion.get(id);
      const lines = input.lines.filter((l) => l.plan_id === id && l.version === v);
      if (!lines.length) continue;
      const r = ownWorkRollUp(lines, input.marks.filter((m) => m.plan_id === id), true);
      put(id, { ownWork: { done: r.done, of: r.of } });
    }
  }
  return out;
}

/**
 * The reads behind it, batched for the team, never a read a row: who opened the coming published plans, and the own-work lines,
 * marks of the newest past ones. Any read that fails leaves its line off; Home never fails for it.
 */
export async function loadRowFollow(sb: Sb, input: { seen: Array<{ id: string }>; past: Array<{ id: string; liveVersion: number | null }>; roster: ReadonlySet<string> }): Promise<Map<string, ChPracticeFollow>> {
  try {
    const db = practiceTables(sb);
    const seenIds = input.seen.map((p) => p.id);
    const past = input.past.filter((p) => p.liveVersion != null).slice(0, FOLLOW_PAST_CAP);
    const pastIds = past.map((p) => p.id);
    const [opens, lines, marks] = await Promise.all([
      readAll<{ plan_id: string; player_id: string }>(seenIds, OPENS_CHUNK, (part) => db.from('golf_practice_plan_opens').select('plan_id, player_id', { count: 'exact' }).in('plan_id', part) as unknown as PromiseLike<Answer<{ plan_id: string; player_id: string }>>, 'seen by'),
      readAll<{ plan_id: string; player_id: string; block_id: string; version: number }>(pastIds, LINES_CHUNK, (part) => db.from('golf_practice_plan_lines').select('plan_id, player_id, block_id, version', { count: 'exact' }).in('plan_id', part) as unknown as PromiseLike<Answer<{ plan_id: string; player_id: string; block_id: string; version: number }>>, 'own work'),
      readAll<{ plan_id: string; player_id: string; block_id: string }>(pastIds, LINES_CHUNK, (part) => db.from('golf_practice_plan_line_done').select('plan_id, player_id, block_id', { count: 'exact' }).in('plan_id', part) as unknown as PromiseLike<Answer<{ plan_id: string; player_id: string; block_id: string }>>, 'own work done'),
    ]);
    return rollFollow({ seenIds, pastIds, roster: input.roster, opens, lines, marks, liveVersion: new Map(past.map((p) => [p.id, p.liveVersion!])) });
  } catch (err: unknown) {
    chLogServer('practice.home', 'follow-up', err, 'practice_plans');
    return new Map();
  }
}
