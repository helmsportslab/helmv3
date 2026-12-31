'use client';

import { removeClassFromCalendar, removeClassesFromCalendar, syncClassToCalendar, syncClassesToCalendar } from '@/app/golf/actions/calendar-sync';
import { createClient } from '@/lib/supabase/client';
import { heldTable } from '@/lib/supabase/held-table';
import { generateClassColor } from '@/lib/utils/schedule-parser';
import { chReport } from '../../lib/track';
import type { ServerResult } from '../../lib/use-action';
import { calendarGap, classNameOf, hasTime, importKey, inputOf, sortDays, timesFault, type ChClass, type ChClassInput, type ChClassRow, type ChImportRow } from '../../data/classes-shape';
import { readScheduleLive, type ChReadResult, type ChReadSource } from './import-read';
import { pluralWord } from '../../lib/plural';

/**
 * Every Classes write and read the page calls. The live set keeps the table,
 * columns and server actions the current Classes page uses, unchanged (one
 * write path per behaviour): `golf_player_classes` through the RLS-scoped
 * browser client, then `syncClassToCalendar` and `removeClassFromCalendar`,
 * and the schedule reader. Preview and tests pass their own set.
 *
 * Saving a class and putting it on the calendar are separate calls on
 * purpose. A failed sync must be retried on its own: the class row exists, and
 * repeating the insert made a second copy of it (audit DATA-02). The same goes
 * for a save whose answer was lost after the row was stored: the page makes the
 * new row's id, so its retry reaches that row instead of adding another.
 */
/** What deleting several classes did, for the page's list and its words: who is gone, who stayed on the calendar, and who is off the calendar but still saved. */
export interface ChRemoveAllData {
  /** Deleted, or already gone when the attempt began (a Retry after a lost answer). */
  removed: string[];
  /** The calendar removal failed, so the class was kept: nothing was done to it. */
  kept: Array<{ id: string; reason: string }>;
  /** Off the calendar, but the delete did not finish: still on the schedule. */
  offCalendar: string[];
}

/** Where a sync starts: `semesterStartDate` is the first day of a class imported mid-term, `keepBefore` the day a change starts, leaving the meetings held before it. Neither: the whole term. */
export interface ChSyncFrom {
  semesterStartDate?: string;
  keepBefore?: string;
}

export interface ChClassesWrites {
  /** Insert (`editing` null, as the row `newId`) or update a class row. Returns the row as stored. A retry with the same `newId` finds the row its first attempt stored. */
  save(input: ChClassInput, editing: ChClass | null, newId: string): Promise<ServerResult<{ row: ChClassRow }>>;
  /** Take a class off the calendar, then delete it. The row stays when the calendar removal failed, so a retry finds it. */
  remove(id: string): Promise<ServerResult>;
  /**
   * Take every one of these classes off the calendar, then delete the ones that came off. `remove`, for a list. A class whose calendar removal failed is
   * kept, untouched; one whose calendar part landed and whose delete did not is reported as off the calendar. A retry with the same ids is safe: a class already
   * gone counts as removed. Success only when every class is gone.
   */
  removeAll(ids: string[]): Promise<ServerResult<ChRemoveAllData>>;
  /** Put one saved class on the team calendar (a diff-upsert, so repeating it is safe). A class with no start or no end time is taken off the calendar instead. */
  sync(c: ChClass, opts?: ChSyncFrom): Promise<ServerResult>;
  /**
   * `sync`, for a list, in ONE server call: the sign-in and team checks and the team's zone are read once, the classes are written side by side, and
   * the calendar is revalidated once, where a call per class ran one after another and re-rendered the page each time. One result per class, in the
   * order given. Optional: a writes set without it (the preview's, a test's) is synced class by class.
   */
  syncMany?(items: Array<{ c: ChClass; opts?: ChSyncFrom }>): Promise<ServerResult[]>;
  /** Save the reviewed rows of an import, skipping classes already on the schedule. */
  /** `known`: the stored rows the skipped ones matched, so a page that never saw them (an earlier attempt's answer was lost) can show and sync them. */
  importRows(rows: ChImportRow[]): Promise<ServerResult<{ rows: ChClassRow[]; skipped: string[]; known?: ChClassRow[] }>>;
  /** Read a screenshot, PDF, TXT file or pasted text into review rows. */
  read(source: ChReadSource): Promise<ChReadResult>;
}

