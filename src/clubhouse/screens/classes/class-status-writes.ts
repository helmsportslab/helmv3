'use client';

import { createClient } from '@/lib/supabase/client';
import { heldTable } from '@/lib/supabase/held-table';
import { emptyOrUnread } from '../../data/class-day';
import type { ServerResult } from '../../lib/use-action';

/**
 * P-10 class awareness: the player's own writes (the sharing switch, "No class today", a class's status switch, tagging
 * untagged classes and exams). Browser client, RLS-scoped, exactly like the rest of Classes' writes
 * (screens/classes/writes.ts): the policies in 20261025070000 decide, these only shape the calls. The generated types do
 * not list the new tables and column until the migration is applied, so the tables are reached through `heldTable`.
 *
 * A table or column that is not there yet (the migration is held) answers as a failure the caller words.
 */

export interface ChExam {
  id: string;
  /** YYYY-MM-DD, the class zone's day. */
  on: string;
  /** "HH:MM". */
  start: string;
  end: string;
  label: string;
}

export interface ChClassStatusWrites {
  /** The sharing switch: `share_status`. Off also stops holds (the database reads it that way). */
  setShare(shareStatus: boolean): Promise<ServerResult>;
  /** "Hold during class": `hold_pushes`. Needs sharing on; the database reads a hold as off while sharing is off. */
  setHold(holdPushes: boolean): Promise<ServerResult>;
  /** Deliver now: send what was held for this player's class (the server action; best effort when called after a change that releases). */
  deliverNow(): Promise<ServerResult<{ released: number }>>;
  /** "No class today": one `off` exception for a class, or for all of today (classId null). Returns the new row ids for Undo. */
  markNoClass(input: { on: string; classId: string | null }): Promise<ServerResult<{ ids: string[] }>>;
  undoNoClass(ids: string[]): Promise<ServerResult>;
  /** "Use for class status" on one class. */
  setClassStatusEnabled(classId: string, enabled: boolean): Promise<ServerResult>;
  /** Give the classes with no term this one. */
  tagUntagged(term: string): Promise<ServerResult>;
  /** The player's exams from `fromDay`; null when the read failed (the caller keeps what it has). */
  loadExams(fromDay: string): Promise<ChExam[] | null>;
  addExam(input: { id?: string; on: string; start: string; end: string; label: string }): Promise<ServerResult<{ id: string }>>;
  removeExam(id: string): Promise<ServerResult>;
}

type Failure = { message?: string; code?: string } | null;
const fail = <T = unknown>(error: Failure): ServerResult<T> => ({ success: false, error: error?.message || 'failed' });
const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

/**
 * Deliver now: send what was held for the signed-in player's class. A plain function (no team or player needed) so the Bell's row
 * and the Classes panel share it. Loaded on demand: the action pulls in server code the browser bundle (and a test) should only
 * meet when it is used.
 */
export async function deliverHeldNow(): Promise<ServerResult<{ released: number }>> {
  const { releaseMyHeldPushes } = await import('@/app/golf/actions/class-status');
  const r = await releaseMyHeldPushes();
  return r.success ? { success: true, data: { released: r.data?.released ?? 0 } } : { success: false, error: r.error };
}

export function createLiveClassStatusWrites(ctx: { playerId: string; teamId: string }): ChClassStatusWrites {
  const sb = createClient();
  return {
    async setShare(shareStatus) {
      const { error } = await heldTable(sb, 'golf_player_class_settings').upsert(
        { player_id: ctx.playerId, share_status: shareStatus, updated_at: new Date().toISOString() },
        { onConflict: 'player_id' },
      );
      return error ? fail(error) : { success: true };
    },

    async setHold(holdPushes) {
      const { error } = await heldTable(sb, 'golf_player_class_settings').upsert(
        { player_id: ctx.playerId, hold_pushes: holdPushes, updated_at: new Date().toISOString() },
        { onConflict: 'player_id' },
      );
      return error ? fail(error) : { success: true };
    },

    deliverNow: deliverHeldNow,

    async markNoClass({ on, classId }) {
      const { data, error } = await heldTable(sb, 'golf_class_exceptions')
        .insert({ team_id: ctx.teamId, player_id: ctx.playerId, class_id: classId, kind: 'off', starts_on: on, ends_on: on })
        .select('id');
      if (error) return fail(error);
      const ids = Array.isArray(data) ? (data as Array<{ id: string }>).map((r) => r.id) : [];
      return ids.length ? { success: true, data: { ids } } : { success: false, error: 'Nothing was saved.' };
    },

    async undoNoClass(ids) {
      if (!ids.length) return { success: true };
      const { error } = await heldTable(sb, 'golf_class_exceptions').delete().in('id', ids).eq('player_id', ctx.playerId);
      return error ? fail(error) : { success: true };
    },

    async setClassStatusEnabled(classId, enabled) {
      const { error } = await heldTable(sb, 'golf_player_classes').update({ status_enabled: enabled }).eq('id', classId).eq('player_id', ctx.playerId);
      return error ? fail(error) : { success: true };
    },

    async tagUntagged(term) {
      // Only classes with no term at all: a class tagged with another term is not touched.
      const { error } = await heldTable(sb, 'golf_player_classes').update({ semester: term }).eq('player_id', ctx.playerId).eq('team_id', ctx.teamId).is('semester', null);
      return error ? fail(error) : { success: true };
    },

    async loadExams(fromDay) {
      const { data, error } = await heldTable(sb, 'golf_class_exceptions')
        .select('id, starts_on, start_time, end_time, label')
        .eq('player_id', ctx.playerId)
        .eq('kind', 'extra')
        .gte('starts_on', fromDay)
        .order('starts_on', { ascending: true });
      if (error) return emptyOrUnread<ChExam>(error);
      if (!Array.isArray(data)) return null;
      const out: ChExam[] = [];
      for (const r of data as Array<Record<string, unknown>>) {
        const id = str(r.id);
        const on = str(r.starts_on);
        const start = str(r.start_time)?.slice(0, 5);
        const end = str(r.end_time)?.slice(0, 5);
        if (id && on && start && end) out.push({ id, on, start, end, label: str(r.label) ?? '' });
      }
      return out;
    },

    async addExam({ id: rowId, on, start, end, label }) {
      const { data, error } = await heldTable(sb, 'golf_class_exceptions')
        .insert({ ...(rowId ? { id: rowId } : {}), team_id: ctx.teamId, player_id: ctx.playerId, class_id: null, kind: 'extra', starts_on: on, ends_on: on, start_time: start, end_time: end, label: label.slice(0, 60) })
        .select('id');
      // The row is there already: the first answer was lost, and this is the same exam.
      if (rowId && error?.code === '23505') return { success: true, data: { id: rowId } };
      if (error) return fail(error);
      const id = Array.isArray(data) ? (data as Array<{ id: string }>)[0]?.id : undefined;
      return id ? { success: true, data: { id } } : { success: false, error: 'Nothing was saved.' };
    },

    async removeExam(id) {
      const { error } = await heldTable(sb, 'golf_class_exceptions').delete().in('id', [id]).eq('player_id', ctx.playerId);
      return error ? fail(error) : { success: true };
    },
  };
}