/** The most classes one calendar call takes (the server's `MAX_SYNC_BATCH` and `MAX_REMOVE_BATCH`): a longer list goes in calls of this size, one after another. */
const SYNC_CALL_SIZE = 20;
const REMOVE_CALL_SIZE = 40;
function inCalls<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const COLUMNS = 'id, class_name, instructor, days, start_time, end_time, building, room, credits, color, notes, semester, created_at';

const res = <T = unknown>(error: { message?: string; code?: string } | null | undefined): ServerResult<T> => (error ? { success: false, error: error.message || 'failed' } : { success: true });

/** A fresh row id. The page makes it once per sheet, so a save retried after a lost answer carries the id its first attempt did. */
export function newClassId(): string {
  const c = globalThis.crypto;
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The columns a class form writes, exactly as the current page writes them, except the color: each write says which one it keeps. */
function valuesOf(input: ChClassInput, term: string) {
  return {
    class_name: classNameOf(input.code, input.name),
    instructor: input.instructor.trim() || null,
    days: sortDays(input.days),
    // NULL when no time is given: the class then reads as "no time set". Its sync takes it off the calendar (`sync` below), because a sync
    // would send no time and the server would put it on the calendar from 08:00 to 09:00.
    start_time: input.start || null,
    end_time: input.end || null,
    building: input.building.trim() || null,
    room: input.room.trim() || null,
    credits: input.credits,
    notes: input.notes.trim() || null,
    // Written once, so the calendar sync's window and the row never disagree, and an edit can't re-date the series to a re-guessed term.
    semester: input.semester.trim() || term,
  };
}

type ChClassValues = ReturnType<typeof valuesOf>;

/**
 * The columns an edit changed, against the class the form opened on (CAL-C78): a page left open sends its new time and not the room another page
 * has changed since. The start and the end go together, so one page's start never meets another's end.
 */
function changedValues(values: ChClassValues, editing: ChClass): Partial<ChClassValues> {
  const was = valuesOf(inputOf(editing), '');
  const differs = (k: keyof ChClassValues) => JSON.stringify(values[k]) !== JSON.stringify(was[k]);
  const time = differs('start_time') || differs('end_time');
  const keys = (Object.keys(values) as Array<keyof ChClassValues>).filter((k) => (k === 'start_time' || k === 'end_time' ? time : differs(k)));
  return Object.fromEntries(keys.map((k) => [k, values[k]]));
}

/** What `syncClassToCalendar` takes for a saved class. The stored term is kept; a row with none gets the current one, as every legacy path does. */
export function syncDataOf(c: ChClass, term: string, opts?: ChSyncFrom): Parameters<typeof syncClassToCalendar>[0] {
  return {
    id: c.id,
    course_code: c.code,
    course_name: c.name || c.code || 'Untitled class',
    instructor: c.instructor ?? '',
    days: c.days,
    start_time: c.start ?? '',
    end_time: c.end ?? '',
    location: c.location ?? '',
    building: c.building ?? '',
    room: c.room ?? '',
    credits: c.credits,
    semester: c.semester || term,
    ...(opts?.semesterStartDate ? { semesterStartDate: opts.semesterStartDate } : {}),
    ...(opts?.keepBefore ? { keepBefore: opts.keepBefore } : {}),
    color: c.color || generateClassColor(),
    notes: c.notes ?? '',
    // The wall-clock time typed is the time every meeting keeps: the zone name resolves the offset per date, across a daylight-saving change.
    timezoneOffset: new Date().getTimezoneOffset(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

type ImportPayload = Array<{ class_name: string; semester: string } & Record<string, unknown>>;
type ImportData = { rows: ChClassRow[]; skipped: string[]; known?: ChClassRow[] };

/** The database function is not there (the migration is held): the caller falls back to the browser's own check. */
const functionMissing = (error: { code?: string } | null) => error?.code === 'PGRST202' || error?.code === '42883';

/**
 * `golf_import_player_classes`: the read, the skip and the insert in one transaction under a per-player lock, so a second import for the
 * same player waits and then skips what the first saved. Returns null when the function does not exist yet, so `importRows` uses its own path.
 * The Supabase types are generated from the live database and do not list the function until it is applied, so the call is cast.
 */
async function importAtomically(
  sb: ReturnType<typeof createClient>,
  ctx: { playerId: string; teamId: string; term: string },
  payloads: ImportPayload,
): Promise<ServerResult<ImportData> | null> {
  const client = sb as unknown as { rpc: (fn: string, args: object) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> };
  const { data, error } = await client.rpc('golf_import_player_classes', {
    p_player_id: ctx.playerId,
    p_team_id: ctx.teamId,
    p_term: ctx.term,
    // The function sets the player and team itself; it takes the class columns only.
    p_rows: payloads.map((p) => ({ ...p, player_id: undefined, team_id: undefined })),
  });
  if (functionMissing(error)) return null;
  if (error) return res<ImportData>(error);
  const out = data as { inserted?: ChClassRow[]; skipped?: string[]; known?: ChClassRow[] } | null;
  if (!out || !Array.isArray(out.inserted)) return { success: false, error: 'The import did not answer. Try again.' };
  return { success: true, data: { rows: out.inserted, skipped: out.skipped ?? [], known: out.known ?? [] } };
}

/** `term` is the term a class saved with none is read in; `forNew` the one an imported class with none goes in. */
export function createLiveClassesWrites(ctx: { playerId: string; teamId: string; term: string; forNew?: string }): ChClassesWrites {
  const sb = createClient();
  // P-10: rows carry `status_enabled`, and a new flexible class starts off.
  const COLS = `${COLUMNS}, status_enabled`;
  // The column list and `status_enabled` are not in the generated types until the migration is applied (and a list built at runtime is not
  // a literal the builder can parse), so this table is reached untyped, as the rest of this file's casts already treat its rows.
  const table = () => heldTable(sb, 'golf_player_classes');
  return {
    async save(input, editing, newId) {
      const fault = timesFault(input);
      if (fault) return { success: false, error: fault };
      const values = valuesOf(input, ctx.term);
      const update = async (id: string, set: Partial<ChClassValues> & { color?: string | null; status_enabled?: boolean }): Promise<ServerResult<{ row: ChClassRow }>> => {
        const { data, error } = await table().update(set).eq('id', id).eq('player_id', ctx.playerId).select(COLS);
        if (error) return res<{ row: ChClassRow }>(error);
        // An UPDATE a policy hides comes back with no error and no row: say so rather than "saved".
        const rows = data as ChClassRow[] | null;
        return rows?.length ? { success: true, data: { row: rows[0]! } } : { success: false, error: "Nothing was saved. This class was not found, or you can’t change it." };
      };
      if (editing) {
        // A class with no set time starts off for class status (below). Given its days and times it is an ordinary class, so it counts (RD-024 I-14).
        const nowTimed = editing.statusEnabled === false && calendarGap(editing) != null && calendarGap({ days: input.days, start: input.start || null, end: input.end || null }) == null;
        return update(editing.id, { ...changedValues(values, editing), color: editing.color, ...(nowTimed ? { status_enabled: true } : {}) });
      }
      const { data, error } = await table()
        // A flexible class (no days, or no start or end) starts off for class status: it has no set time to be in class at (P-10, 8.9).
        .insert({ id: newId, player_id: ctx.playerId, team_id: ctx.teamId, ...values, color: generateClassColor(), ...(input.days.length === 0 || !input.start || !input.end ? { status_enabled: false } : {}) })
        .select(COLS)
        .single();
      if (!error && data) return { success: true, data: { row: data as ChClassRow } };
      if (error?.code !== '23505') return res<{ row: ChClassRow }>(error ?? { message: 'insert failed' });
      // 23505 on this id: an earlier attempt stored the row and its answer was lost (the id is the table's only unique column). That class is
      // saved, so there is no second copy. Bring it up to what was sent this time, and keep the color it has.
      return update(newId, values);
    },

    async remove(id) {
      // The calendar first, and the class only if that worked. Once the row is gone nothing can target its [class:<id>] tag,
      // which strands the events on the team calendar. Keeping the row on failure is what makes a retry possible.
      let removal: Awaited<ReturnType<typeof removeClassFromCalendar>>;
      try {
        removal = await removeClassFromCalendar(id);
      } catch (err) {
        chReport(err, { surface: 'classes.remove', action: 'removeClassFromCalendar', severity: 'low' });
        return { success: false, error: 'The calendar removal did not finish. The class was kept, so you can try again.' };
      }
      if (!removal?.success) return { success: false, error: `Couldn’t take this class off your calendar: ${removal?.error ?? 'unknown error'}. The class was kept so you can try again.` };
      const { error } = await table().delete().eq('id', id).eq('player_id', ctx.playerId);
      if (!error) return { success: true };
      // The calendar part landed; only the row is left. Say so (the toast shows this reason), and mark it, so the page flags the class.
      chReport(new Error(error.message || 'delete failed'), { surface: 'classes.remove', action: 'delete', severity: 'low' });
      return { success: false, error: 'It is off your calendar but still on your schedule. Try again to finish removing it.', data: { offCalendar: true } };
    },

    async removeAll(ids) {
      // Calendar first, for every class, then the rows of the ones that came off it (the same order as `remove`, and the current page's). A class whose events
      // are still on the team calendar keeps its row: once the row is gone nothing can target its [class:<id>] tag.
      const cleared: string[] = [];
      const kept: ChRemoveAllData['kept'] = [];
      // One server call for the whole list: a call per class ran one after another, each one's checks and the page's re-render repeated per class.
      // A list longer than one call takes goes in calls of that size; a call that throws leaves its classes, and the ones after it, kept.
      const removals: Awaited<ReturnType<typeof removeClassesFromCalendar>> = [];
      let stopped = false;
      try {
        for (const part of inCalls(ids, REMOVE_CALL_SIZE)) removals.push(...(await removeClassesFromCalendar(part)));
      } catch (err) {
        stopped = true;
        chReport(err, { surface: 'classes.removeAll', action: 'removeClassesFromCalendar', severity: 'low' });
      }
      for (const [i, id] of ids.entries()) {
        const removal = removals.find((r) => r.classId === id) ?? (stopped ? undefined : removals[i]);
        if (removal?.success) cleared.push(id);
        else if (!removal && stopped) kept.push({ id, reason: 'The calendar removal did not finish.' });
        else kept.push({ id, reason: removal?.error ?? 'unknown error' });
      }
      let removed: string[] = [];
      let offCalendar: string[] = [];
      if (cleared.length) {
        let gone: string[] = [];
        let failure: unknown = null;
        try {
          const del = await table().delete().in('id', cleared).eq('player_id', ctx.playerId).select('id');
          if (del.error) failure = del.error;
          else gone = ((del.data ?? []) as Array<{ id: string }>).map((r) => r.id);
        } catch (err) {
          failure = err;
        }
        if (failure) chReport(failure instanceof Error ? failure : new Error((failure as { message?: string }).message || 'delete failed'), { surface: 'classes.removeAll', action: 'delete', severity: 'low' });
        const missing = cleared.filter((id) => !gone.includes(id));
        if (!missing.length) removed = cleared;
        else {
          // The delete did not return every row: it failed, or a policy hid some, or the rows were already gone. Ask which are still there; a class that is
          // not is gone, and one that is (or whose answer can't be read) is not claimed as deleted.
          let left: string[] | null = null;
          try {
            const read = await table().select('id').in('id', missing).eq('player_id', ctx.playerId);
            if (!read.error) left = ((read.data ?? []) as Array<{ id: string }>).map((r) => r.id);
            else chReport(new Error(read.error.message || 'recheck failed'), { surface: 'classes.removeAll', action: 'recheck', severity: 'low' });
          } catch (err) {
            chReport(err, { surface: 'classes.removeAll', action: 'recheck', severity: 'low' });
            left = null;
          }
          offCalendar = left ?? missing;
          removed = cleared.filter((id) => !offCalendar.includes(id));
        }
      }
      const data: ChRemoveAllData = { removed, kept, offCalendar };
      if (!kept.length && !offCalendar.length) return { success: true, data };
      return {
        success: false,
        error: kept.length ? `Couldn’t take ${pluralWord(kept.length, 'a class', `${kept.length} classes`)} off your calendar. ${pluralWord(kept.length, 'It was', 'They were')} kept so you can try again.` : 'Some classes are off your calendar but still on your schedule. Try again to finish removing them.',
        data,
      };
    },

    async sync(c, opts) {
      try {
        // No start or no end: nothing to put on the calendar. A sync would send no time and the server would default the class to 08:00 to 09:00,
        // a block the coach could plan around that isn't real. It comes off the calendar instead (a no-op when it was never on it, and it clears
        // blocks an earlier save put there).
        if (!hasTime(c)) {
          const off = await removeClassFromCalendar(c.id);
          return off?.success ? { success: true } : { success: false, error: off?.error ?? 'The calendar sync failed.' };
        }
        const r = await syncClassToCalendar(syncDataOf(c, ctx.term, opts), c.id, ctx.playerId, ctx.teamId);
        if (!r.success) return { success: false, error: r.error ?? 'The calendar sync failed.' };
        // A sync that wrote nothing for a class that has days and a time is the failure the other checks miss: no error, an empty calendar.
        if (r.noMeetings && c.days.length > 0) return { success: false, error: r.noMeetingsReason ?? 'No meetings were scheduled.' };
        return { success: true };
      } catch (err) {
        chReport(err, { surface: 'classes.sync', action: 'syncClassToCalendar', severity: 'low' });
        return { success: false, error: 'The calendar sync did not finish. Try again, or open the class and save it.' };
      }
    },

    async syncMany(items) {
      const failed = (error: string): ServerResult[] => items.map(() => ({ success: false, error }));
      try {
        const results: ServerResult[] = items.map(() => ({ success: true }));
        // A class with no start or no end comes off the calendar rather than going on it (see `sync`); the rest go on, in one call each way.
        const timed = items.map((x, i) => ({ ...x, i })).filter((x) => hasTime(x.c));
        const untimed = items.map((x, i) => ({ ...x, i })).filter((x) => !hasTime(x.c));
        const putAll = async () => {
          const out: Awaited<ReturnType<typeof syncClassesToCalendar>> = [];
          for (const part of inCalls(timed, SYNC_CALL_SIZE)) out.push(...(await syncClassesToCalendar(part.map(({ c, opts }) => ({ classData: syncDataOf(c, ctx.term, opts), classId: c.id })), ctx.playerId, ctx.teamId)));
          return out;
        };
        const offAll = async () => {
          const out: Awaited<ReturnType<typeof removeClassesFromCalendar>> = [];
          for (const part of inCalls(untimed, REMOVE_CALL_SIZE)) out.push(...(await removeClassesFromCalendar(part.map(({ c }) => c.id))));
          return out;
        };
        const [put, off] = await Promise.all([putAll(), offAll()]);
        timed.forEach(({ c, i }, k) => {
          const r = put.find((x) => x.classId === c.id) ?? put[k];
          if (!r) results[i] = { success: false, error: 'The calendar sync failed.' };
          else if (!r.success) results[i] = { success: false, error: r.error ?? 'The calendar sync failed.' };
          // A sync that wrote nothing for a class that has days and a time is the failure the other checks miss: no error, an empty calendar.
          else if (r.noMeetings && c.days.length > 0) results[i] = { success: false, error: r.noMeetingsReason ?? 'No meetings were scheduled.' };
        });
        untimed.forEach(({ c, i }, k) => {
          const r = off.find((x) => x.classId === c.id) ?? off[k];
          if (!r?.success) results[i] = { success: false, error: r?.error ?? 'The calendar sync failed.' };
        });
        return results;
      } catch (err) {
        chReport(err, { surface: 'classes.sync', action: 'syncClassesToCalendar', severity: 'low' });
        return failed('The calendar sync did not finish. Try again, or open the class and save it.');
      }
    },

    async importRows(rows) {
      const fault = rows.map(timesFault).find(Boolean);
      if (fault) return { success: false, error: fault };
      const payloads = rows.map((r) => ({
        player_id: ctx.playerId,
        team_id: ctx.teamId,
        ...valuesOf({ ...r, name: r.name || r.code || 'Untitled class' }, ctx.forNew ?? ctx.term),
        color: r.color || generateClassColor(),
      }));
      // `golf_player_classes` has no uniqueness beyond its id, and calendar-sync reconciles per class id, so importing the same
      // schedule twice doubled the calendar. Skip what is already there. A failed read is not evidence that nothing is, so it stops.
      // Preferred path: one database call that takes a per-player lock, so two imports in flight at once cannot both insert (audit
      // doc-61). While the function is not applied (held migration 20261021110000) the browser does the same check and insert.
      const atomic = await importAtomically(sb, ctx, payloads);
      if (atomic) return atomic;
      const existing = await table().select(COLS).eq('player_id', ctx.playerId);
      if (existing.error) return { success: false, error: `Couldn’t check for classes you already have: ${existing.error.message}` };
      const keyOf = (r: Pick<ChClassRow, 'class_name' | 'days' | 'start_time' | 'end_time'>, term: string) => importKey(r.class_name, term, { days: r.days, start: r.start_time, end: r.end_time });
      // A row saved before the term column was filled is in the current term (the page reads it so); every new row carries a term.
      const stored = (existing.data ?? []) as ChClassRow[];
      const taken = new Set(stored.map((r) => keyOf(r, r.semester?.trim() || ctx.term)));
      // The batch checks itself too: a schedule that lists a class twice (a reader's repeat, a pasted table's duplicate row) saves it once.
      const fresh: typeof payloads = [];
      const skipped: string[] = [];
      for (const p of payloads) {
        const key = keyOf(p, p.semester);
        if (taken.has(key)) skipped.push(p.class_name);
        else {
          taken.add(key);
          fresh.push(p);
        }
      }
      const skippedKeys = new Set(payloads.filter((p) => !fresh.includes(p)).map((p) => keyOf(p, p.semester)));
      const known = stored.filter((r) => skippedKeys.has(keyOf(r, r.semester?.trim() || ctx.term)));
      if (!fresh.length) return { success: true, data: { rows: [], skipped, known } };
      const { data, error } = await table().insert(fresh).select(COLS);
      if (error) return res<{ rows: ChClassRow[]; skipped: string[]; known?: ChClassRow[] }>(error);
      return { success: true, data: { rows: (data ?? []) as ChClassRow[], skipped, known } };
    },

    read: readScheduleLive,
  };
}
